import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';

// T2 Ende zu Ende: Browser-WebSocket am Master -> Tunnel -> Konsole des Knotens, Befehle zurueck per REQ.
process.env.NEXUSCORE_TOKEN = 'master-token-0123456789abcdefghi';
process.env.NEXUSCORE_MODE = 'test';
process.env.NEXUSCORE_ROLE = 'standalone';

const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');
const { TunnelHub } = await import('../src/tunnel/hub.js');
const { TunnelClient } = await import('../src/tunnel/client.js');
const { consoleOpeners } = await import('../src/tunnel/streams.js');

const AUTH = { authorization: `Bearer ${process.env.NEXUSCORE_TOKEN}` };
const ADMIN = { ...AUTH, 'content-type': 'application/json' };
const TUNNEL_TOKEN = 'tunnel-token-0123456789abcdefgh';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 6000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('Zeitueberschreitung');
    await sleep(20);
  }
}

let dir: string;
let master: Awaited<ReturnType<typeof createCoreServer>>;
let hub: InstanceType<typeof TunnelHub>;
let port: number;
let client: InstanceType<typeof TunnelClient>;
let hostId: string;
const nodeBus = new EventBus();
const commands: string[] = [];

const nodeInject = async (r: { method: string; url: string; headers: Record<string, string>; body: string | null }) => {
  const ok = (body: unknown, status = 200) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (r.method === 'GET' && r.url === '/core/v1/info') return ok({ host: { name: 'K' }, metrics: {} });
  if (r.method === 'GET' && r.url === '/core/v1/servers') return ok({ servers: [{ id: 'mc-1', name: 'MC', status: 'running' }] });
  if (r.method === 'POST' && r.url === '/core/v1/servers/mc-1/command') { commands.push(JSON.parse(r.body ?? '{}').command); return ok({ status: 'sent' }); }
  return ok({ error: 'x' }, 404);
};

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-tunnel-console-'));
  const driver = new MockDriver();
  await driver.initialize();
  hub = new TunnelHub({ authenticate: (t, c) => (t === TUNNEL_TOKEN ? c : null), pingIntervalMs: 100, deadAfterMs: 600 });
  master = await createCoreServer(driver, new EventBus(), await ServerRegistry.open(dir), { installs: null, scheduler: false, tunnel: hub });
  await master.listen({ port: 0, host: '127.0.0.1' });
  port = (master.server.address() as { port: number }).port;
  client = new TunnelClient({ url: `ws://127.0.0.1:${port}/core/v1/tunnel`, token: TUNNEL_TOKEN, nodeId: 'k1', coreVersion: '1.0.0', inject: nodeInject, streams: consoleOpeners(nodeBus, async (id) => id === 'mc-1'), deadAfterMs: 600, backoffBaseMs: 50, backoffMaxMs: 200 });
  client.start();
  await until(() => hub.isOnline('k1'));
  const add = await master.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: ADMIN, payload: { name: 'K', nodeId: 'k1' } });
  hostId = add.json().host.id;
});
afterAll(async () => {
  client.stop();
  await master.close();
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

const open = (id: string, serverId: string, auth = true, headers = AUTH) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/v1/admin/hosts/${id}/servers/${serverId}/console`, auth ? { headers } : {});
  const msgs: Array<Record<string, unknown>> = [];
  ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
  const closed = new Promise<number>((r) => { ws.on('close', (c) => r(c)); ws.on('unexpected-response', (_q, res) => r(res.statusCode ?? 0)); ws.on('error', () => {}); });
  return { ws, msgs, closed, opened: new Promise<void>((r) => ws.once('open', () => r())) };
};

describe('Live-Konsole ueber den Tunnel', () => {
  it('zeigt Verlauf und neue Zeilen des Knotens, Befehle gehen zurueck, Schliessen raeumt auf', async () => {
    nodeBus.emit({ type: 'console', serverId: 'mc-1', line: 'Server startet', stream: 'stdout', ts: new Date().toISOString() });
    const c = open(hostId, 'mc-1');
    await c.opened;
    await until(() => c.msgs.some((m) => m.type === 'log'));
    expect(c.msgs[0]).toMatchObject({ type: 'log', lines: ['Server startet'], history: true });

    nodeBus.emit({ type: 'console', serverId: 'mc-1', line: 'Done (3.2s)!', stream: 'stdout', ts: new Date().toISOString() });
    await until(() => c.msgs.some((m) => Array.isArray(m.lines) && (m.lines as string[]).includes('Done (3.2s)!')));

    c.ws.send(JSON.stringify({ type: 'command', data: 'say hallo' }));
    await until(() => commands.length === 1);
    expect(commands).toEqual(['say hallo']);
    c.ws.send(JSON.stringify({ type: 'command', data: '   ' }));
    c.ws.send('kein json');
    c.ws.close();
    await c.closed;
    await sleep(150);
    expect(hub.isOnline('k1')).toBe(true);
    expect(commands).toEqual(['say hallo']);
  });

  it('unbekannter Server beendet nur die Konsole; ohne Anmeldung kein Zugang; lokaler/unbekannter Host abgewiesen', async () => {
    const c = open(hostId, 'gibts-nicht');
    await c.opened;
    await until(() => c.msgs.some((m) => m.type === 'closed'));
    expect(c.msgs.find((m) => m.type === 'closed')).toMatchObject({ reason: 'not_found' });

    const anon = open(hostId, 'mc-1', false);
    expect(await anon.closed).toBe(401);

    const bad = open('gibt-es-nicht', 'mc-1');
    await bad.opened;
    expect(await bad.closed).toBe(1008);
  });

  it('Abmeldung beendet eine offene Konsole: kein Befehl und keine Ausgabe mehr', async () => {
    const { createSessionToken, revokeSessionToken } = await import('../src/protocol/security.js');
    const me = (await master.inject({ url: '/api/v1/admin/users', headers: AUTH })).json().users[0] as { id: string };
    const session = async () => {
      const token = createSessionToken({ userId: me.id });
      const c = open(hostId, 'mc-1', true, { authorization: `Bearer ${token}` });
      await c.opened;
      await until(() => c.msgs.some((m) => m.type === 'log'));
      return { c, token };
    };
    const [typing, reading, idle] = [await session(), await session(), await session()];
    const before = commands.length;
    revokeSessionToken(typing.token);
    typing.c.ws.send(JSON.stringify({ type: 'command', data: 'stop' }));
    expect(await typing.c.closed).toBe(1008);
    expect(commands.length).toBe(before);

    revokeSessionToken(reading.token);
    nodeBus.emit({ type: 'console', serverId: 'mc-1', line: 'geheim', stream: 'stdout', ts: new Date().toISOString() });
    expect(await reading.c.closed).toBe(1008);
    expect(JSON.stringify(reading.c.msgs)).not.toContain('geheim');

    revokeSessionToken(idle.token);
    expect(await Promise.race([idle.c.closed, sleep(7000).then(() => -1)])).toBe(1008);
  }, 15_000);

  it('Tunnel reisst: die Konsole wird mit Grund beendet', async () => {
    const c = open(hostId, 'mc-1');
    await c.opened;
    await until(() => c.msgs.length > 0);
    client.stop();
    await until(() => c.msgs.some((m) => m.type === 'closed'));
    expect(c.msgs.find((m) => m.type === 'closed')).toMatchObject({ reason: 'tunnel_closed' });
  });
});
