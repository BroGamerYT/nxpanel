import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

// T3: Einladung, Zugangstoken je Knoten, Widerruf, Fehlversuche je Herkunft - mit zwei echten Cores.
process.env.NEXUSCORE_TOKEN = 'master-token-0123456789abcdefghi';
process.env.NEXUSCORE_MODE = 'test';
process.env.NEXUSCORE_ROLE = 'standalone';

const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');
const { createMasterTunnel, NodeAccess, INVITE_TTL_MS } = await import('../src/tunnel/access.js');
const { TunnelClient } = await import('../src/tunnel/client.js');
const { normalizeMasterUrl } = await import('../src/tunnel/membership.js');
const { SecretStore } = await import('../src/store/secrets.js');
const { originKey } = await import('../src/http/routes/cluster.js');
const { classify } = await import('../src/http/authz.js');
const { logger } = await import('../src/logger.js');

const ADMIN = { authorization: `Bearer ${process.env.NEXUSCORE_TOKEN}` };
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
let node: Awaited<ReturnType<typeof createCoreServer>>;
let access: ReturnType<typeof createMasterTunnel>['access'];
let hub: ReturnType<typeof createMasterTunnel>['hub'];
let masterRegistry: InstanceType<typeof ServerRegistry>;
let nodeRegistry: InstanceType<typeof ServerRegistry>;
let masterUrl: string;
const audits: string[] = [];
const logged: string[] = [];
const secrets: string[] = [];

beforeAll(async () => {
  for (const level of ['info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(logger, level).mockImplementation(((...args: unknown[]) => void logged.push(JSON.stringify(args))) as never);
  }
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-cluster-'));
  const driver = new MockDriver();
  await driver.initialize();
  masterRegistry = await ServerRegistry.open(path.join(dir, 'm'));
  masterRegistry.onAudit((e) => audits.push(JSON.stringify(e)));
  ({ access, hub } = createMasterTunnel(masterRegistry, { pingIntervalMs: 100, deadAfterMs: 600 }));
  master = await createCoreServer(driver, new EventBus(), masterRegistry, { installs: null, scheduler: false, tunnel: hub, nodeAccess: access });
  await master.listen({ port: 0, host: '127.0.0.1' });
  masterUrl = `http://127.0.0.1:${(master.server.address() as { port: number }).port}`;

  const nodeDriver = new MockDriver();
  await nodeDriver.initialize();
  nodeRegistry = await ServerRegistry.open(path.join(dir, 'n'));
  nodeRegistry.onAudit((e) => audits.push(JSON.stringify(e)));
  node = await createCoreServer(nodeDriver, new EventBus(), nodeRegistry, { installs: null, scheduler: false });
  await node.ready();
});
afterAll(async () => {
  await node.close();
  await master.close();
  nodeRegistry.close();
  masterRegistry.close();
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

const invite = async (name = 'Freund') => {
  const r = await master.inject({ method: 'POST', url: '/api/v1/admin/cluster/invites', headers: ADMIN, payload: { name } });
  expect(r.statusCode, r.body).toBe(200);
  secrets.push(r.json().invite.code);
  return r.json().invite as { id: string; code: string };
};
const join = (code: string, address = masterUrl, acceptTrust: unknown = true) =>
  node.inject({ method: 'POST', url: '/api/v1/admin/cluster/membership', headers: ADMIN, payload: { address, code, acceptTrust } });
const nodes = async () => (await master.inject({ method: 'GET', url: '/api/v1/admin/cluster/nodes', headers: ADMIN })).json().nodes as Array<Record<string, unknown>>;
const publicJoin = (code: string, remoteAddress: string) => master.inject({ method: 'POST', url: '/core/v1/join', payload: { code }, remoteAddress });

describe('Beitreten, verwalten, widerrufen', () => {
  it('Ohne ausdrueckliche Bestaetigung oder mit falschem Code tritt niemand bei', async () => {
    const i = await invite();
    expect((await join(i.code, masterUrl, false)).statusCode).toBe(400);
    const wrong = await join('AAAA-BBBB-CCCC');
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().code).toBe('invalid_code');
    expect((await nodes()).length).toBe(0);
    await master.inject({ method: 'DELETE', url: `/api/v1/admin/cluster/invites/${i.id}`, headers: ADMIN });
    expect((await join(i.code)).json().code).toBe('invalid_code'); // widerrufene Einladung
  });

  it('Mit Code beitreten, als Host nutzen, Widerruf trennt sofort und sperrt die Rueckkehr', async () => {
    const i = await invite('Keller');
    const r = await join(i.code.toLowerCase().replace(/-/g, ''));
    expect(r.statusCode, r.body).toBe(200);
    const nodeId = r.json().membership.nodeId as string;
    await until(() => hub.isOnline(nodeId) && node.cluster.status().state === 'online');

    const list = await nodes();
    expect(list).toMatchObject([{ nodeId, name: 'Keller', online: true, linked: false }]);
    expect(String(list[0]!['fingerprint'])).toMatch(/^[0-9a-f]{12}$/);

    // Das Token liegt nur verschluesselt beim Knoten und nur als Hash beim Master
    const clear = new SecretStore(nodeRegistry).get('cluster.node-token')!;
    secrets.push(clear);
    expect(JSON.stringify(masterRegistry.getSetting('cluster.nodes'))).not.toContain(clear);
    expect(JSON.stringify(nodeRegistry.getSetting('secret.cluster.node-token'))).not.toContain(clear);
    expect(JSON.stringify(list)).not.toContain(clear);

    const host = await master.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: ADMIN, payload: { name: 'Keller', nodeId } });
    expect(host.statusCode, host.body).toBeLessThan(300);
    expect((await nodes())[0]).toMatchObject({ linked: true });

    expect((await join(i.code)).json().code).toBe('already_joined');

    const revoke = await master.inject({ method: 'DELETE', url: `/api/v1/admin/cluster/nodes/${nodeId}`, headers: ADMIN });
    expect(revoke.statusCode).toBe(200);
    expect(hub.isOnline(nodeId)).toBe(false);
    await until(() => node.cluster.status().state === 'revoked');
    await sleep(400);
    expect(hub.isOnline(nodeId)).toBe(false);
    expect(access.authenticate(clear)).toBeNull();
    const hosts = (await master.inject({ method: 'GET', url: '/api/v1/admin/hosts', headers: ADMIN })).json().hosts as Array<{ type: string }>;
    expect(hosts.filter((h) => h.type === 'tunnel')).toEqual([]);

    const again = new TunnelClient({ url: `${masterUrl.replace('http', 'ws')}/core/v1/tunnel`, token: clear, nodeId, coreVersion: '1', inject: async () => ({ status: 200, headers: {}, body: '' }) });
    again.start();
    await until(() => again.state === 'revoked');
    again.stop();
    expect((await node.inject({ method: 'DELETE', url: '/api/v1/admin/cluster/membership', headers: ADMIN })).json()).toEqual({ masterInformed: false });
    expect(node.cluster.status().joined).toBe(false);
  });

  it('Der Knoten verlaesst den Cluster: Zugang beim Master ist weg', async () => {
    const r = await join((await invite('Laptop')).code);
    expect(r.statusCode, r.body).toBe(200);
    await until(() => node.cluster.status().state === 'online');
    const left = await node.inject({ method: 'DELETE', url: '/api/v1/admin/cluster/membership', headers: ADMIN });
    expect(left.json()).toEqual({ masterInformed: true });
    expect(await nodes()).toEqual([]);
    expect(hub.list()).toEqual([]);
  });

  it('Die Knoten-ID bestimmt das Token, nicht die Behauptung des Knotens', async () => {
    const a = access.redeem(access.createInvite('a').code, 'x1');
    const b = access.redeem(access.createInvite('b').code, 'x2');
    if (!a.ok || !b.ok) throw new Error('Beitritt');
    secrets.push(a.token, b.token);
    const liar = new TunnelClient({ url: `${masterUrl.replace('http', 'ws')}/core/v1/tunnel`, token: a.token, nodeId: b.nodeId, coreVersion: '1', inject: async () => ({ status: 200, headers: {}, body: '' }) });
    liar.start();
    try {
      await until(() => liar.state === 'online');
      expect(hub.isOnline(a.nodeId)).toBe(true);
      expect(hub.isOnline(b.nodeId)).toBe(false);
    } finally {
      liar.stop();
      access.revoke(a.nodeId);
      access.revoke(b.nodeId);
      hub.disconnect(a.nodeId);
    }
  });

  it('Gleichzeitige Beitritte mit demselben Code: genau einer gewinnt', async () => {
    const i = await invite();
    const results = await Promise.all([1, 2, 3, 4].map((n) => publicJoin(i.code, `198.51.100.${n}`)));
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 400, 400, 400]);
    for (const r of results) if (r.statusCode === 200) access.revoke(r.json().nodeId);
  });

  it('Verwaltung nur fuer Administratoren; ohne Anmeldung nichts', async () => {
    for (const [method, url] of [['GET', '/api/v1/admin/cluster/nodes'], ['POST', '/api/v1/admin/cluster/invites'], ['DELETE', '/api/v1/admin/cluster/nodes/:nodeId'], ['POST', '/api/v1/admin/cluster/membership']] as const) {
      expect(classify(method, url)).toMatchObject({ need: { kind: 'admin' }, explicit: true });
    }
    expect((await master.inject({ method: 'GET', url: '/api/v1/admin/cluster/nodes' })).statusCode).toBe(401);
    expect((await master.inject({ method: 'POST', url: '/api/v1/admin/cluster/invites', payload: {} })).statusCode).toBe(401);
  });
});

describe('Fehlversuche je Herkunft', () => {
  it('Eine fremde Herkunft sperrt nur sich selbst, nie die Einladung eines anderen', async () => {
    const i = await invite();
    const codes: number[] = [];
    for (let n = 0; n < 260; n++) codes.push((await publicJoin('ZZZZ-ZZZZ-ZZZZ', '203.0.113.7')).statusCode);
    expect(codes.slice(0, 5)).toEqual([400, 400, 400, 400, 400]);
    expect(new Set(codes.slice(5))).toEqual(new Set([429]));
    // gesperrt auch mit richtigem Code - die anderen nicht
    expect((await publicJoin(i.code, '203.0.113.7')).statusCode).toBe(429);
    const ok = await publicJoin(i.code, '203.0.113.8');
    expect(ok.statusCode, ok.body).toBe(200);
    access.revoke(ok.json().nodeId);
  });

  it('Hinter einem Proxy zaehlt der letzte Eintrag - vorgetaeuschte Herkuenfte helfen nicht', async () => {
    const codes: number[] = [];
    for (let n = 0; n < 8; n++) {
      codes.push((await master.inject({ method: 'POST', url: '/core/v1/join', payload: { code: 'ZZZZ' }, remoteAddress: '127.0.0.1', headers: { 'x-forwarded-for': `198.51.100.${n}, 192.0.2.50` } })).statusCode);
    }
    expect(codes).toEqual([400, 400, 400, 400, 400, 429, 429, 429]);
  });

  it('Viele IPv6-Adressen aus demselben /64 zaehlen als eine Herkunft', async () => {
    const codes: number[] = [];
    for (let n = 1; n <= 8; n++) codes.push((await publicJoin('ZZZZ', `2001:db8:1:2::${n.toString(16)}`)).statusCode);
    expect(codes).toEqual([400, 400, 400, 400, 400, 429, 429, 429]);
    expect((await publicJoin('ZZZZ', '2001:db8:1:3::1')).statusCode).toBe(400);
    expect(originKey('2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd')).toBe(originKey('2001:db8:1:2::1'));
    expect(originKey('::ffff:192.0.2.1')).toBe('192.0.2.1');
  });

  it('Globale Grenze gegen verteiltes Raten sperrt neue Beitritte, nie bestehende Knoten; Sperre und Code laufen ab', () => {
    let now = 1_000_000;
    const a = new NodeAccess(masterRegistry, () => now);
    const first = a.redeem(a.createInvite('alt').code, 'ok');
    if (!first.ok) throw new Error('Beitritt');
    for (let n = 0; n < 200; n++) a.redeem('falsch', `herkunft-${n}`);
    const i = a.createInvite('neu');
    expect(a.redeem(i.code, 'frisch')).toMatchObject({ ok: false, reason: 'blocked' });
    expect(a.authenticate(first.token)).toBe(first.nodeId);
    now += 10 * 60 * 1000 + 1;
    const second = a.redeem(i.code, 'frisch');
    expect(second.ok).toBe(true);
    const expired = a.createInvite('spaet');
    now += INVITE_TTL_MS;
    expect(a.redeem(expired.code, 'frisch')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(a.listInvites()).toEqual([]);
    a.revoke(first.nodeId);
    if (second.ok) a.revoke(second.nodeId);
  });
});

describe('Knoten-Seite', () => {
  it('Adresse des Masters: nur https (http nur zum eigenen Rechner), ohne Zugangsdaten', () => {
    expect(normalizeMasterUrl('master.example.org')).toBe('https://master.example.org');
    expect(normalizeMasterUrl('https://master.example.org:8443/')).toBe('https://master.example.org:8443');
    expect(normalizeMasterUrl('http://127.0.0.1:8443')).toBe('http://127.0.0.1:8443');
    for (const bad of ['http://master.example.org', 'ftp://x', 'https://a:b@host', 'https://host/?t=1', 'https://']) expect(() => normalizeMasterUrl(bad), bad).toThrow();
  });

  it('Antwortet der Master beim Verbinden mit 502, versucht der Knoten es weiter', async () => {
    let attempts = 0;
    const proxy = http.createServer();
    proxy.on('upgrade', (_req, socket) => {
      attempts++;
      // Nach dem Upgrade gehoert der Anschluss uns: der Knoten bricht ihn ab (ECONNRESET unter Windows)
      socket.on('error', () => {});
      socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    });
    await new Promise<void>((r) => proxy.listen(0, '127.0.0.1', () => r()));
    const c = new TunnelClient({ url: `ws://127.0.0.1:${(proxy.address() as { port: number }).port}/core/v1/tunnel`, token: 'x'.repeat(32), nodeId: 'n', coreVersion: '1', backoffBaseMs: 20, backoffMaxMs: 50, inject: async () => ({ status: 200, headers: {}, body: '' }) });
    c.start();
    try {
      await until(() => attempts >= 3, 3000);
      expect(c.state).not.toBe('revoked');
    } finally {
      c.stop();
      proxy.close();
    }
  });
});

describe('Geheimnisse', () => {
  it('Weder Code noch Token stehen im Log oder im Protokoll', () => {
    expect(secrets.length).toBeGreaterThan(3);
    const text = audits.join('\n') + logged.join('\n');
    expect(audits.length).toBeGreaterThan(3);
    expect(logged.length).toBeGreaterThan(0);
    for (const s of secrets) {
      expect(text.includes(s), 'Geheimnis im Log').toBe(false);
      expect(text.includes(s.replace(/-/g, '')), 'Geheimnis im Log').toBe(false);
    }
  });
});
