import { afterEach, describe, expect, it } from 'vitest';
import net from 'node:net';
import { WebSocketServer } from 'ws';

// Tunnel T2: Datenstroeme mit Flusssteuerung. Knoten = echter TunnelClient, Master = Hub an einem echten WebSocket-Server.
process.env.NEXUSCORE_MODE = 'test';
const { TunnelHub } = await import('../src/tunnel/hub.js');
const { TunnelClient } = await import('../src/tunnel/client.js');
const { EventBus } = await import('../src/protocol/events.js');
const { consoleOpeners, STREAM_WINDOW, MAX_QUEUE, MAX_STREAMS } = await import('../src/tunnel/streams.js');
const { isTunnelAllowed } = await import('../src/tunnel/allowlist.js');
type Sink = import('../src/tunnel/streams.js').StreamSink;

const TOKEN = 'tunnel-token-0123456789abcdefgh';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 6000, what = 'Bedingung'): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error(`Zeitueberschreitung: ${what}`);
    await sleep(15);
  }
}

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
});

async function setup(streams: Parameters<typeof makeClient>[1]) {
  const hub = new TunnelHub({ authenticate: (t, c) => (t === TOKEN ? c : null), pingIntervalMs: 100, deadAfterMs: 800, helloTimeoutMs: 500 });
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((r) => wss.once('listening', () => r()));
  wss.on('connection', (socket, req) => hub.accept(socket, req.headers.authorization));
  const port = (wss.address() as net.AddressInfo).port;
  const client = makeClient(port, streams);
  client.start();
  cleanups.push(async () => {
    client.stop();
    for (const c of wss.clients) c.terminate();
    await new Promise<void>((r) => wss.close(() => r()));
    hub.close();
  });
  await until(() => hub.isOnline('n1'), 5000, 'Knoten online');
  return { hub, client };
}
function makeClient(port: number, streams: ConstructorParameters<typeof TunnelClient>[0]['streams']) {
  return new TunnelClient({
    url: `ws://127.0.0.1:${port}/core/v1/tunnel`, token: TOKEN, nodeId: 'n1', coreVersion: '1.0.0',
    inject: async () => ({ status: 200, headers: {}, body: '{}' }), streams, deadAfterMs: 800, backoffBaseMs: 50, backoffMaxMs: 200,
  });
}

describe('Allowlist', () => {
  it('Konsole und Befehl sind ueber den Tunnel erlaubt, Dateien weiterhin nicht', () => {
    expect(isTunnelAllowed('GET', '/core/v1/servers/abc/logs?limit=50')).toBe(true);
    expect(isTunnelAllowed('POST', '/core/v1/servers/abc/command')).toBe(true);
    expect(isTunnelAllowed('GET', '/core/v1/servers/abc/files')).toBe(false);
    expect(isTunnelAllowed('GET', '/core/v1/servers/abc/command')).toBe(false);
  });
});

describe('Konsole ueber den Tunnel', () => {
  it('Verlauf, neue Zeilen und Statuswechsel kommen an; unbekannter Server wird abgewiesen', async () => {
    const bus = new EventBus();
    bus.emit({ type: 'console', serverId: 'srv', line: 'alt-1', stream: 'stdout', ts: new Date().toISOString() });
    const { hub } = await setup(consoleOpeners(bus, async (id) => id === 'srv'));
    let text = '';
    const closed: string[] = [];
    const st = hub.openStream('n1', 'console', { serverId: 'srv' }, { onData: (d, ack) => { text += d.toString(); ack(); }, onClose: (r) => closed.push(r) });
    expect(st).not.toBeNull();
    await until(() => text.includes('alt-1'));
    bus.emit({ type: 'console', serverId: 'srv', line: 'neu-2', stream: 'stdout', ts: new Date().toISOString() });
    bus.emit({ type: 'console', serverId: 'andere', line: 'fremd', stream: 'stdout', ts: new Date().toISOString() });
    await until(() => text.includes('neu-2'));
    expect(text).not.toContain('fremd');

    hub.openStream('n1', 'console', { serverId: 'gibts-nicht' }, { onData: () => {}, onClose: (r) => closed.push(r) });
    hub.openStream('n1', 'console', { serverId: '../x' }, { onData: () => {}, onClose: (r) => closed.push(r) });
    hub.openStream('n1', 'files', {}, { onData: () => {}, onClose: (r) => closed.push(r) });
    await until(() => closed.length === 3);
    expect(closed.sort()).toEqual(['bad_params', 'not_found', 'unknown_kind']);
    st!.close();
  });

  it('Knoten ohne Quellen lehnt jeden Strom ab', async () => {
    const { hub } = await setup(undefined);
    const closed: string[] = [];
    hub.openStream('n1', 'console', { serverId: 'a' }, { onData: () => {}, onClose: (r) => closed.push(r) });
    await until(() => closed.length === 1);
    expect(closed).toEqual(['unknown_kind']);
  });

  it('Quelle wird aufgeraeumt, wenn der Master den Strom schliesst oder der Tunnel reisst', async () => {
    let subs = 0;
    const { hub, client } = await setup({ t: (_p, sink: Sink) => { subs++; sink.push('x'); return () => { subs--; }; } });
    const a = hub.openStream('n1', 't', {}, { onData: (_d, ack) => ack(), onClose: () => {} });
    const b = hub.openStream('n1', 't', {}, { onData: (_d, ack) => ack(), onClose: () => {} });
    await until(() => subs === 2);
    a!.close();
    await until(() => subs === 1);
    client.stop();
    await until(() => subs === 0);
    void b;
  });
});

describe('Flusssteuerung', () => {
  it('ein nicht lesender Master-Leser stoppt nur seinen Strom: Knoten sendet nicht mehr als das Fenster und beendet ihn mit "slow"', async () => {
    let slowSink: Sink | null = null;
    let fastSink: Sink | null = null;
    const { hub } = await setup({
      slow: (_p, sink: Sink) => { slowSink = sink; return () => {}; },
      fast: (_p, sink: Sink) => { fastSink = sink; return () => {}; },
    });
    let slowBytes = 0;
    const slowClosed: string[] = [];
    // Blockierter Leser: bestaetigt nie
    hub.openStream('n1', 'slow', {}, { onData: (d) => { slowBytes += d.length; }, onClose: (r) => slowClosed.push(r) });
    let fastText = '';
    const fastClosed: string[] = [];
    hub.openStream('n1', 'fast', {}, { onData: (d, ack) => { fastText += d.toString(); ack(); }, onClose: (r) => fastClosed.push(r) });
    await until(() => slowSink !== null && fastSink !== null);

    const chunk = 'x'.repeat(8 * 1024);
    for (let i = 0; i < 100; i++) slowSink!.push(chunk); // 800 KiB, weit ueber Fenster und Warteschlange
    await until(() => slowClosed.length === 1, 4000, 'slow beendet');
    expect(slowClosed).toEqual(['slow']);
    expect(slowBytes).toBeLessThanOrEqual(STREAM_WINDOW);

    // Der andere Strom und der Tunnel laufen weiter
    fastSink!.push('hallo\n');
    await until(() => fastText === 'hallo\n');
    expect(fastClosed).toEqual([]);
    expect(hub.isOnline('n1')).toBe(true);
    expect((await hub.request('n1', { method: 'GET', url: '/core/v1/info' })).status).toBe(200);
  });

  it('mit Freigabe fliesst auch mehr als das Fenster, ohne Verlust und in Reihenfolge', async () => {
    let sink: Sink | null = null;
    const { hub } = await setup({ big: (_p, s: Sink) => { sink = s; return () => {}; } });
    const got: Buffer[] = [];
    hub.openStream('n1', 'big', {}, { onData: (d, ack) => { got.push(d); setTimeout(ack, 1); }, onClose: () => {} });
    await until(() => sink !== null);
    // Kleiner als MAX_QUEUE je Stoss, insgesamt ein Vielfaches des Fensters
    const parts: string[] = [];
    for (let round = 0; round < 6; round++) {
      const s = String(round).repeat(MAX_QUEUE / 2);
      parts.push(s);
      sink!.push(s);
      await until(() => Buffer.concat(got).length >= parts.join('').length, 5000, `Runde ${round}`);
    }
    expect(Buffer.concat(got).toString()).toBe(parts.join(''));
  });

  it('Master beendet einen Strom, wenn der Knoten sich nicht ans Fenster haelt', async () => {
    const hub = new TunnelHub({ authenticate: (t, c) => (t === TOKEN ? c : null), pingIntervalMs: 100, deadAfterMs: 800, helloTimeoutMs: 500 });
    const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await new Promise<void>((r) => wss.once('listening', () => r()));
    wss.on('connection', (socket, req) => hub.accept(socket, req.headers.authorization));
    cleanups.push(async () => { for (const c of wss.clients) c.terminate(); await new Promise<void>((r) => wss.close(() => r())); hub.close(); });
    const { WebSocket } = await import('ws');
    const { FrameType, encodeFrame, decodeFrame } = await import('../src/tunnel/frame.js');
    const port = (wss.address() as net.AddressInfo).port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/x`, { headers: { authorization: `Bearer ${TOKEN}` } });
    const seen: number[] = [];
    ws.on('message', (d: Buffer) => seen.push(decodeFrame(d).type));
    await new Promise<void>((r) => ws.once('open', () => r()));
    ws.send(encodeFrame(FrameType.HELLO, 0, JSON.stringify({ v: 1, nodeId: 'n1', coreVersion: 'x' })));
    await until(() => hub.isOnline('n1'));
    const closed: string[] = [];
    const st = hub.openStream('n1', 'console', {}, { onData: () => {}, onClose: (r) => closed.push(r) });
    await until(() => seen.includes(FrameType.OPEN));
    for (let i = 0; i < 5; i++) ws.send(encodeFrame(FrameType.DATA, st!.id, Buffer.alloc(16 * 1024)));
    await until(() => closed.length === 1);
    expect(closed).toEqual(['slow']);
    expect(hub.isOnline('n1')).toBe(true);
    ws.close();
  });

  it(`hoechstens ${MAX_STREAMS} offene Stroeme je Knoten`, async () => {
    const { hub } = await setup({ t: () => () => {} });
    const closed: string[] = [];
    for (let i = 0; i < MAX_STREAMS; i++) hub.openStream('n1', 't', {}, { onData: () => {}, onClose: (r) => closed.push(r) });
    expect(closed).toEqual([]);
    expect(hub.openStream('n1', 't', {}, { onData: () => {}, onClose: (r) => closed.push(r) })).toBeNull();
    expect(closed).toEqual(['too_many']);
  });

  it('ohne Verbindung: sofort "tunnel_closed"; bei reissendem Tunnel enden offene Stroeme', async () => {
    const hub = new TunnelHub({ authenticate: () => null });
    const closed: string[] = [];
    expect(hub.openStream('nirgends', 'console', {}, { onData: () => {}, onClose: (r) => closed.push(r) })).toBeNull();
    expect(closed).toEqual(['tunnel_closed']);

    const { hub: h2, client } = await setup({ t: () => () => {} });
    const c2: string[] = [];
    h2.openStream('n1', 't', {}, { onData: () => {}, onClose: (r) => c2.push(r) });
    client.stop();
    await until(() => c2.length === 1);
    expect(c2).toEqual(['tunnel_closed']);
  });
});
