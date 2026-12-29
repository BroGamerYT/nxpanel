import dgram from 'node:dgram';
import net from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { PlayerIngress } from '../src/tunnel/ingress.js';
import { publicPorts } from '../src/tunnel/public-ports.js';
import { RelayClient } from '../src/tunnel/relay.js';
import type { TunnelHub } from '../src/tunnel/hub.js';

/** Hauptrechner und Knoten ohne Core: die Vermittlung laeuft wirklich, nur der Auftrag geht direkt an den Knoten. */
const RANGE = { from: 47100, to: 47160 };
const settings = new Map<string, unknown>();
const registry = { getSetting: (k: string) => settings.get(k), setSetting: (k: string, v: unknown) => void settings.set(k, v), audit: () => {} };

let wss: WebSocketServer;
let ingress: PlayerIngress;
/** Wer die eingehenden Verbindungen des Knotens annimmt. */
let target: PlayerIngress;
let testHub: { request: (node: string, req: { body: string }) => Promise<unknown> };
const relay = new RelayClient();

beforeAll(async () => {
  wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise((r) => wss.once('listening', r));
  const url = `ws://127.0.0.1:${(wss.address() as net.AddressInfo).port}`;
  const hub = {
    request: async (_node: string, req: { body: string }) => {
      const d = JSON.parse(req.body) as { ticket: string; port: number; protocol: 'tcp' | 'udp' };
      await relay.dial({ ...d, url, token: 'knoten' });
      return { status: 200 };
    },
  } as unknown as TunnelHub;
  testHub = hub as never;
  ingress = new PlayerIngress({ registry: registry as never, hub, authenticate: (t) => (t === 'knoten' ? 'n1' : null), range: () => RANGE, localPorts: () => new Set() });
  target = ingress;
  wss.on('connection', (socket, req) => target.attach(socket, req.headers.authorization, req.headers['x-relay-ticket'] as string));
});

afterAll(async () => {
  relay.close();
  ingress.stop();
  wss.close();
});

const listenTcp = (server: net.Server): Promise<number> => new Promise((r) => server.listen(0, '127.0.0.1', () => r((server.address() as net.AddressInfo).port)));
const collect = (socket: net.Socket): Promise<number> =>
  new Promise((resolve) => {
    let n = 0;
    socket.on('data', (d: Buffer) => (n += d.length));
    socket.on('close', () => resolve(n));
    socket.on('error', () => resolve(n));
  });

describe('Spieler-Verkehr', () => {
  const SIZE = 8 * 1024 * 1024;

  it('liefert alles aus, auch wenn der Spielserver danach sofort schliesst', async () => {
    const game = net.createServer((c) => c.end(Buffer.alloc(SIZE, 1)));
    const port = await listenTcp(game);
    const f = await ingress.enable('n1', 'kick', [{ port, protocol: 'tcp' }]);
    expect(await collect(net.connect(f.ports[0]!.public, '127.0.0.1'))).toBe(SIZE);
    ingress.disable('n1', 'kick');
    game.close();
  });

  it('liefert alles aus, auch wenn der Spieler danach sofort schliesst', async () => {
    let done: (n: number) => void;
    const got = new Promise<number>((r) => (done = r));
    const game = net.createServer((c) => void collect(c).then(done));
    const port = await listenTcp(game);
    const f = await ingress.enable('n1', 'upload', [{ port, protocol: 'tcp' }]);
    const player = net.connect(f.ports[0]!.public, '127.0.0.1', () => player.end(Buffer.alloc(SIZE, 2)));
    player.on('error', () => {});
    expect(await got).toBe(SIZE);
    ingress.disable('n1', 'upload');
    game.close();
  });

  it('UDP übersteht einen Neustart des Spielservers, ohne die Sitzung zu verlieren', async () => {
    const echo = async (port: number): Promise<dgram.Socket> => {
      const s = dgram.createSocket('udp4');
      s.on('message', (m, from) => s.send(m, from.port, from.address));
      await new Promise<void>((r) => s.bind(port, '127.0.0.1', r));
      return s;
    };
    let game = await echo(0);
    const port = game.address().port;
    const f = await ingress.enable('n1', 'udp', [{ port, protocol: 'udp' }], true);
    const player = dgram.createSocket('udp4');
    let answers = 0;
    player.on('message', () => answers++);
    const send = async (ms: number): Promise<void> => {
      for (let t = 0; t < ms; t += 50) {
        player.send('x', f.ports[0]!.public, '127.0.0.1');
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    await send(400);
    expect(answers).toBeGreaterThan(0);
    await new Promise<void>((r) => game.close(() => r()));
    await send(400);
    expect(relay.size).toBeGreaterThan(0);
    game = await echo(port);
    const before = answers;
    await send(600);
    expect(answers).toBeGreaterThan(before);
    ingress.disable('n1', 'udp');
    await new Promise((r) => setTimeout(r, 100));
    player.close();
    game.close();
  });

  it('UDP: unbestätigte Absender weichen einem neuen Spieler, bestätigte nicht', async () => {
    const small = new PlayerIngress({ registry: registry as never, hub: { request: (n: string, r: { body: string }) => testHub.request(n, r) } as never, authenticate: () => 'n1', range: () => RANGE, localPorts: () => new Set(), maxPerForward: 2 });
    target = small;
    const game = dgram.createSocket('udp4');
    game.on('message', (m, from) => game.send(m, from.port, from.address));
    await new Promise<void>((r) => game.bind(0, '127.0.0.1', r));
    const f = await small.enable('n1', 'voll', [{ port: game.address().port, protocol: 'udp' }], true);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const client = () => {
      const s = dgram.createSocket('udp4');
      const c = { s, got: 0, send: () => s.send('x', f.ports[0]!.public, '127.0.0.1') };
      s.on('message', () => c.got++);
      return c;
    };
    const [real, silent, late] = [client(), client(), client()];
    try {
      real.send();
      silent.send();
      await wait(500);
      real.send();
      late.send();
      await wait(300);
      expect(late.got).toBe(0); // noch zu frisch zum Verdraengen
      await wait(2700);
      late.send();
      await wait(500);
      expect(late.got).toBe(1);
      const before = real.got;
      real.send();
      await wait(300);
      expect(real.got).toBe(before + 1);
    } finally {
      target = ingress;
      small.disable('n1', 'voll');
      for (const c of [real, silent, late]) c.s.close();
      game.close();
    }
  }, 10_000);

  it('gibt die Plätze beendeter Verbindungen sofort frei', async () => {
    const game = net.createServer((c) => c.end('tschuess'));
    const port = await listenTcp(game);
    const f = await ingress.enable('n1', 'schnell', [{ port, protocol: 'tcp' }]);
    await Promise.all(Array.from({ length: 40 }, () => collect(net.connect(f.ports[0]!.public, '127.0.0.1'))));
    for (let i = 0; i < 40 && relay.size > 0; i++) await new Promise((r) => setTimeout(r, 50));
    expect(relay.size).toBe(0);
    ingress.disable('n1', 'schnell');
    game.close();
  });

  it('gibt ohne UDP-Wunsch kein UDP frei', async () => {
    await expect(ingress.enable('n1', 'nur-udp', [{ port: 2000, protocol: 'udp' }])).rejects.toThrow(/UDP/);
  });

  it('gibt Verwaltungszugänge nie frei', () => {
    const p = (name: string, protocol: 'tcp' | 'udp') => ({ name, hostPort: 1000, protocol });
    expect(publicPorts([p('rcon', 'tcp'), p('web', 'tcp'), p('webtls', 'tcp'), p('query', 'tcp'), p('app', 'tcp')])).toEqual([]);
    expect(publicPorts([p('game', 'udp'), p('query', 'udp'), p('filetransfer', 'tcp')])).toHaveLength(3);
  });
});
