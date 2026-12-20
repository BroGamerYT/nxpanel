import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Master-Seite mit dem echten Core (Standalone): Route, eigene Anmeldung des Tunnels, Admin-Liste der Knoten.
process.env.NEXUSCORE_TOKEN = 'master-token-0123456789abcdefghi';
process.env.NEXUSCORE_MODE = 'test';
process.env.NEXUSCORE_ROLE = 'standalone';

const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');
const { TunnelHub } = await import('../src/tunnel/hub.js');
const { TunnelClient } = await import('../src/tunnel/client.js');
const { timingSafeEqualString } = await import('../src/protocol/security.js');

const ADMIN = { authorization: `Bearer ${process.env.NEXUSCORE_TOKEN}` };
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
let plain: Awaited<ReturnType<typeof createCoreServer>>;
let hub: InstanceType<typeof TunnelHub>;
let port: number;
let plainPort: number;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-tunnel-master-'));
  const driver = new MockDriver();
  await driver.initialize();
  hub = new TunnelHub({ authenticate: (t, claimed) => (timingSafeEqualString(t, TUNNEL_TOKEN) ? claimed : null), pingIntervalMs: 100, deadAfterMs: 600 });
  master = await createCoreServer(driver, new EventBus(), await ServerRegistry.open(path.join(dir, 'm')), { installs: null, scheduler: false, tunnel: hub });
  await master.listen({ port: 0, host: '127.0.0.1' });
  port = (master.server.address() as { port: number }).port;
  plain = await createCoreServer(driver, new EventBus(), await ServerRegistry.open(path.join(dir, 'p')), { installs: null, scheduler: false });
  await plain.listen({ port: 0, host: '127.0.0.1' });
  plainPort = (plain.server.address() as { port: number }).port;
});
afterAll(async () => {
  await master.close();
  await plain.close();
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

const client = (p: number, extra: Partial<ConstructorParameters<typeof TunnelClient>[0]> = {}) =>
  new TunnelClient({ url: `ws://127.0.0.1:${p}/core/v1/tunnel`, token: TUNNEL_TOKEN, nodeId: 'freund-2', coreVersion: '1.2.3', deadAfterMs: 600, backoffBaseMs: 50, backoffMaxMs: 200, inject: async () => ({ status: 200, headers: { 'content-type': 'application/json' }, body: '{"status":"ok"}' }), ...extra });

describe('Master-Core mit Tunnel', () => {
  it('Knoten verbindet sich ueber die echte Route; das Administrator-Token ist dafuer weder noetig noch gueltig', async () => {
    const good = client(port);
    good.start();
    try {
      await until(() => good.state === 'online');
      const r = await master.inject({ method: 'GET', url: '/core/v1/tunnel/nodes', headers: ADMIN });
      expect(r.statusCode).toBe(200);
      expect(r.json().nodes).toMatchObject([{ nodeId: 'freund-2', coreVersion: '1.2.3' }]);
      expect(JSON.stringify(r.json())).not.toContain(TUNNEL_TOKEN);
      expect((await hub.request('freund-2', { method: 'GET', url: '/core/v1/info' })).body).toBe('{"status":"ok"}');
    } finally {
      good.stop();
    }
    // Das Administrator-Token des Masters ist KEIN Zugang zum Tunnel
    const admin = client(port, { token: process.env.NEXUSCORE_TOKEN as string, nodeId: 'eindringling' });
    admin.start();
    try {
      await until(() => admin.state === 'revoked');
      expect(hub.isOnline('eindringling')).toBe(false);
    } finally {
      admin.stop();
    }
  });

  it('Knotenliste verlangt Anmeldung; das Tunnel-Token ist dafuer kein Zugang', async () => {
    expect((await master.inject({ method: 'GET', url: '/core/v1/tunnel/nodes' })).statusCode).toBe(401);
    expect((await master.inject({ method: 'GET', url: '/core/v1/tunnel/nodes', headers: { authorization: `Bearer ${TUNNEL_TOKEN}` } })).statusCode).toBe(401);
  });

  it('Ohne Hub gibt es die Route nicht', async () => {
    const c = client(plainPort);
    c.start();
    try {
      await sleep(400);
      expect(c.state).not.toBe('online');
      expect((await plain.inject({ method: 'GET', url: '/core/v1/tunnel/nodes', headers: ADMIN })).statusCode).toBe(404);
    } finally {
      c.stop();
    }
  });

  it('Der Master-Hub schliesst beim Beenden des Servers alle Tunnel', async () => {
    const driver = new MockDriver();
    await driver.initialize();
    const h = new TunnelHub({ authenticate: (t, c) => (t === TUNNEL_TOKEN ? c : null), pingIntervalMs: 100, deadAfterMs: 600 });
    const s = await createCoreServer(driver, new EventBus(), await ServerRegistry.open(path.join(dir, 'x')), { installs: null, scheduler: false, tunnel: h });
    await s.listen({ port: 0, host: '127.0.0.1' });
    const c = client((s.server.address() as { port: number }).port, { nodeId: 'k' });
    c.start();
    try {
      await until(() => h.isOnline('k'));
      await s.close();
      expect(h.isOnline('k')).toBe(false);
      await until(() => c.state !== 'online');
    } finally {
      c.stop();
    }
  });
});
