import crypto from 'node:crypto';
import dgram from 'node:dgram';
import net from 'node:net';
import { createWebSocketStream, type WebSocket } from 'ws';
import { reservedPorts } from '../protocol/ports.js';
import type { ServerRegistry } from '../store/registry.js';
import { DRAIN_MS, keepAlive, type RelayProtocol } from './relay.js';
import type { PublicPort } from './public-ports.js';
import type { TunnelHub } from './hub.js';

/**
 * Hauptrechner-Seite des Spieler-Verkehrs (Spezifikation 7): oeffnet je freigegebenem Server oeffentliche Ports (TCP,
 * UDP nur auf Wunsch) und reicht jeden Spieler ueber eine eigene Verbindung an den Zusatzrechner weiter. Freigegeben wird nur auf
 * ausdruecklichen Wunsch eines Administrators.
 */
export const FORWARDS_SETTING = 'tunnel.forwards';

export interface ForwardPort { public: number; target: number; protocol: RelayProtocol }
export interface Forward { nodeId: string; serverId: string; ports: ForwardPort[] }

export interface IngressOptions {
  registry: ServerRegistry;
  hub: TunnelHub;
  authenticate: (token: string) => string | null;
  range: () => { from: number; to: number };
  /** Ports, die lokale Server belegen. */
  localPorts: () => Set<number>;
  log?: (line: string) => void;
  maxPerSource?: number;
  maxPerForward?: number;
  maxNewPerSecond?: number;
  maxNewPerSource?: number;
  udpIdleMs?: number;
  /** Solange ein Absender nicht auf eine Antwort reagiert hat, kann er gefaelscht sein: kuerzer halten, bei Platzmangel zuerst verdraengen. */
  udpUnprovenMs?: number;
  dialTimeoutMs?: number;
  /** Gleichzeitig wartende Spieler je Zusatzrechner - darueber wird abgewiesen, damit Start und Stopp nie verhungern. */
  maxDialing?: number;
}

const UNPROVEN_GRACE_MS = 3000;

interface Listener { close(): void }
interface Pending { nodeId: string; url: string; accept: (ws: WebSocket) => void }

export class IngressError extends Error {
  constructor(message: string, readonly code = 'ingress_failed') {
    super(message);
    this.name = 'IngressError';
  }
}

export class PlayerIngress {
  private readonly listeners = new Map<string, Listener[]>();
  private readonly pending = new Map<string, Pending>();
  /** Offene Datenverbindungen der Knoten - beim Herunterfahren hart trennen, sonst wartet der Server auf sie. */
  private readonly links = new Set<WebSocket>();
  private readonly o: Required<Omit<IngressOptions, 'log'>> & Pick<IngressOptions, 'log'>;

  constructor(options: IngressOptions) {
    this.o = { maxPerSource: 8, maxPerForward: 128, maxNewPerSecond: 30, maxNewPerSource: 10, udpIdleMs: 60_000, udpUnprovenMs: 15_000, dialTimeoutMs: 8000, maxDialing: 16, ...options };
  }

  list(): Forward[] {
    return this.o.registry.getSetting<Forward[]>(FORWARDS_SETTING) ?? [];
  }
  find(nodeId: string, serverId: string): Forward | undefined {
    return this.list().find((f) => f.nodeId === nodeId && f.serverId === serverId);
  }
  private save(list: Forward[]): void {
    this.o.registry.setSetting(FORWARDS_SETTING, list);
  }
  private static key(f: { nodeId: string; serverId: string }): string {
    return `${f.nodeId}/${f.serverId}`;
  }

  /** Nach dem Start des Cores: gespeicherte Freigaben wieder oeffnen. */
  async start(): Promise<void> {
    for (const f of this.list()) {
      try {
        await this.listen(f);
      } catch (err) {
        this.o.log?.(`Freigabe ${PlayerIngress.key(f)} nicht wieder geoeffnet: ${(err as Error).message}`);
      }
    }
  }
  stop(): void {
    for (const socket of this.links) socket.terminate();
    for (const key of [...this.listeners.keys()]) this.unlisten(key);
    for (const f of this.list()) for (const p of f.ports) reservedPorts.delete(p.public);
  }

  /** Gibt die Ports eines Servers frei; UDP nur auf ausdruecklichen Wunsch. Erneutes Freigeben ersetzt die alte Freigabe. */
  async enable(nodeId: string, serverId: string, available: PublicPort[], udp = false): Promise<Forward> {
    const wanted = available.filter((p) => Number.isInteger(p.port) && p.port > 0 && p.port < 65536 && (p.protocol === 'tcp' || (udp && p.protocol === 'udp'))).slice(0, 8);
    if (!wanted.length) {
      throw available.some((p) => p.protocol === 'udp')
        ? new IngressError('Dieses Spiel braucht UDP – dafür „auch UDP“ einschalten.', 'udp_required')
        : new IngressError('Dieser Server hat keinen Port, der freigegeben werden darf.', 'no_port');
    }
    const existing = this.find(nodeId, serverId);
    if (existing && wanted.length === existing.ports.length && wanted.every((w) => existing.ports.some((p) => p.target === w.port && p.protocol === w.protocol))) return existing;
    if (existing) this.disable(nodeId, serverId);
    const taken = this.o.localPorts();
    for (const f of this.list()) for (const p of f.ports) taken.add(p.public);
    const { from, to } = this.o.range();
    const ports: ForwardPort[] = [];
    const chosenFor = new Map<number, number>();
    for (const w of wanted) {
      // TCP und UDP desselben Zielports bleiben auch oeffentlich auf derselben Nummer
      let chosen = chosenFor.get(w.port);
      if (chosen === undefined) {
        // Am liebsten dieselbe Nummer wie auf dem Zusatzrechner: manche Spiele melden sie selbst an die Spielerliste
        for (const p of [w.port, ...Array.from({ length: to - from + 1 }, (_, i) => from + i)]) {
          if (p < from || p > to || taken.has(p) || reservedPorts.has(p) || !(await bindable(p))) continue;
          chosen = p;
          break;
        }
        if (chosen === undefined) throw new IngressError(`Kein freier Port im Bereich ${from}-${to}.`, 'no_free_port');
        chosenFor.set(w.port, chosen);
        taken.add(chosen);
      }
      ports.push({ public: chosen, target: w.port, protocol: w.protocol });
    }
    const forward = { nodeId, serverId, ports };
    try {
      await this.listen(forward);
    } catch (err) {
      for (const p of ports) reservedPorts.delete(p.public);
      throw new IngressError(`Port ließ sich nicht öffnen: ${(err as Error).message}`);
    }
    this.save([...this.list(), forward]);
    this.o.registry.audit('cluster.forward_open', serverId, 'core', { nodeId, ports: ports.map((p) => `${p.public}/${p.protocol}`) });
    return forward;
  }

  disable(nodeId: string, serverId: string): void {
    const found = this.find(nodeId, serverId);
    if (!found) return;
    this.unlisten(PlayerIngress.key({ nodeId, serverId }));
    for (const p of found.ports) reservedPorts.delete(p.public);
    this.save(this.list().filter((f) => !(f.nodeId === nodeId && f.serverId === serverId)));
    this.o.registry.audit('cluster.forward_close', serverId, 'core', { nodeId });
  }
  removeNode(nodeId: string): void {
    for (const f of this.list()) if (f.nodeId === nodeId) this.disable(f.nodeId, f.serverId);
  }

  /** Die eingehende Verbindung eines Knotens fuer einen wartenden Spieler. */
  attach(socket: WebSocket, authorization: string | undefined, ticket: string | undefined): void {
    const token = /^Bearer (.+)$/i.exec(authorization ?? '')?.[1] ?? '';
    const nodeId = token ? this.o.authenticate(token) : null;
    const waiting = ticket ? this.pending.get(ticket) : undefined;
    if (!nodeId || !waiting || waiting.nodeId !== nodeId) {
      socket.on('error', () => {});
      socket.close(4401, 'Abgewiesen');
      return;
    }
    this.pending.delete(ticket!);
    this.links.add(socket);
    socket.on('close', () => this.links.delete(socket));
    waiting.accept(socket);
  }

  /** Bittet den Knoten, sich fuer einen Spieler zu melden. */
  private dial(f: Forward, port: number, protocol: RelayProtocol): Promise<WebSocket> {
    return this.connect(f.nodeId, '/core/v1/relay', { serverId: f.serverId, port, protocol });
  }

  /** Bittet den Knoten um eine eigene Verbindung (Spieler oder Datei); der Auftrag traegt eine Einmal-Kennung. */
  connect(nodeId: string, url: string, job: Record<string, unknown>): Promise<WebSocket> {
    let dialing = 0;
    // Spieler und Dateien getrennt: eine Flut von Spielern darf die Verwaltung nicht aussperren
    for (const waiting of this.pending.values()) if (waiting.nodeId === nodeId && waiting.url === url) dialing++;
    if (dialing >= this.o.maxDialing) return Promise.reject(new IngressError('Zu viele Verbindungsversuche zugleich.'));
    const ticket = crypto.randomBytes(24).toString('base64url');
    return new Promise<WebSocket>((resolve, reject) => {
      const fail = (message: string): void => {
        if (!this.pending.delete(ticket)) return;
        clearTimeout(timer);
        reject(new IngressError(message));
      };
      const timer = setTimeout(() => fail('Der Zusatzrechner meldet sich nicht.'), this.o.dialTimeoutMs);
      timer.unref();
      this.pending.set(ticket, {
        nodeId,
        url,
        accept: (ws) => {
          clearTimeout(timer);
          keepAlive(ws);
          resolve(ws);
        },
      });
      this.o.hub
        .request(nodeId, { method: 'POST', url, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...job, ticket }) })
        .then((res) => {
          if (res.status < 300) return;
          let message = `Der Zusatzrechner lehnt ab (${res.status}).`;
          try {
            message = (JSON.parse(res.body) as { message?: string }).message ?? message;
          } catch {
            /* keine JSON-Antwort */
          }
          fail(message);
        })
        .catch((err: Error) => fail(err.message));
    });
  }

  private unlisten(key: string): void {
    for (const l of this.listeners.get(key) ?? []) l.close();
    this.listeners.delete(key);
  }

  private async listen(f: Forward): Promise<void> {
    const open: Listener[] = [];
    // Zuerst reservieren: scheitert das Oeffnen nach einem Neustart, darf der Port trotzdem nicht neu vergeben werden
    for (const p of f.ports) reservedPorts.add(p.public);
    try {
      for (const p of f.ports) open.push(p.protocol === 'tcp' ? await this.tcp(f, p) : await this.udp(f, p));
    } catch (err) {
      for (const l of open) l.close();
      throw err;
    }
    this.listeners.set(PlayerIngress.key(f), open);
  }

  /** Neue Verbindungen je Sekunde begrenzen (gegen Ueberflutung des Zusatzrechners). */
  private limiter(): (source: string) => boolean {
    let second = 0;
    let count = 0;
    const bySource = new Map<string, number>();
    return (source) => {
      const now = Math.floor(Date.now() / 1000);
      if (now !== second) {
        second = now;
        count = 0;
        bySource.clear();
      }
      // Erst je Quelle: wer staendig neu verbindet, verbraucht nicht das Kontingent der anderen
      const own = (bySource.get(source) ?? 0) + 1;
      if (bySource.size < 10_000 || bySource.has(source)) bySource.set(source, own);
      if (own > this.o.maxNewPerSource) return false;
      return ++count <= this.o.maxNewPerSecond;
    };
  }

  private tcp(f: Forward, p: ForwardPort): Promise<Listener> {
    const sockets = new Set<net.Socket>();
    const sources = new Map<string, number>();
    const allowed = this.limiter();
    const server = net.createServer((player) => {
      const source = player.remoteAddress ?? '';
      const used = sources.get(source) ?? 0;
      if (sockets.size >= this.o.maxPerForward || used >= this.o.maxPerSource || !allowed(source)) return void player.destroy();
      sockets.add(player);
      sources.set(source, used + 1);
      player.setNoDelay(true);
      player.pause();
      let ws: WebSocket | null = null;
      const linger = (): void => void setTimeout(() => player.destroy(), DRAIN_MS).unref();
      player.on('error', () => {
        player.destroy();
        ws?.terminate();
      });
      player.on('close', () => {
        sockets.delete(player);
        const left = (sources.get(source) ?? 1) - 1;
        if (left > 0) sources.set(source, left);
        else sources.delete(source);
        const socket = ws;
        if (socket) setTimeout(() => socket.terminate(), DRAIN_MS).unref();
      });
      this.dial(f, p.target, 'tcp').then(
        (socket) => {
          if (player.destroyed) return socket.terminate();
          ws = socket;
          const tunnel = createWebSocketStream(socket);
          tunnel.on('error', () => player.destroy());
          socket.on('close', linger);
          player.pipe(tunnel).pipe(player);
        },
        () => player.destroy(),
      );
    });
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ port: p.public, host: '0.0.0.0', exclusive: true }, () => {
        server.removeListener('error', reject);
        server.on('error', () => {});
        resolve({
          close: () => {
            server.close();
            for (const s of sockets) s.destroy();
          },
        });
      });
    });
  }

  private udp(f: Forward, p: ForwardPort): Promise<Listener> {
    interface Session { ws: WebSocket | null; early: Buffer[]; idle: NodeJS.Timeout; source: string; since: number; answered: boolean; proven: boolean }
    const server = dgram.createSocket('udp4');
    const sessions = new Map<string, Session>();
    const allowed = this.limiter();
    let closed = false;
    const drop = (key: string): void => {
      const s = sessions.get(key);
      if (!s) return;
      sessions.delete(key);
      clearTimeout(s.idle);
      s.ws?.terminate();
    };
    const touch = (key: string, s: Session): void => {
      clearTimeout(s.idle);
      s.idle = setTimeout(() => drop(key), s.proven ? this.o.udpIdleMs : Math.min(this.o.udpUnprovenMs, this.o.udpIdleMs));
      s.idle.unref();
    };
    /** Platz schaffen: die aelteste unbestaetigte Sitzung weicht, wenn sie schon Zeit fuer eine Antwort hatte. */
    const makeRoom = (): boolean => {
      for (const [key, s] of sessions) {
        if (s.proven || Date.now() - s.since < UNPROVEN_GRACE_MS) continue;
        drop(key);
        return true;
      }
      return false;
    };
    server.on('message', (msg, from) => {
      if (!from.port) return; // gefaelschtes Paket: dorthin liesse sich nicht antworten
      const key = `${from.address}:${from.port}`;
      let s = sessions.get(key);
      if (!s) {
        let same = 0;
        for (const other of sessions.values()) if (other.source === from.address) same++;
        if (same >= this.o.maxPerSource || !allowed(from.address)) return;
        if (sessions.size >= this.o.maxPerForward && !makeRoom()) return;
        const session: Session = { ws: null, early: [], idle: setTimeout(() => {}, 0), source: from.address, since: Date.now(), answered: false, proven: false };
        s = session;
        sessions.set(key, session);
        this.dial(f, p.target, 'udp').then(
          (ws) => {
            if (sessions.get(key) !== session) return ws.terminate();
            session.ws = ws;
            ws.on('error', () => drop(key));
            ws.on('close', () => drop(key));
            ws.on('message', (data: Buffer) => {
              if (closed || sessions.get(key) !== session) return;
              session.answered = true;
              touch(key, session);
              server.send(data, from.port, from.address);
            });
            for (const early of session.early.splice(0)) ws.send(early);
          },
          () => drop(key),
        );
      }
      if (s.answered) s.proven = true;
      touch(key, s);
      if (!s.ws) {
        if (s.early.length < 32) s.early.push(msg);
      } else if (s.ws.readyState === s.ws.OPEN && s.ws.bufferedAmount < 1024 * 1024) s.ws.send(msg);
    });
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.bind({ port: p.public, address: '0.0.0.0', exclusive: true }, () => {
        server.removeListener('error', reject);
        server.on('error', () => {});
        resolve({
          close: () => {
            closed = true;
            for (const key of [...sessions.keys()]) drop(key);
            server.close();
          },
        });
      });
    });
  }
}

/**
 * Frei fuer TCP und UDP? Auch 127.0.0.1 wird geprueft: unter Windows laesst sich 0.0.0.0 belegen, obwohl ein anderes
 * Programm schon nur auf 127.0.0.1 lauscht - Verbindungen von diesem Rechner kaemen dann dort an.
 */
async function bindable(port: number): Promise<boolean> {
  const tcp = (host: string): Promise<boolean> =>
    new Promise((resolve) => {
      const s = net.createServer();
      s.once('error', () => resolve(false));
      s.listen({ port, host, exclusive: true }, () => s.close(() => resolve(true)));
    });
  const udp = (address: string): Promise<boolean> =>
    new Promise((resolve) => {
      const s = dgram.createSocket('udp4');
      s.once('error', () => resolve(false));
      s.bind({ port, address, exclusive: true }, () => s.close(() => resolve(true)));
    });
  return (await tcp('0.0.0.0')) && (await tcp('127.0.0.1')) && (await udp('0.0.0.0')) && (await udp('127.0.0.1'));
}
