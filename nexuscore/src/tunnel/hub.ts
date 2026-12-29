import type { WebSocket } from 'ws';
import { MAX_STREAMS, STREAM_WINDOW, type StreamCloseReason } from './streams.js';
import { CloseCode, FrameType, PROTOCOL_VERSION, TunnelProtocolError, decodeFrame, encodeFrame, parseJson } from './frame.js';

/**
 * Master-Seite des Tunnels (Spezifikation 4): nimmt ausgehende Verbindungen der Knoten an, haelt je Knoten genau eine,
 * prueft Lebenszeichen und schickt Anfragen (REQ) in den Tunnel.
 */

export const NODE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface TunnelRequest {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string | null;
}
export interface TunnelResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface TunnelNodeView {
  nodeId: string;
  coreVersion: string;
  connectedAt: string;
  lastSeenAt: string;
  /** Rundlaufzeit des letzten Lebenszeichens in ms (null, solange noch keins zurueck ist). */
  rttMs: number | null;
}

/** Ein offener Datenstrom (Konsole ...) aus Sicht des Masters. */
export interface TunnelStream {
  readonly id: number;
  /** Gibt `bytes` frei, damit der Knoten weiterschickt. Ohne Freigabe stoppt nur dieser Strom (Flusssteuerung). */
  ack(bytes: number): void;
  close(): void;
}
export interface StreamHandlers {
  /** Neue Daten. Der Aufrufer gibt sie mit `ack(data.length)` frei, sobald er sie verarbeitet hat. */
  onData: (data: Buffer, ack: () => void) => void;
  onClose: (reason: StreamCloseReason) => void;
}
interface OpenStream extends StreamHandlers {
  /** Bytes, die der Knoten geschickt hat und die noch nicht freigegeben sind. */
  unacked: number;
}

export class TunnelError extends Error {
  constructor(message: string, readonly code: 'offline' | 'timeout' | 'closed' | 'busy' | 'too_large') {
    super(message);
    this.name = 'TunnelError';
  }
}

export interface HubOptions {
  /**
   * Prueft das Zugangstoken. Liefert die Knoten-ID, unter der der Knoten gilt, oder null (abgewiesen).
   * `claimed` ist die ID, die der Knoten in HELLO nennt. Jeder Knoten hat sein eigenes Token,
   * das die ID festlegt (`access.ts`).
   */
  authenticate: (token: string, claimed: string) => string | null;
  /** Optional: schon beim Verbinden (vor HELLO) abweisen, damit Fremde gar nicht erst eine offene Verbindung bekommen. */
  precheck?: (token: string) => boolean;
  pingIntervalMs?: number;
  /** Ohne irgendein Lebenszeichen so lange gilt die Verbindung als tot (Vorschlag der Spezifikation: ca. 5 s). */
  deadAfterMs?: number;
  helloTimeoutMs?: number;
  requestTimeoutMs?: number;
  /** Obergrenze gleichzeitiger Anfragen je Knoten. */
  maxPending?: number;
  now?: () => number;
  onChange?: (event: { type: 'connected' | 'disconnected'; nodeId: string }) => void;
}

interface Pending {
  resolve: (r: TunnelResponse) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

interface Session {
  nodeId: string;
  socket: WebSocket;
  coreVersion: string;
  connectedAt: number;
  lastSeen: number;
  rttMs: number | null;
  nextStream: number;
  pending: Map<number, Pending>;
  streams: Map<number, OpenStream>;
  timer: NodeJS.Timeout;
}

export class TunnelHub {
  private readonly sessions = new Map<string, Session>();
  private readonly o: Required<Omit<HubOptions, 'authenticate' | 'onChange' | 'precheck'>> & Pick<HubOptions, 'authenticate' | 'onChange' | 'precheck'>;

  constructor(options: HubOptions) {
    this.o = {
      pingIntervalMs: 2000,
      deadAfterMs: 5000,
      helloTimeoutMs: 5000,
      requestTimeoutMs: 15_000,
      maxPending: 64,
      now: Date.now,
      ...options,
    };
  }

  /** Eine neue Verbindung eines Knotens: Zugangstoken kommt aus dem Authorization-Header des Upgrades. */
  accept(socket: WebSocket, authorization: string | undefined): void {
    const token = /^Bearer (.+)$/i.exec(authorization ?? '')?.[1] ?? '';
    if (this.o.precheck && !this.o.precheck(token)) {
      socket.on('error', () => {});
      socket.close(CloseCode.UNAUTHORIZED, 'Zugang abgelehnt');
      return;
    }
    let session: Session | null = null;
    const helloTimer = setTimeout(() => {
      if (!session) socket.close(CloseCode.PROTOCOL, 'HELLO fehlt');
    }, this.o.helloTimeoutMs);
    helloTimer.unref();

    socket.on('message', (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
      try {
        if (!isBinary) throw new TunnelProtocolError('Nur Binaerrahmen erlaubt');
        const frame = decodeFrame(Buffer.isBuffer(data) ? data : Buffer.concat(Array.isArray(data) ? data : [Buffer.from(data)]));
        if (!session) {
          if (frame.type !== FrameType.HELLO) throw new TunnelProtocolError('Erst HELLO');
          clearTimeout(helloTimer);
          session = this.hello(socket, token, frame.payload);
          return;
        }
        session.lastSeen = this.o.now();
        this.onFrame(session, frame);
      } catch (err) {
        if (err instanceof TunnelProtocolError) socket.close(CloseCode.PROTOCOL, err.message.slice(0, 100));
        else socket.close(CloseCode.PROTOCOL, 'Fehler');
      }
    });
    socket.on('close', () => {
      clearTimeout(helloTimer);
      if (session) this.drop(session, 'Verbindung beendet');
    });
    socket.on('error', () => {
      /* close folgt */
    });
  }

  private hello(socket: WebSocket, token: string, payload: Buffer): Session | null {
    const body = parseJson<{ v?: number; nodeId?: string; coreVersion?: string }>(payload);
    const claimed = typeof body?.nodeId === 'string' ? body.nodeId : '';
    // Jede Abweisung gleich: keine Auskunft, ob Token oder ID falsch war
    const nodeId = token && NODE_ID.test(claimed) ? this.o.authenticate(token, claimed) : null;
    if (!nodeId || !NODE_ID.test(nodeId)) {
      socket.close(CloseCode.UNAUTHORIZED, 'Zugang abgelehnt');
      return null;
    }
    if (body?.v !== PROTOCOL_VERSION) {
      socket.close(CloseCode.PROTOCOL, 'Protokollversion nicht unterstuetzt');
      return null;
    }
    const old = this.sessions.get(nodeId);
    if (old) {
      this.drop(old, 'Ersetzt durch neue Verbindung');
      old.socket.close(CloseCode.REPLACED, 'Ersetzt');
    }
    const now = this.o.now();
    const s: Session = {
      nodeId,
      socket,
      coreVersion: typeof body.coreVersion === 'string' ? body.coreVersion.slice(0, 40) : '',
      connectedAt: now,
      lastSeen: now,
      rttMs: null,
      nextStream: 1,
      pending: new Map(),
      streams: new Map(),
      timer: setInterval(() => this.tick(s), this.o.pingIntervalMs),
    };
    s.timer.unref();
    this.sessions.set(nodeId, s);
    socket.send(encodeFrame(FrameType.HELLO_OK, 0, JSON.stringify({ v: PROTOCOL_VERSION, pingIntervalMs: this.o.pingIntervalMs, deadAfterMs: this.o.deadAfterMs })));
    this.o.onChange?.({ type: 'connected', nodeId });
    return s;
  }

  private tick(s: Session): void {
    if (this.o.now() - s.lastSeen > this.o.deadAfterMs) {
      this.drop(s, 'Keine Lebenszeichen');
      s.socket.terminate();
      return;
    }
    try {
      s.socket.send(encodeFrame(FrameType.PING, 0, JSON.stringify({ t: this.o.now() })));
    } catch {
      /* wird beim naechsten Durchlauf als tot erkannt */
    }
  }

  private onFrame(s: Session, f: { type: number; streamId: number; payload: Buffer }): void {
    switch (f.type) {
      case FrameType.PING:
        s.socket.send(encodeFrame(FrameType.PONG, 0, f.payload));
        return;
      case FrameType.PONG: {
        const t = parseJson<{ t?: number }>(f.payload)?.t;
        if (typeof t === 'number') s.rttMs = Math.max(0, this.o.now() - t);
        return;
      }
      case FrameType.RES: {
        const p = s.pending.get(f.streamId);
        if (!p) return; // Antwort auf eine abgelaufene Anfrage
        s.pending.delete(f.streamId);
        clearTimeout(p.timer);
        const r = parseJson<{ status?: number; headers?: Record<string, string>; body?: string }>(f.payload);
        if (!r || typeof r.status !== 'number') p.reject(new TunnelError('Ungueltige Antwort des Knotens', 'closed'));
        else p.resolve({ status: r.status, headers: r.headers ?? {}, body: typeof r.body === 'string' ? r.body : '' });
        return;
      }
      case FrameType.DATA: {
        const st = s.streams.get(f.streamId);
        if (!st) return; // Strom ist schon geschlossen, Nachzuegler
        st.unacked += f.payload.length;
        // Mehr als das Fenster erlaubt: dieser Knoten haelt sich nicht an die Flusssteuerung - nur der Strom endet
        if (st.unacked > STREAM_WINDOW) return this.endStream(s, f.streamId, 'slow', true);
        const len = f.payload.length;
        let acked = false;
        st.onData(f.payload, () => {
          if (acked) return;
          acked = true;
          if (!s.streams.has(f.streamId)) return;
          st.unacked -= len;
          try {
            s.socket.send(encodeFrame(FrameType.WINDOW, f.streamId, JSON.stringify({ credit: len })));
          } catch {
            /* Tunnel reisst, drop folgt */
          }
        });
        return;
      }
      case FrameType.CLOSE: {
        const reason = parseJson<{ reason?: string }>(f.payload)?.reason;
        this.endStream(s, f.streamId, (typeof reason === 'string' ? reason : 'closed') as StreamCloseReason, false);
        return;
      }
      default:
        throw new TunnelProtocolError(`Rahmentyp ${f.type} ist in dieser Version nicht vorgesehen`);
    }
  }

  private drop(s: Session, reason: string): void {
    if (this.sessions.get(s.nodeId) !== s) return;
    this.sessions.delete(s.nodeId);
    clearInterval(s.timer);
    for (const p of s.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new TunnelError(`Tunnel getrennt: ${reason}`, 'closed'));
    }
    s.pending.clear();
    for (const id of [...s.streams.keys()]) this.endStream(s, id, 'tunnel_closed', false);
    this.o.onChange?.({ type: 'disconnected', nodeId: s.nodeId });
  }

  /** Widerruf: die laufende Verbindung sofort trennen; der Knoten versucht es danach nicht erneut. */
  disconnect(nodeId: string): void {
    const s = this.sessions.get(nodeId);
    if (!s) return;
    this.drop(s, 'Zugang widerrufen');
    s.socket.close(CloseCode.UNAUTHORIZED, 'Zugang widerrufen');
  }

  /** Alle trennen, ohne Widerruf: die Knoten verbinden sich spaeter von selbst wieder. */
  dropAll(reason: string): void {
    for (const s of [...this.sessions.values()]) {
      this.drop(s, reason);
      s.socket.close(CloseCode.GOING_AWAY, reason);
    }
  }

  isOnline(nodeId: string): boolean {
    return this.sessions.has(nodeId);
  }

  list(): TunnelNodeView[] {
    return [...this.sessions.values()].map((s) => ({
      nodeId: s.nodeId,
      coreVersion: s.coreVersion,
      connectedAt: new Date(s.connectedAt).toISOString(),
      lastSeenAt: new Date(s.lastSeen).toISOString(),
      rttMs: s.rttMs,
    }));
  }

  /** Schickt eine HTTP-Anfrage an den Knoten. Der Knoten prueft sie selbst gegen seine Allowlist. */
  request(nodeId: string, req: TunnelRequest): Promise<TunnelResponse> {
    const s = this.sessions.get(nodeId);
    if (!s) return Promise.reject(new TunnelError('Der Knoten ist nicht verbunden.', 'offline'));
    if (s.pending.size >= this.o.maxPending) return Promise.reject(new TunnelError('Zu viele offene Anfragen an diesen Knoten.', 'busy'));
    const id = s.nextStream;
    s.nextStream = s.nextStream >= 0xfffffffe ? 1 : s.nextStream + 1;
    let frame: Buffer;
    try {
      frame = encodeFrame(FrameType.REQ, id, JSON.stringify({ method: req.method, url: req.url, headers: req.headers ?? {}, body: req.body ?? null }));
    } catch {
      return Promise.reject(new TunnelError('Anfrage zu gross.', 'too_large'));
    }
    return new Promise<TunnelResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        s.pending.delete(id);
        reject(new TunnelError('Der Knoten antwortet nicht.', 'timeout'));
      }, this.o.requestTimeoutMs);
      timer.unref();
      s.pending.set(id, { resolve, reject, timer });
      try {
        s.socket.send(frame);
      } catch (err) {
        s.pending.delete(id);
        clearTimeout(timer);
        reject(new TunnelError(`Senden fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`, 'closed'));
      }
    });
  }

  private endStream(s: Session, id: number, reason: StreamCloseReason, notify: boolean): void {
    const st = s.streams.get(id);
    if (!st) return;
    s.streams.delete(id);
    if (notify) {
      try {
        s.socket.send(encodeFrame(FrameType.CLOSE, id, JSON.stringify({ reason })));
      } catch {
        /* Tunnel reisst */
      }
    }
    try {
      st.onClose(reason);
    } catch {
      /* Fehler des Aufrufers duerfen den Tunnel nicht stoeren */
    }
  }

  /** Oeffnet einen Datenstrom (z. B. `console`) auf dem Knoten. Abgelehnt wird mit onClose-Grund, nicht mit Ausnahme. */
  openStream(nodeId: string, kind: string, params: Record<string, unknown>, handlers: StreamHandlers): TunnelStream | null {
    const s = this.sessions.get(nodeId);
    if (!s) {
      handlers.onClose('tunnel_closed');
      return null;
    }
    if (s.streams.size >= MAX_STREAMS) {
      handlers.onClose('too_many');
      return null;
    }
    const id = s.nextStream;
    s.nextStream = s.nextStream >= 0xfffffffe ? 1 : s.nextStream + 1;
    s.streams.set(id, { ...handlers, unacked: 0 });
    try {
      s.socket.send(encodeFrame(FrameType.OPEN, id, JSON.stringify({ kind, params })));
    } catch {
      this.endStream(s, id, 'tunnel_closed', false);
      return null;
    }
    return {
      id,
      ack: (bytes) => {
        const st = s.streams.get(id);
        if (!st || bytes <= 0) return;
        st.unacked = Math.max(0, st.unacked - bytes);
        try {
          s.socket.send(encodeFrame(FrameType.WINDOW, id, JSON.stringify({ credit: bytes })));
        } catch {
          /* Tunnel reisst */
        }
      },
      close: () => this.endStream(s, id, 'closed', true),
    };
  }

  /** Schliesst alle Verbindungen (Herunterfahren). */
  close(): void {
    for (const s of [...this.sessions.values()]) {
      this.drop(s, 'Master faehrt herunter');
      s.socket.close(CloseCode.GOING_AWAY, 'Master faehrt herunter');
    }
  }
}
