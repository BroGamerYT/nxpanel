import { WebSocket } from 'ws';
import { CloseCode, FrameType, PROTOCOL_VERSION, TunnelProtocolError, decodeFrame, encodeFrame, parseJson } from './frame.js';
import { isTunnelAllowed } from './allowlist.js';

/**
 * Knoten-Seite des Tunnels (Spezifikation 4): baut die Verbindung zum Master selbst auf (ausgehend, der Master ruft den
 * Knoten nie an), haelt sie, stellt sie nach Abbruechen mit Backoff und Streuung wieder her und fuehrt Anfragen des Masters
 * ueber `inject` im eigenen Core aus - nach der Allowlist, durch dieselben Hooks wie jeder andere Aufruf.
 */

export type TunnelClientState = 'connecting' | 'online' | 'offline' | 'revoked' | 'replaced' | 'stopped';

export interface InjectRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
}
export interface InjectResult {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface TunnelClientOptions {
  /** wss://master/core/v1/tunnel (ws:// nur zu Loopback oder mit allowInsecure). */
  url: string;
  token: string;
  nodeId: string;
  coreVersion: string;
  inject: (req: InjectRequest) => Promise<InjectResult>;
  allowInsecure?: boolean;
  /** Ohne Lebenszeichen des Masters so lange gilt die Verbindung als tot. */
  deadAfterMs?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  random?: () => number;
  onState?: (state: TunnelClientState, detail?: string) => void;
}

/** 1 s, 2 s, 4 s ... bis `max`, jeweils +-20 % gestreut. `attempt` zaehlt ab 0. */
export function backoffDelay(attempt: number, random: () => number = Math.random, base = 1000, max = 30_000): number {
  const raw = Math.min(max, base * 2 ** Math.min(attempt, 30));
  return Math.round(raw * (0.8 + 0.4 * random()));
}

const isLoopback = (host: string): boolean => host === 'localhost' || host === '[::1]' || /^127\./.test(host);

export class TunnelClient {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private retry: NodeJS.Timeout | null = null;
  private watchdog: NodeJS.Timeout | null = null;
  private lastSeen = 0;
  private deadAfter: number;
  private stopped = false;
  state: TunnelClientState = 'offline';

  constructor(private readonly o: TunnelClientOptions) {
    const u = new URL(o.url);
    if (u.protocol !== 'wss:' && !(u.protocol === 'ws:' && (o.allowInsecure || isLoopback(u.hostname)))) {
      throw new Error('Der Tunnel braucht wss:// - ohne Verschluesselung wuerde das Zugangstoken offen uebertragen.');
    }
    if (o.token.length < 16) throw new Error('Zugangstoken zu kurz.');
    this.deadAfter = o.deadAfterMs ?? 5000;
  }

  private set(state: TunnelClientState, detail?: string): void {
    this.state = state;
    this.o.onState?.(state, detail);
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.watchdog) clearInterval(this.watchdog);
    this.retry = this.watchdog = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.removeAllListeners('close');
      ws.on('error', () => {});
      ws.close(1000, 'Knoten beendet');
    }
    this.set('stopped');
  }

  private connect(): void {
    if (this.stopped) return;
    this.set('connecting');
    const ws = new WebSocket(this.o.url, { headers: { authorization: `Bearer ${this.o.token}` }, handshakeTimeout: 8000, maxPayload: 2 * 1024 * 1024 });
    this.ws = ws;
    let helloOk = false;

    ws.on('open', () => ws.send(encodeFrame(FrameType.HELLO, 0, JSON.stringify({ v: PROTOCOL_VERSION, nodeId: this.o.nodeId, coreVersion: this.o.coreVersion }))));
    ws.on('message', (data: Buffer, isBinary: boolean) => {
      try {
        if (!isBinary) throw new TunnelProtocolError('Nur Binaerrahmen');
        const f = decodeFrame(data);
        this.lastSeen = Date.now();
        if (f.type === FrameType.HELLO_OK) {
          helloOk = true;
          const hello = parseJson<{ deadAfterMs?: number }>(f.payload);
          if (typeof hello?.deadAfterMs === 'number' && hello.deadAfterMs >= 1000) this.deadAfter = Math.max(this.deadAfter, hello.deadAfterMs);
          this.attempt = 0;
          this.watch(ws);
          this.set('online');
        } else if (!helloOk) {
          throw new TunnelProtocolError('Erst HELLO_OK');
        } else if (f.type === FrameType.PING) {
          ws.send(encodeFrame(FrameType.PONG, f.streamId, f.payload));
        } else if (f.type === FrameType.REQ) {
          void this.handleRequest(ws, f.streamId, f.payload);
        } else if (f.type !== FrameType.PONG) {
          throw new TunnelProtocolError(`Rahmentyp ${f.type} nicht vorgesehen`);
        }
      } catch {
        ws.close(CloseCode.PROTOCOL, 'Protokollfehler');
      }
    });
    ws.on('error', () => {
      /* close folgt */
    });
    ws.on('close', (code: number) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.watchdog) clearInterval(this.watchdog);
      this.watchdog = null;
      if (this.stopped) return;
      if (code === CloseCode.UNAUTHORIZED) return this.set('revoked', 'Zugang abgelehnt oder widerrufen - neue Einladung noetig');
      if (code === CloseCode.REPLACED) return this.set('replaced', 'Eine andere Verbindung dieses Knotens hat diese ersetzt');
      this.set('offline');
      this.scheduleRetry();
    });
    // 401 beim Upgrade (Reverse-Proxy o. ae.) ist ebenfalls endgueltig
    ws.on('unexpected-response', (_req, res) => {
      if (res.statusCode === 401 || res.statusCode === 403) {
        this.ws = null;
        this.set('revoked', `Der Master antwortet mit ${res.statusCode}`);
        ws.terminate();
      }
    });
  }

  private watch(ws: WebSocket): void {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = setInterval(() => {
      if (Date.now() - this.lastSeen > this.deadAfter) ws.terminate();
    }, Math.max(250, Math.floor(this.deadAfter / 5)));
    this.watchdog.unref();
  }

  private scheduleRetry(): void {
    const delay = backoffDelay(this.attempt++, this.o.random, this.o.backoffBaseMs, this.o.backoffMaxMs);
    this.retry = setTimeout(() => this.connect(), delay);
    this.retry.unref();
  }

  private async handleRequest(ws: WebSocket, streamId: number, payload: Buffer): Promise<void> {
    const reply = (status: number, body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }): void => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(encodeFrame(FrameType.RES, streamId, JSON.stringify({ status, headers, body: typeof body === 'string' ? body : JSON.stringify(body) })));
    };
    const req = parseJson<{ method?: unknown; url?: unknown; headers?: unknown; body?: unknown }>(payload);
    if (!req || typeof req.method !== 'string' || typeof req.url !== 'string') return reply(400, { error: 'Ungueltige Anfrage', code: 'tunnel_bad_request' });
    if (!isTunnelAllowed(req.method, req.url)) return reply(403, { error: 'Verboten', message: 'Diese Route ist ueber den Tunnel nicht erreichbar.', code: 'tunnel_forbidden' });
    const headers: Record<string, string> = {};
    // Nur der Inhaltstyp geht durch - Anmeldung, Host und Herkunft setzt der Knoten selbst
    if (req.headers && typeof req.headers === 'object' && typeof (req.headers as Record<string, unknown>)['content-type'] === 'string') headers['content-type'] = (req.headers as Record<string, string>)['content-type']!;
    try {
      const res = await this.o.inject({ method: req.method.toUpperCase(), url: req.url, headers, body: typeof req.body === 'string' ? req.body : null });
      reply(res.status, res.body, res.headers);
    } catch {
      reply(500, { error: 'Interner Fehler', code: 'tunnel_inject_failed' });
    }
  }
}
