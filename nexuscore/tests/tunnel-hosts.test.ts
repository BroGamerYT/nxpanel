import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Master mit Tunnel-Knoten als Host: Eintragen, Server auflisten/anlegen/starten, Status, Entfernen.
process.env.NEXUSCORE_TOKEN = 'master-token-0123456789abcdefghi';
process.env.NEXUSCORE_MODE = 'test';
process.env.NEXUSCORE_ROLE = 'standalone';

const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');
const { TunnelHub } = await import('../src/tunnel/hub.js');
const { TunnelClient } = await import('../src/tunnel/client.js');

const json = { 'content-type': 'application/json' };
const AUTH = { authorization: `Bearer ${process.env.NEXUSCORE_TOKEN}` };
const ADMIN = { authorization: `Bearer ${process.env.NEXUSCORE_TOKEN}`, ...json };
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
const seen: string[] = [];
const created: unknown[] = [];

/** Ein "Knoten", der nur auf die Routen der Allowlist antwortet - so wie ein Core im Knoten-Modus. */
const nodeInject = async (r: { method: string; url: string; headers: Record<string, string>; body: string | null }) => {
  seen.push(`${r.method} ${r.url} auth=${r.headers.authorization ?? '-'}`);
  const ok = (body: unknown, status = 200) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (r.method === 'GET' && r.url === '/core/v1/info') return ok({ host: { name: 'KNOTEN-PC', runtime: 'docker' }, metrics: { cpuUsagePercent: 5, totalMemoryMb: 8000, usedMemoryMb: 2000, diskTotalGb: 100, diskFreeGb: 40 } });
  if (r.method === 'GET' && r.url === '/core/v1/servers') return ok({ servers: [{ id: 'mc-1', name: 'Mein Minecraft', eggName: 'Minecraft Java', status: 'offline' }] });
  if (r.method === 'POST' && r.url === '/core/v1/servers/from-egg') { created.push(JSON.parse(r.body ?? '{}')); return ok({ server: { id: 'neu-1' }, taskId: 't1' }, 201); }
  if (r.method === 'POST' && r.url === '/core/v1/servers/mc-1/start') return ok({ ok: true });
  return ok({ error: 'Nicht gefunden' }, 404);
};
const makeClient = (id: string) => new TunnelClient({ url: `ws://127.0.0.1:${port}/core/v1/tunnel`, token: TUNNEL_TOKEN, nodeId: id, coreVersion: '1.0.0', inject: nodeInject, deadAfterMs: 600, backoffBaseMs: 50, backoffMaxMs: 200 });

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-tunnel-hosts-'));
  const driver = new MockDriver();
  await driver.initialize();
  hub = new TunnelHub({ authenticate: (t, c) => (t === TUNNEL_TOKEN ? c : null), pingIntervalMs: 100, deadAfterMs: 600, requestTimeoutMs: 1500 });
  master = await createCoreServer(driver, new EventBus(), await ServerRegistry.open(dir), { installs: null, scheduler: false, tunnel: hub });
  await master.listen({ port: 0, host: '127.0.0.1' });
  port = (master.server.address() as { port: number }).port;
});
afterAll(async () => {
  await master.close();
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

describe('Tunnel-Knoten als Host', () => {
  it('trägt einen verbundenen Knoten ein und arbeitet ueber den Tunnel; Anmeldung setzt der Knoten selbst', async () => {
    const c = makeClient('freund-1');
    c.start();
    try {
      // nicht verbunden -> nicht eintragbar; ungueltige ID; Tunnel nicht noetig fuer die Pruefung
      expect((await master.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: ADMIN, payload: { name: 'X', nodeId: 'gibt-es-nicht' } })).statusCode).toBe(409);
      expect((await master.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: ADMIN, payload: { name: 'X', nodeId: '../x' } })).statusCode).toBe(400);
      await until(() => hub.isOnline('freund-1'));

      const nodes = await master.inject({ method: 'GET', url: '/api/v1/admin/hosts/tunnel-nodes', headers: ADMIN });
      expect(nodes.json().nodes).toMatchObject([{ nodeId: 'freund-1', coreVersion: '1.0.0', linked: false }]);

      const add = await master.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: ADMIN, payload: { name: 'Freund 1', nodeId: 'freund-1' } });
      expect(add.statusCode).toBe(200);
      const host = add.json().host;
      expect(host).toMatchObject({ name: 'Freund 1', type: 'tunnel', address: 'tunnel://freund-1', status: 'online', ramTotalMb: 8000, runtime: 'docker' });
      expect((await master.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: ADMIN, payload: { name: 'Anderer', nodeId: 'freund-1' } })).statusCode).toBe(409);
      expect((await master.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: ADMIN, payload: { name: 'freund 1', nodeId: 'freund-1' } })).statusCode).toBe(409);
      expect((await master.inject({ method: 'GET', url: '/api/v1/admin/hosts/tunnel-nodes', headers: ADMIN })).json().nodes[0].linked).toBe(true);

      const list = await master.inject({ method: 'GET', url: `/api/v1/admin/hosts/${host.id}/servers`, headers: ADMIN });
      expect(list.json().servers).toEqual([{ id: 'mc-1', name: 'Mein Minecraft', game: 'Minecraft Java', status: 'offline' }]);

      const make = await master.inject({ method: 'POST', url: `/api/v1/admin/hosts/${host.id}/servers`, headers: ADMIN, payload: { name: 'Neu', eggId: 'minecraft-paper', ramMb: 2048 } });
      expect(make.statusCode).toBe(201);
      expect(created).toEqual([{ name: 'Neu', eggId: 'minecraft-paper', ramMb: 2048 }]);

      expect((await master.inject({ method: 'POST', url: `/api/v1/admin/hosts/${host.id}/servers/mc-1/power`, headers: ADMIN, payload: { action: 'start' } })).statusCode).toBe(200);
      expect(seen).toContain('POST /core/v1/servers/mc-1/start auth=-');

      // Nirgends geht eine Anmeldung des Masters durch den Tunnel
      expect(seen.every((s) => s.endsWith('auth=-'))).toBe(true);

      // Adresse und Token gibt es nicht; umbenennen geht
      expect((await master.inject({ method: 'PATCH', url: `/api/v1/admin/hosts/${host.id}`, headers: ADMIN, payload: { address: 'http://10.0.0.1:8443' } })).statusCode).toBe(400);
      expect((await master.inject({ method: 'PATCH', url: `/api/v1/admin/hosts/${host.id}`, headers: ADMIN, payload: { token: 'x'.repeat(30) } })).statusCode).toBe(400);
      expect((await master.inject({ method: 'PATCH', url: `/api/v1/admin/hosts/${host.id}`, headers: ADMIN, payload: { name: 'Freund Eins' } })).json().host.name).toBe('Freund Eins');

      // Status: verbunden = online, getrennt = unreachable (der Eintrag bleibt)
      expect((await master.inject({ method: 'POST', url: `/api/v1/admin/hosts/${host.id}/check`, headers: AUTH })).json().host.status).toBe('online');
      c.stop();
      await until(() => !hub.isOnline('freund-1'));
      const down = await master.inject({ method: 'POST', url: `/api/v1/admin/hosts/${host.id}/check`, headers: AUTH });
      expect(down.json().host.status).toBe('unreachable');
      const gone = await master.inject({ method: 'GET', url: `/api/v1/admin/hosts/${host.id}/servers`, headers: ADMIN });
      expect(gone.statusCode).toBe(502);
      expect(gone.json().message).toMatch(/nicht verbunden/);

      // wieder verbunden: derselbe Eintrag arbeitet weiter
      const c2 = makeClient('freund-1');
      c2.start();
      try {
        await until(() => hub.isOnline('freund-1'));
        expect((await master.inject({ method: 'POST', url: `/api/v1/admin/hosts/${host.id}/check`, headers: AUTH })).json().host.status).toBe('online');
      } finally {
        c2.stop();
      }

      expect((await master.inject({ method: 'DELETE', url: `/api/v1/admin/hosts/${host.id}`, headers: AUTH })).statusCode).toBe(200);
      expect((await master.inject({ method: 'GET', url: '/api/v1/admin/hosts', headers: ADMIN })).json().hosts.filter((h: { type: string }) => h.type === 'tunnel')).toEqual([]);
    } finally {
      c.stop();
    }
  });

  it('Ohne eingeschalteten Tunnel gibt es keine Tunnel-Hosts', async () => {
    const driver = new MockDriver();
    await driver.initialize();
    const plain = await createCoreServer(driver, new EventBus(), await ServerRegistry.open(path.join(dir, 'plain')), { installs: null, scheduler: false });
    try {
      const r = await plain.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: ADMIN, payload: { name: 'X', nodeId: 'a' } });
      expect(r.statusCode).toBe(400);
      expect(r.json().code).toBe('tunnel_off');
      expect((await plain.inject({ method: 'GET', url: '/api/v1/admin/hosts/tunnel-nodes', headers: ADMIN })).json().nodes).toEqual([]);
    } finally {
      await plain.close();
    }
  });

  it('nur Administratoren duerfen Tunnel-Hosts verwalten', async () => {
    expect((await master.inject({ method: 'GET', url: '/api/v1/admin/hosts/tunnel-nodes' })).statusCode).toBe(401);
    expect((await master.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: json, payload: { name: 'X', nodeId: 'a' } })).statusCode).toBe(401);
  });
});
