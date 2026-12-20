import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Ein Core im Knoten-Modus: die Panel-APIs sind gesperrt, gesteuert wird allein ueber /core/v1.
// Die Rolle gilt je Prozess; deshalb ist der "Master" hier die Klasse RemoteHosts, nicht ein zweiter Core.
process.env.NEXUSCORE_TOKEN = 'node-token-0123456789abcdefghij';
process.env.NEXUSCORE_MODE = 'test';
process.env.NEXUSCORE_ROLE = 'node';

const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');
const { RemoteHosts } = await import('../src/hosts/remote.js');
const { SecretStore } = await import('../src/store/secrets.js');

const TOKEN = process.env.NEXUSCORE_TOKEN as string;
const AUTH = { authorization: `Bearer ${TOKEN}` };
const JSON_AUTH = { ...AUTH, 'content-type': 'application/json' };

let nodeDir: string;
let masterDir: string;
let nodeRegistry: InstanceType<typeof ServerRegistry>;
let masterRegistry: InstanceType<typeof ServerRegistry>;
let node: Awaited<ReturnType<typeof createCoreServer>>;
let address: string;
let hosts: InstanceType<typeof RemoteHosts>;

beforeAll(async () => {
  nodeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-noderole-node-'));
  masterDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-noderole-master-'));
  nodeRegistry = await ServerRegistry.open(nodeDir);
  const driver = new MockDriver();
  await driver.initialize();
  node = await createCoreServer(driver, new EventBus(), nodeRegistry, { installs: null, scheduler: false });
  await node.listen({ port: 0, host: '127.0.0.1' });
  address = `http://127.0.0.1:${(node.server.address() as { port: number }).port}`;
  masterRegistry = await ServerRegistry.open(masterDir);
  hosts = new RemoteHosts(masterRegistry, new SecretStore(masterRegistry));
});

afterAll(async () => {
  await node.close();
  nodeRegistry.close();
  masterRegistry.close();
  await fs.rm(nodeDir, { recursive: true, force: true });
  await fs.rm(masterDir, { recursive: true, force: true });
});

describe('Knoten-Modus: Panel-APIs sind gesperrt', () => {
  it.each([
    ['GET', '/api/v1/servers'],
    ['POST', '/api/v1/servers'],
    ['GET', '/api/v1/servers/'],
    ['GET', '/api/v1/admin/hosts'],
    ['GET', '/api/panel/servers'],
    ['POST', '/api/panel/servers'],
  ])('%s %s antwortet mit 403 und dem Code node_mode', async (method, url) => {
    const res = await node.inject({
      method: method as 'GET' | 'POST',
      url,
      headers: JSON_AUTH,
      ...(method === 'POST' ? { payload: {} } : {}),
    });
    expect(res.statusCode, res.body).toBe(403);
    expect(res.json().code).toBe('node_mode');
  });

  it('auch mit gueltigem Token nicht, und ohne Token erst recht nicht', async () => {
    expect((await node.inject({ method: 'GET', url: '/api/v1/servers' })).statusCode).toBe(403);
    expect((await node.inject({ method: 'GET', url: '/api/v1/servers', headers: AUTH })).statusCode).toBe(403);
  });
});

describe('Knoten-Modus: /core/v1 bleibt der Steuerweg', () => {
  it('info ist oeffentlich, die Serverliste nur mit richtigem Token', async () => {
    expect((await node.inject({ method: 'GET', url: '/core/v1/info' })).statusCode).toBe(200);
    expect((await node.inject({ method: 'GET', url: '/core/v1/servers' })).statusCode).toBe(401);
    expect((await node.inject({ method: 'GET', url: '/core/v1/servers', headers: { authorization: 'Bearer falsch' } })).statusCode).toBe(401);
    expect((await node.inject({ method: 'GET', url: '/core/v1/servers', headers: AUTH })).statusCode).toBe(200);
  });
});

describe('Master und Knoten im Knoten-Modus', () => {
  it('der Master legt einen Server an und sieht ihn mit Namen und Spiel', async () => {
    const host = await hosts.create({ name: 'Knoten', address, token: TOKEN });
    const created = await hosts.createServer(host.id, { name: 'Mein Server', eggId: 'minecraft-paper' });
    expect(created.server?.id).toBe('mein-server');

    const list = await hosts.servers(host.id);
    expect(list).toEqual([expect.objectContaining({ id: 'mein-server', name: 'Mein Server', game: 'Minecraft Java' })]);
    expect(nodeRegistry.get('mein-server')?.name).toBe('Mein Server');
  });

  it('die Rollensperre wird nicht als falsches Token gemeldet', async () => {
    const gate = JSON.stringify({ error: 'Verboten', message: 'Im Knoten-Modus sind Panel-APIs deaktiviert.', code: 'node_mode' });
    const fake = async (): Promise<Response> => new Response(gate, { status: 403, headers: { 'content-type': 'application/json' } });
    const h = new RemoteHosts(masterRegistry, new SecretStore(masterRegistry), { fetch: fake });
    await expect(h.create({ name: 'Gesperrt', address: 'http://127.0.0.1:9', token: 'irgendein-token-0123456789' })).rejects.toMatchObject({ code: 'node_mode' });
  });
});

describe('Aelterer Core ohne die Route /core/v1/servers/from-egg', () => {
  type Reply = { status: number; body: unknown };
  const makeHosts = (calls: string[], fromEgg: Reply): InstanceType<typeof RemoteHosts> => {
    const send = ({ status, body }: Reply): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    const fake = async (url: string, init?: RequestInit): Promise<Response> => {
      const route = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
      calls.push(route);
      if (route === 'GET /core/v1/servers') return send({ status: 200, body: { servers: [] } });
      if (route === 'GET /core/v1/info') return send({ status: 200, body: {} });
      if (route === 'POST /core/v1/servers/from-egg') return send(fromEgg);
      if (route === 'POST /api/v1/servers') return send({ status: 201, body: { server: { id: 'alt' }, taskId: 't-1' } });
      return send({ status: 500, body: {} });
    };
    return new RemoteHosts(masterRegistry, new SecretStore(masterRegistry), { fetch: fake });
  };

  it('fehlende Route (Antwort "Nicht gefunden"): Anlegen faellt auf /api/v1/servers zurueck', async () => {
    const calls: string[] = [];
    const h = makeHosts(calls, { status: 404, body: { error: 'Nicht gefunden', code: 'not_found' } });
    const host = await h.create({ name: 'Alt', address: 'http://127.0.0.1:9', token: 'alt-token-0123456789abcdef' });
    const created = await h.createServer(host.id, { name: 'Alt Server', eggId: 'minecraft-paper' });
    expect(created.server?.id).toBe('alt');
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual(['POST /core/v1/servers/from-egg', 'POST /api/v1/servers']);
  });

  it('ein anderer 404 (Spiel unbekannt) wird nicht wiederholt, sondern gemeldet', async () => {
    const calls: string[] = [];
    const h = makeHosts(calls, { status: 404, body: { error: 'Dieses Spiel gibt es nicht.', code: 'not_found' } });
    const host = await h.create({ name: 'Neu', address: 'http://127.0.0.1:10', token: 'neu-token-0123456789abcdef' });
    await expect(h.createServer(host.id, { name: 'X', eggId: 'gibt-es-nicht' })).rejects.toMatchObject({ statusCode: 404 });
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual(['POST /core/v1/servers/from-egg']);
  });
});
