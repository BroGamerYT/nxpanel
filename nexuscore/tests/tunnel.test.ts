import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';

// Tunnel (T1): der Knoten ist ein echter Core im Knoten-Modus, der Master ist der Hub an einem echten WebSocket-Server.
process.env.NEXUSCORE_TOKEN = 'node-token-0123456789abcdefghij';
process.env.NEXUSCORE_MODE = 'test';
process.env.NEXUSCORE_ROLE = 'node';

const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');
const { TunnelHub, TunnelError } = await import('../src/tunnel/hub.js');
const { TunnelClient, backoffDelay } = await import('../src/tunnel/client.js');
const { FrameType, CloseCode, encodeFrame, decodeFrame, TunnelProtocolError, MAX_PAYLOAD_BYTES } = await import('../src/tunnel/frame.js');
const { isTunnelAllowed } = await import('../src/tunnel/allowlist.js');

const TOKEN = process.env.NEXUSCORE_TOKEN as string;
const TUNNEL_TOKEN = 'tunnel-token-0123456789abcdefgh';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 8000, what = 'Bedingung'): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error(`Zeitueberschreitung: ${what}`);
    await sleep(20);
  }
}

describe('Rahmen', () => {
  it('Hin und zurueck, auch mit leerer und grosser Nutzlast', () => {
    for (const payload of [Buffer.alloc(0), Buffer.from('hallo'), Buffer.alloc(MAX_PAYLOAD_BYTES, 7)]) {
      const f = decodeFrame(encodeFrame(FrameType.DATA, 0xfffffffe, payload));
      expect(f.type).toBe(FrameType.DATA);
      expect(f.streamId).toBe(0xfffffffe);
      expect(f.payload.equals(payload)).toBe(true);
    }
  });
  it('Fehlerhafte Rahmen sind Protokollfehler', () => {
    const ok = encodeFrame(FrameType.PING, 1, 'x');
    expect(() => decodeFrame(ok.subarray(0, 5))).toThrow(TunnelProtocolError); // zu kurz
    expect(() => decodeFrame(Buffer.concat([ok, Buffer.from('z')]))).toThrow(TunnelProtocolError); // zu lang
    expect(() => decodeFrame(ok.subarray(0, ok.length - 1))).toThrow(TunnelProtocolError); // abgeschnitten
    const bad = Buffer.from(ok); bad.writeUInt8(99, 0);
    expect(() => decodeFrame(bad)).toThrow(TunnelProtocolError); // unbekannter Typ
    const huge = Buffer.from(ok); huge.writeUInt32BE(MAX_PAYLOAD_BYTES + 1, 5);
    expect(() => decodeFrame(huge)).toThrow(TunnelProtocolError); // Laenge ueber Grenze
    expect(() => encodeFrame(FrameType.DATA, 1, Buffer.alloc(MAX_PAYLOAD_BYTES + 1))).toThrow(TunnelProtocolError);
    expect(() => encodeFrame(FrameType.DATA, -1)).toThrow(TunnelProtocolError);
  });
});

describe('Allowlist', () => {
  it('erlaubt nur die festgelegten Routen', () => {
    for (const [m, u] of [['GET', '/core/v1/info'], ['GET', '/core/v1/servers'], ['GET', '/core/v1/servers?x=1'], ['POST', '/core/v1/servers/from-egg'], ['POST', '/core/v1/servers/abc-1/start'], ['POST', '/core/v1/servers/abc-1/stop'], ['POST', '/core/v1/servers/abc-1/kill'], ['GET', '/core/v1/servers/abc-1/stats'], ['GET', '/core/v1/servers/abc-1/logs'], ['POST', '/core/v1/servers/abc-1/command']] as const) {
      expect(isTunnelAllowed(m, u), `${m} ${u}`).toBe(true);
    }
  });
  it('weist alles andere ab, auch getarnte Pfade', () => {
    for (const [m, u] of [
      ['GET', '/api/v1/servers'], ['GET', '/api/panel/servers'], ['GET', '/core/v1/tunnel'], ['GET', '/core/v1/tunnel/nodes'], ['POST', '/core/v1/pair'],
      ['POST', '/core/v1/servers'], ['DELETE', '/core/v1/servers'], ['DELETE', '/core/v1/servers/from-egg/x'], ['GET', '/core/v1/servers/abc'], ['GET', '/core/v1/servers/abc/command'],
      ['POST', '/core/v1/servers/abc/logs'], ['GET', '/core/v1/stream'], ['GET', '/core/v1/servers/abc/files'], ['POST', '/core/v1/info'], ['PUT', '/core/v1/servers/from-egg'],
      ['GET', '/core/v1/servers/../../api/v1/servers'], ['POST', '/core/v1/servers/../servers/x/start'], ['GET', '/core/v1/%2e%2e/api/v1/servers'], ['GET', '/core/v1/%252e%252e/api/v1/x'],
      ['GET', '//core/v1/servers'], ['GET', '/core//v1/servers'], ['GET', '/core\\v1\\servers'], ['GET', '/CORE/V1/SERVERS'], ['GET', 'core/v1/servers'], ['GET', 'http://x/core/v1/servers'],
      ['POST', '/core/v1/servers/a b/start'], ['POST', '/core/v1/servers/a/b/start'], ['GET', `/core/v1/servers?${'a'.repeat(3000)}`], ['GET', ''],
    ] as const) {
      expect(isTunnelAllowed(m, u), `${m} ${u.slice(0, 60)}`).toBe(false);
    }
  });
});

describe('Wiederverbindung: Backoff und Streuung', () => {
  it('verdoppelt bis 30 s und streut um +-20 %', () => {
    expect(backoffDelay(0, () => 0.5)).toBe(1000);
    expect(backoffDelay(1, () => 0.5)).toBe(2000);
    expect(backoffDelay(2, () => 0.5)).toBe(4000);
    expect(backoffDelay(4, () => 0.5)).toBe(16000);
    expect(backoffDelay(5, () => 0.5)).toBe(30000);
    expect(backoffDelay(500, () => 0.5)).toBe(30000);
    expect(backoffDelay(0, () => 0)).toBe(800);
    expect(backoffDelay(0, () => 1)).toBe(1200);
    expect(backoffDelay(9, () => 1)).toBe(36000);
    const seen = new Set<number>();
    for (let i = 0; i < 50; i++) {
      const d = backoffDelay(3);
      expect(d).toBeGreaterThanOrEqual(6400);
      expect(d).toBeLessThanOrEqual(9600);
      seen.add(d);
    }
    expect(seen.size).toBeGreaterThan(10); // gestreut, nicht alle gleich
  });
  it('Client verlangt wss:// (ws:// nur zu Loopback) und ein langes Token', () => {
    const base = { token: TUNNEL_TOKEN, nodeId: 'a', coreVersion: '1', inject: async () => ({ status: 200, headers: {}, body: '' }) };
    expect(() => new TunnelClient({ ...base, url: 'ws://master.example.org/core/v1/tunnel' })).toThrow(/wss/);
    expect(() => new TunnelClient({ ...base, url: 'http://master.example.org/core/v1/tunnel' })).toThrow(/wss/);
    expect(() => new TunnelClient({ ...base, url: 'wss://master.example.org/core/v1/tunnel' })).not.toThrow();
    expect(() => new TunnelClient({ ...base, url: 'ws://127.0.0.1:1/x' })).not.toThrow();
    expect(() => new TunnelClient({ ...base, url: 'ws://master.example.org/x', allowInsecure: true })).not.toThrow();
    expect(() => new TunnelClient({ ...base, token: 'kurz', url: 'wss://m/x' })).toThrow(/Zugangstoken/);
  });
});

describe('Abweisung beim Verbindungsaufbau', () => {
  it('403 (unbekannter Hostname, Proxy) ist kein Widerruf: der Knoten versucht es weiter', async () => {
    let tries = 0;
    const web = createServer();
    web.on('upgrade', (_req, socket) => {
      tries++;
      socket.on('error', () => {}); // der Knoten bricht ab (ECONNRESET unter Windows)
      socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    });
    await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
    const seen: Array<[string, string | undefined]> = [];
    const client = new TunnelClient({ url: `ws://127.0.0.1:${(web.address() as { port: number }).port}/x`, token: TUNNEL_TOKEN, nodeId: 'a', coreVersion: '1', inject: async () => ({ status: 200, headers: {}, body: '' }), backoffBaseMs: 20, backoffMaxMs: 40, onState: (s, d) => seen.push([s, d]) });
    client.start();
    const end = Date.now() + 3000;
    while (tries < 3 && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
    client.stop();
    web.close();
    expect(tries).toBeGreaterThanOrEqual(3);
    expect(seen.map(([s]) => s)).not.toContain('revoked');
    expect(seen.some(([s, d]) => s === 'offline' && d?.includes('NEXUSCORE_ALLOWED_HOSTS'))).toBe(true);
  });
});

// ------------------------------------------------------------- zwei Seiten, echte Verbindung

let dir: string;
let node: Awaited<ReturnType<typeof createCoreServer>>;
let injected: string[] = [];
let hubEvents: string[] = [];

const FAST = { pingIntervalMs: 100, deadAfterMs: 600, helloTimeoutMs: 400, requestTimeoutMs: 1500 };
const makeHub = (extra: Partial<ConstructorParameters<typeof TunnelHub>[0]> = {}) =>
  new TunnelHub({ authenticate: (t, claimed) => (t === TUNNEL_TOKEN ? claimed : null), onChange: (e) => hubEvents.push(`${e.type}:${e.nodeId}`), ...FAST, ...extra });

/** WebSocket-Server, der Verbindungen an einen Hub gibt - der "Master" ohne den ganzen Core. */
async function masterOn(hub: InstanceType<typeof TunnelHub>, port = 0) {
  const wss = new WebSocketServer({ host: '127.0.0.1', port });
  await new Promise<void>((r) => wss.once('listening', () => r()));
  wss.on('connection', (socket, req) => hub.accept(socket, req.headers.authorization));
  return { wss, port: (wss.address() as net.AddressInfo).port, close: async () => { for (const c of wss.clients) c.terminate(); await new Promise<void>((r) => wss.close(() => r())); } };
}

const nodeInject = async (r: { method: string; url: string; headers: Record<string, string>; body: string | null }) => {
  injected.push(`${r.method} ${r.url}`);
  const res = await node.inject({ method: r.method as 'GET' | 'POST', url: r.url, headers: { ...r.headers, host: 'localhost', authorization: `Bearer ${TOKEN}` }, ...(r.body !== null ? { payload: r.body } : {}) });
  return { status: res.statusCode, headers: { 'content-type': String(res.headers['content-type'] ?? '') }, body: res.body };
};

const makeClient = (port: number, extra: Partial<ConstructorParameters<typeof TunnelClient>[0]> = {}, states?: string[]) =>
  new TunnelClient({ url: `ws://127.0.0.1:${port}/core/v1/tunnel`, token: TUNNEL_TOKEN, nodeId: 'freund-1', coreVersion: '9.9.9', inject: nodeInject, deadAfterMs: 600, backoffBaseMs: 50, backoffMaxMs: 200, onState: (s) => states?.push(s), ...extra });

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-tunnel-'));
  const registry = await ServerRegistry.open(dir);
  const driver = new MockDriver();
  await driver.initialize();
  node = await createCoreServer(driver, new EventBus(), registry, { installs: null, scheduler: false });
  await node.ready();
  // Die erste Anfrage laedt vieles nach: auf einem ausgelasteten Rechner dauert das laenger als deadAfterMs
  await node.inject({ method: 'GET', url: '/core/v1/info', headers: { host: 'localhost', authorization: `Bearer ${TOKEN}` } });
});
afterAll(async () => {
  await node.close();
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

describe('Verbindung und Anfragen', () => {
  it('Knoten verbindet sich, erscheint in der Liste und antwortet auf REQ aus seinem eigenen Core', async () => {
    hubEvents = []; injected = [];
    const hub = makeHub();
    const m = await masterOn(hub);
    const states: string[] = [];
    const client = makeClient(m.port, {}, states);
    client.start();
    try {
      // Der Master meldet online schon beim Senden von HELLO_OK, der Knoten erst beim Empfang
      await until(() => hub.isOnline('freund-1') && client.state === 'online', 5000, 'Knoten online');
      expect(hub.list()).toMatchObject([{ nodeId: 'freund-1', coreVersion: '9.9.9' }]);
      expect(hubEvents).toEqual(['connected:freund-1']);

      const info = await hub.request('freund-1', { method: 'GET', url: '/core/v1/info' });
      expect(info.status).toBe(200);
      expect(JSON.parse(info.body).status).toBe('ok');

      const list = await hub.request('freund-1', { method: 'GET', url: '/core/v1/servers' });
      expect(list.status).toBe(200);
      expect(Array.isArray(JSON.parse(list.body).servers)).toBe(true);

      // Die Route erreicht den Handler des Knotens: ohne Spiel antwortet dessen eigene Pruefung mit 400, nicht der Tunnel
      const create = await hub.request('freund-1', { method: 'POST', url: '/core/v1/servers/from-egg', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'X' }) });
      expect(create.status).toBe(400);
      expect(JSON.parse(create.body).code).not.toBe('tunnel_forbidden');
      expect(injected).toContain('POST /core/v1/servers/from-egg');

      // Lebenszeichen laufen: Rundlaufzeit ist gemessen
      await until(() => hub.list()[0]?.rttMs !== null, 3000, 'rtt');
    } finally {
      client.stop();
      await m.close();
      hub.close();
    }
  });

  it('Routen ausserhalb der Allowlist werden am Knoten abgewiesen und erreichen den Core nie', async () => {
    injected = [];
    const hub = makeHub();
    const m = await masterOn(hub);
    const client = makeClient(m.port);
    client.start();
    try {
      await until(() => hub.isOnline('freund-1'));
      for (const [method, url] of [['GET', '/api/v1/servers'], ['GET', '/api/panel/servers'], ['POST', '/core/v1/pair'], ['GET', '/core/v1/servers/abc/files'], ['GET', '/core/v1/%2e%2e/api/v1/servers'], ['GET', '/core/v1/stream']] as const) {
        const r = await hub.request('freund-1', { method, url });
        expect(r.status, `${method} ${url}`).toBe(403);
        expect(JSON.parse(r.body).code).toBe('tunnel_forbidden');
      }
      expect(injected).toEqual([]); // nichts davon wurde im Core ausgefuehrt
    } finally {
      client.stop();
      await m.close();
      hub.close();
    }
  });

  it('Anmeldung und Host des Masters werden nicht uebernommen - der Knoten setzt sie selbst', async () => {
    const seen: Array<Record<string, string>> = [];
    const hub = makeHub();
    const m = await masterOn(hub);
    const client = makeClient(m.port, { inject: async (r) => { seen.push(r.headers); return { status: 200, headers: {}, body: '{}' }; } });
    client.start();
    try {
      await until(() => hub.isOnline('freund-1'));
      await hub.request('freund-1', { method: 'POST', url: '/core/v1/servers/a/start', headers: { authorization: 'Bearer boese', host: 'evil.example', origin: 'http://evil.example', cookie: 'x=1', 'content-type': 'application/json' } });
      expect(seen).toEqual([{ 'content-type': 'application/json' }]);
    } finally {
      client.stop();
      await m.close();
      hub.close();
    }
  });
});

describe('Zugang', () => {
  it('falsches Token: abgewiesen, der Knoten gibt auf statt endlos zu klopfen', async () => {
    const hub = makeHub();
    const m = await masterOn(hub);
    const states: string[] = [];
    const client = makeClient(m.port, { token: 'falsches-token-0123456789abcdef' }, states);
    client.start();
    try {
      await until(() => client.state === 'revoked', 4000, 'revoked');
      await sleep(600); // genug Zeit fuer mehrere Backoff-Versuche, falls er weiter klopfen wuerde
      expect(states.filter((s) => s === 'connecting')).toHaveLength(1);
      expect(hub.list()).toEqual([]);
    } finally {
      client.stop();
      await m.close();
      hub.close();
    }
  });

  it('ungueltige Knoten-ID wird abgewiesen, ebenso fehlendes HELLO, Textrahmen und falsche Version', async () => {
    const hub = makeHub();
    const m = await masterOn(hub);
    const closeCode = (setup: (ws: WebSocket) => void, headers: Record<string, string> = { authorization: `Bearer ${TUNNEL_TOKEN}` }) =>
      new Promise<number>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${m.port}/core/v1/tunnel`, { headers });
        ws.on('open', () => setup(ws));
        ws.on('close', (c) => resolve(c));
        ws.on('error', () => {});
      });
    const hello = (o: object) => encodeFrame(FrameType.HELLO, 0, JSON.stringify(o));
    try {
      expect(await closeCode((ws) => ws.send(hello({ v: 1, nodeId: '../../etc' })))).toBe(CloseCode.UNAUTHORIZED);
      expect(await closeCode((ws) => ws.send(hello({ v: 1, nodeId: 'a' })), {})).toBe(CloseCode.UNAUTHORIZED); // kein Token
      expect(await closeCode((ws) => ws.send(hello({ v: 1, nodeId: 'a' })), { authorization: 'Bearer falsch' })).toBe(CloseCode.UNAUTHORIZED);
      expect(await closeCode((ws) => ws.send(hello({ v: 2, nodeId: 'a' })))).toBe(CloseCode.PROTOCOL);
      expect(await closeCode(() => {})).toBe(CloseCode.PROTOCOL); // HELLO kommt nie
      expect(await closeCode((ws) => ws.send('{"v":1}'))).toBe(CloseCode.PROTOCOL); // Text statt Binaerrahmen
      expect(await closeCode((ws) => ws.send(encodeFrame(FrameType.PING, 0)))).toBe(CloseCode.PROTOCOL); // erst HELLO
      expect(await closeCode((ws) => ws.send(Buffer.from([1, 2, 3])))).toBe(CloseCode.PROTOCOL); // kaputter Rahmen
      expect(hub.list()).toEqual([]);
    } finally {
      await m.close();
      hub.close();
    }
  });

  it('Nach HELLO angenommen: ein unerwarteter Rahmentyp schliesst die Verbindung', async () => {
    const hub = makeHub();
    const m = await masterOn(hub);
    try {
      const ws = new WebSocket(`ws://127.0.0.1:${m.port}/core/v1/tunnel`, { headers: { authorization: `Bearer ${TUNNEL_TOKEN}` } });
      const closed = new Promise<number>((r) => ws.on('close', (c) => r(c)));
      ws.on('open', () => ws.send(encodeFrame(FrameType.HELLO, 0, JSON.stringify({ v: 1, nodeId: 'roh' }))));
      ws.on('message', () => { ws.send(encodeFrame(FrameType.DGRAM, 1, 'x')); });
      expect(await closed).toBe(CloseCode.PROTOCOL);
      await until(() => !hub.isOnline('roh'));
    } finally {
      await m.close();
      hub.close();
    }
  });

  it('zweite Verbindung desselben Knotens ersetzt die erste, ohne dass beide sich gegenseitig verdraengen', async () => {
    const hub = makeHub();
    const m = await masterOn(hub);
    const s1: string[] = [];
    const s2: string[] = [];
    const c1 = makeClient(m.port, {}, s1);
    const c2 = makeClient(m.port, {}, s2);
    c1.start();
    try {
      await until(() => c1.state === 'online');
      c2.start();
      await until(() => c1.state === 'replaced', 4000, 'erste ersetzt');
      await until(() => c2.state === 'online');
      await sleep(500);
      expect(c2.state).toBe('online');
      expect(c1.state).toBe('replaced'); // klopft nicht erneut
      expect(s1.filter((s) => s === 'connecting')).toHaveLength(1);
      expect(hub.list()).toHaveLength(1);
      expect((await hub.request('freund-1', { method: 'GET', url: '/core/v1/info' })).status).toBe(200);
    } finally {
      c1.stop(); c2.stop();
      await m.close();
      hub.close();
    }
  });
});

describe('Ausfall, Wiederverbindung, Grenzen', () => {
  it('stilles Wegbrechen (Netz weg, keine FIN) wird auf beiden Seiten in unter 10 s erkannt und der Tunnel stellt sich selbst wieder her', async () => {
    hubEvents = [];
    const hub = makeHub();
    const m = await masterOn(hub);
    // Zwischenstueck, das sich "einfrieren" laesst: schluckt dann alles auf bestehenden Verbindungen, neue laufen normal
    const frozen = new Set<net.Socket>();
    const pairs: net.Socket[] = [];
    let freeze = false;
    const proxy = net.createServer((c) => {
      const up = net.connect(m.port, '127.0.0.1');
      pairs.push(c, up);
      const mine = [c, up];
      const pipe = (from: net.Socket, to: net.Socket) => from.on('data', (d) => { if (!(freeze && frozen.has(from))) to.write(d); });
      pipe(c, up); pipe(up, c);
      c.on('error', () => {}); up.on('error', () => {});
      c.on('close', () => up.destroy()); up.on('close', () => c.destroy());
      (c as net.Socket & { mine?: net.Socket[] }).mine = mine;
    });
    await new Promise<void>((r) => proxy.listen(0, '127.0.0.1', () => r()));
    const pport = (proxy.address() as net.AddressInfo).port;
    const client = makeClient(pport);
    client.start();
    try {
      await until(() => hub.isOnline('freund-1'), 5000, 'online');
      const first = hub.list()[0]!.connectedAt;
      hubEvents = [];
      const t0 = Date.now();
      for (const s of pairs) frozen.add(s); // ab jetzt kommt nichts mehr durch
      freeze = true;
      await until(() => hubEvents.includes('disconnected:freund-1'), 9000, 'Master erkennt den Abbruch');
      const masterNoticed = Date.now() - t0;
      await until(() => client.state === 'online' && hub.isOnline('freund-1') && hub.list()[0]!.connectedAt !== first, 9000, 'wieder verbunden');
      const recovered = Date.now() - t0;
      expect(masterNoticed).toBeLessThan(10_000);
      expect(recovered).toBeLessThan(10_000);
      expect((await hub.request('freund-1', { method: 'GET', url: '/core/v1/info' })).status).toBe(200);
    } finally {
      client.stop();
      for (const s of pairs) s.destroy();
      proxy.close();
      await m.close();
      hub.close();
    }
  }, 30_000);

  it('Master wirft einen Knoten raus, der nach HELLO keine Lebenszeichen mehr gibt', async () => {
    hubEvents = [];
    const hub = makeHub();
    const m = await masterOn(hub);
    const ws = new WebSocket(`ws://127.0.0.1:${m.port}/core/v1/tunnel`, { headers: { authorization: `Bearer ${TUNNEL_TOKEN}` } });
    ws.on('open', () => ws.send(encodeFrame(FrameType.HELLO, 0, JSON.stringify({ v: 1, nodeId: 'stumm' }))));
    ws.on('error', () => {});
    try {
      await until(() => hub.isOnline('stumm'));
      const t0 = Date.now(); // ab hier antwortet er auf kein PING
      await until(() => !hub.isOnline('stumm'), 5000, 'stummer Knoten wird entfernt');
      expect(Date.now() - t0).toBeLessThan(2000); // deadAfterMs = 600 plus ein Prueftakt
      expect(hubEvents).toEqual(['connected:stumm', 'disconnected:stumm']);
    } finally {
      ws.terminate();
      await m.close();
      hub.close();
    }
  });

  it('Master startet neu: der Knoten verbindet sich von selbst wieder', async () => {
    const hub = makeHub();
    const m1 = await masterOn(hub);
    const port = m1.port;
    const states: string[] = [];
    const client = makeClient(port, {}, states);
    client.start();
    let m2: Awaited<ReturnType<typeof masterOn>> | null = null;
    try {
      await until(() => hub.isOnline('freund-1'));
      await m1.close();
      await until(() => client.state === 'offline' || client.state === 'connecting', 3000, 'Knoten merkt den Abbruch');
      await until(() => !hub.isOnline('freund-1'), 3000, 'Master merkt den Abbruch');
      await sleep(300); // mehrere fehlgeschlagene Versuche
      m2 = await masterOn(hub, port);
      await until(() => client.state === 'online' && hub.isOnline('freund-1'), 8000, 'wieder online');
      expect(states.filter((s) => s === 'online').length).toBeGreaterThanOrEqual(2);
    } finally {
      client.stop();
      await m2?.close();
      hub.close();
    }
  }, 30_000);

  it('offene Anfragen scheitern sofort, wenn der Tunnel reisst; ohne Verbindung gibt es "offline"', async () => {
    const hub = makeHub();
    const m = await masterOn(hub);
    const client = makeClient(m.port, { inject: () => new Promise(() => {}) });
    client.start();
    try {
      await until(() => hub.isOnline('freund-1'));
      const pending = hub.request('freund-1', { method: 'GET', url: '/core/v1/info' });
      const outcome = pending.then(() => 'ok', (e: unknown) => (e instanceof TunnelError ? e.code : 'andere'));
      await sleep(100);
      for (const c of m.wss.clients) c.terminate();
      expect(await outcome).toBe('closed');
      client.stop();
      await expect(hub.request('freund-1', { method: 'GET', url: '/core/v1/info' })).rejects.toMatchObject({ code: 'offline' });
    } finally {
      client.stop();
      await m.close();
      hub.close();
    }
  });

  it('Anfrage ohne Antwort laeuft in die Zeitgrenze, zu viele offene Anfragen werden abgelehnt, zu grosse auch', async () => {
    const hub = makeHub({ requestTimeoutMs: 400, maxPending: 3 });
    const m = await masterOn(hub);
    const client = makeClient(m.port, { inject: () => new Promise(() => {}) });
    client.start();
    try {
      await until(() => hub.isOnline('freund-1'));
      const open = [1, 2, 3].map(() => hub.request('freund-1', { method: 'GET', url: '/core/v1/info' }).then(() => 'ok', (e: unknown) => (e as { code: string }).code));
      await expect(hub.request('freund-1', { method: 'GET', url: '/core/v1/info' })).rejects.toMatchObject({ code: 'busy' });
      expect(await Promise.all(open)).toEqual(['timeout', 'timeout', 'timeout']);
      await expect(hub.request('freund-1', { method: 'POST', url: '/core/v1/servers/from-egg', body: 'x'.repeat(MAX_PAYLOAD_BYTES) })).rejects.toMatchObject({ code: 'too_large' });
    } finally {
      client.stop();
      await m.close();
      hub.close();
    }
  });

  it('ein langsamer Knoten haelt andere Knoten am selben Master nicht auf', async () => {
    const hub = makeHub();
    const m = await masterOn(hub);
    const slow = makeClient(m.port, { nodeId: 'langsam', inject: () => new Promise(() => {}) });
    const fast = makeClient(m.port, { nodeId: 'schnell' });
    slow.start(); fast.start();
    try {
      await until(() => hub.isOnline('langsam') && hub.isOnline('schnell'));
      void hub.request('langsam', { method: 'GET', url: '/core/v1/info' }).catch(() => {});
      const t0 = Date.now();
      expect((await hub.request('schnell', { method: 'GET', url: '/core/v1/info' })).status).toBe(200);
      expect(Date.now() - t0).toBeLessThan(1000);
    } finally {
      slow.stop(); fast.stop();
      await m.close();
      hub.close();
    }
  });
});
