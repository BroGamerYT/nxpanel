import dgram from 'node:dgram';
import net from 'node:net';
import { WebSocket, createWebSocketStream } from 'ws';

/**
 * Knoten-Seite des Spieler-Verkehrs: je Spieler eine eigene ausgehende Verbindung zum Hauptrechner, am anderen Ende der
 * Spielserver auf diesem Rechner. Eigene Verbindungen statt der Steuerleitung: ein voller Server bremst weder andere
 * Spieler noch die Lebenszeichen, und TCP regelt das Tempo selbst.
 *
 * Verbunden wird ausschliesslich mit 127.0.0.1 - der Hauptrechner nennt nie ein Ziel, nur Server und Port.
 */
export type RelayProtocol = 'tcp' | 'udp';
export interface RelayDial { url: string; token: string; ticket: string; port: number; protocol: RelayProtocol }

const UDP_BACKLOG = 1024 * 1024;
/** So lange darf nach dem Ende einer Seite noch der Rest durchlaufen, bevor hart getrennt wird. */
export const DRAIN_MS = 10_000;

/** Tote Verbindungen (Kabel weg, Proxy) erkennen und abbauen. Bei Rueckstau (pausiert) gilt die Leitung als lebendig. */
export function keepAlive(ws: WebSocket, everyMs = 25_000): void {
  let missed = 0;
  ws.on('pong', () => (missed = 0));
  const timer = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;
    // Waehrend viele Daten anstehen, steht der Ping hinten in der Schlange: erst mehrere ausgebliebene Antworten zaehlen
    if (missed >= 3 && !ws.isPaused && ws.bufferedAmount === 0) return ws.terminate();
    missed++;
    ws.ping();
  }, everyMs);
  timer.unref();
  ws.on('close', () => clearInterval(timer));
}

export class RelayClient {
  private readonly open = new Set<() => void>();

  constructor(private readonly maxOpen = 256) {}

  get size(): number {
    return this.open.size;
  }

  async dial(d: RelayDial): Promise<void> {
    if (this.open.size >= this.maxOpen) throw new Error('Zu viele Spielerverbindungen auf diesem Rechner.');
    const ws = new WebSocket(d.url, { headers: { authorization: `Bearer ${d.token}`, 'x-relay-ticket': d.ticket }, handshakeTimeout: 8000, maxPayload: 1024 * 1024, perMessageDeflate: false });
    let cleanup = (): void => {};
    /** Sofort abbauen (Fehler, Core beendet). */
    const close = (): void => {
      if (!this.open.delete(close)) return;
      cleanup();
      ws.terminate();
    };
    /** Eine Seite ist sauber fertig: den Rest durchlaufen lassen, dann abbauen. */
    const drain = (): void => void setTimeout(close, DRAIN_MS).unref();
    this.open.add(close);
    keepAlive(ws);
    ws.on('error', close);

    if (d.protocol === 'tcp') {
      const target = net.connect({ port: d.port, host: '127.0.0.1' });
      target.setNoDelay(true);
      const tunnel = createWebSocketStream(ws);
      tunnel.on('error', close);
      target.on('error', close);
      // Beide Seiten zu: Platz sofort freigeben, nicht erst nach der Wartezeit
      const ended = (): void => (target.destroyed && ws.readyState === WebSocket.CLOSED ? close() : drain());
      target.on('close', ended);
      ws.on('close', ended);
      tunnel.pipe(target).pipe(tunnel);
      cleanup = () => target.destroy();
    } else {
      const socket = dgram.createSocket('udp4');
      const early: Buffer[] = [];
      let ready = false;
      let closed = false;
      // "Niemand da" (Spielserver startet gerade neu) ist kein Grund, die Sitzung zu verwerfen: das macht die Ruhezeit
      socket.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code !== 'ECONNREFUSED' && err.code !== 'ECONNRESET') close();
      });
      socket.on('message', (msg) => {
        // Volle Leitung: Pakete verwerfen wie jedes Netz, nie anstauen
        if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < UDP_BACKLOG) ws.send(msg);
      });
      socket.connect(d.port, '127.0.0.1', () => {
        if (closed) return;
        ready = true;
        for (const msg of early.splice(0)) socket.send(msg);
      });
      ws.on('message', (msg: Buffer) => {
        if (closed) return;
        if (ready) socket.send(msg);
        else if (early.length < 64) early.push(msg);
      });
      ws.on('close', close);
      cleanup = () => {
        closed = true;
        socket.close();
      };
    }
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('close', () => reject(new Error('Der Hauptrechner hat die Spielerverbindung abgewiesen.')));
    });
  }

  close(): void {
    for (const c of [...this.open]) c();
  }
}
