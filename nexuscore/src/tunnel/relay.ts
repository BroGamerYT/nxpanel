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
    const close = (): void => {
      if (!this.open.delete(close)) return;
      cleanup();
      ws.terminate();
    };
    this.open.add(close);
    ws.on('error', close);
    ws.on('close', close);

    if (d.protocol === 'tcp') {
      const target = net.connect({ port: d.port, host: '127.0.0.1' });
      target.setNoDelay(true);
      const tunnel = createWebSocketStream(ws);
      tunnel.on('error', close);
      target.on('error', close);
      target.on('close', close);
      tunnel.pipe(target).pipe(tunnel);
      cleanup = () => target.destroy();
    } else {
      const socket = dgram.createSocket('udp4');
      const early: Buffer[] = [];
      socket.on('error', close);
      socket.on('message', (msg) => {
        // Volle Leitung: Pakete verwerfen wie jedes Netz, nie anstauen
        if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < UDP_BACKLOG) ws.send(msg);
      });
      let ready = false;
      socket.connect(d.port, '127.0.0.1', () => {
        ready = true;
        for (const msg of early.splice(0)) socket.send(msg);
      });
      ws.on('message', (msg: Buffer) => {
        if (ready) socket.send(msg);
        else if (early.length < 64) early.push(msg);
      });
      cleanup = () => socket.close();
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
