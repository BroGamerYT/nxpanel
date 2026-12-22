import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Rechner im Knoten-Modus (ohne Oberflaeche): beitreten, Neustart, Widerruf, verlassen, neu beitreten - alles ueber /core/v1.
// Die Rolle gilt je Prozess, deshalb ist der Master hier Hub und Zugang hinter einem kleinen HTTP-Server.
process.env.NEXUSCORE_TOKEN = 'node-token-0123456789abcdefghij';
process.env.NEXUSCORE_MODE = 'test';
process.env.NEXUSCORE_ROLE = 'node';

const { default: Fastify } = await import('fastify');
const { default: websocket } = await import('@fastify/websocket');
const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');
const { createMasterTunnel } = await import('../src/tunnel/access.js');
const { registerTunnelRoutes } = await import('../src/http/routes/tunnel.js');
const { isTunnelAllowed } = await import('../src/tunnel/allowlist.js');

const AUTH = { authorization: `Bearer ${process.env.NEXUSCORE_TOKEN}` };
const URL_PATH = '/core/v1/cluster/membership';
async function until(cond: () => boolean, ms = 6000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('Zeitueberschreitung');
    await new Promise((r) => setTimeout(r, 20));
  }
}

let dir: string;
let master: ReturnType<typeof Fastify>;
let access: ReturnType<typeof createMasterTunnel>['access'];
let hub: ReturnType<typeof createMasterTunnel>['hub'];
let masterRegistry: InstanceType<typeof ServerRegistry>;
let address: string;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-cluster-node-'));
  masterRegistry = await ServerRegistry.open(path.join(dir, 'm'));
  ({ access, hub } = createMasterTunnel(masterRegistry, { pingIntervalMs: 100, deadAfterMs: 600 }));
  master = Fastify();
  await master.register(websocket);
  registerTunnelRoutes(master, hub);
  master.post<{ Body: { code: string } }>('/core/v1/join', async (req, reply) => {
    const r = access.redeem(req.body.code, 'test');
    return r.ok ? r : reply.status(400).send({ code: 'invalid_code' });
  });
  address = await master.listen({ port: 0, host: '127.0.0.1' });
});
afterAll(async () => {
  hub.close();
  await master.close();
  masterRegistry.close();
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

async function startNode() {
  const driver = new MockDriver();
  await driver.initialize();
  const registry = await ServerRegistry.open(path.join(dir, 'n'));
  const server = await createCoreServer(driver, new EventBus(), registry, { installs: null, scheduler: false });
  await server.ready();
  return { server, stop: async () => { await server.close(); registry.close(); } };
}
type Node = Awaited<ReturnType<typeof startNode>>;
const join = (n: Node) => n.server.inject({ method: 'POST', url: URL_PATH, headers: AUTH, payload: { address, code: access.createInvite('knoten').code, acceptTrust: true } });

describe('Knoten-Modus', () => {
  it('beitreten, nach Neustart wieder online, nach Widerruf verlassen und neu beitreten', async () => {
    let node = await startNode();
    try {
      expect((await node.server.inject({ method: 'GET', url: URL_PATH })).statusCode).toBe(401);
      const first = await join(node);
      expect(first.statusCode, first.body).toBe(200);
      const id = first.json().membership.nodeId as string;
      await until(() => hub.isOnline(id));

      await node.stop();
      await until(() => !hub.isOnline(id));
      node = await startNode();
      node.server.cluster.start(); // wie index.ts beim Start - ohne neuen Code
      await until(() => hub.isOnline(id) && node.server.cluster.status().state === 'online');

      access.revoke(id);
      hub.disconnect(id);
      await until(() => node.server.cluster.status().state === 'revoked');
      expect((await node.server.inject({ method: 'DELETE', url: URL_PATH, headers: AUTH })).statusCode).toBe(200);

      const second = await join(node);
      expect(second.statusCode, second.body).toBe(200);
      await until(() => hub.isOnline(second.json().membership.nodeId as string));
    } finally {
      await node.stop();
    }
  });

  it('Die Mitgliedschaft ist ueber den Tunnel nicht erreichbar', () => {
    for (const method of ['GET', 'POST', 'DELETE']) expect(isTunnelAllowed(method, URL_PATH), method).toBe(false);
  });
});
