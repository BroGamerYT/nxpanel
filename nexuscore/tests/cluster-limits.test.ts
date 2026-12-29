import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import dgram from 'node:dgram';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

// T6: der Knoten setzt seine Grenzen selbst durch. Alle Auftraege gehen roh durch den Tunnel - so, wie ein boeswilliger Master sie schicken koennte.
process.env.NEXUSCORE_TOKEN = 'master-token-0123456789abcdefghi';
process.env.NEXUSCORE_MODE = 'test';
process.env.NEXUSCORE_ROLE = 'standalone';

const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');
const { createMasterTunnel } = await import('../src/tunnel/access.js');
const { isTunnelAllowed } = await import('../src/tunnel/allowlist.js');
const { limitsPolicy } = await import('../src/tunnel/limits.js');
const { classify } = await import('../src/http/authz.js');
const { loadEggs } = await import('../src/eggs/loader.js');
const { isUserVariable } = await import('../src/eggs/rules.js');

const ADMIN = { authorization: `Bearer ${process.env.NEXUSCORE_TOKEN}` };
async function until(cond: () => boolean, ms = 6000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('Zeitueberschreitung');
    await new Promise((r) => setTimeout(r, 20));
  }
}

let dir: string;
let master: Awaited<ReturnType<typeof createCoreServer>>;
let node: Awaited<ReturnType<typeof createCoreServer>>;
let hub: ReturnType<typeof createMasterTunnel>['hub'];
let masterRegistry: InstanceType<typeof ServerRegistry>;
let nodeRegistry: InstanceType<typeof ServerRegistry>;
let nodeId: string;
let egg: string;
let other: string;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-limits-'));
  const driver = new MockDriver();
  await driver.initialize();
  masterRegistry = await ServerRegistry.open(path.join(dir, 'm'));
  const tunnel = createMasterTunnel(masterRegistry, { pingIntervalMs: 100, deadAfterMs: 2000 });
  hub = tunnel.hub;
  master = await createCoreServer(driver, new EventBus(), masterRegistry, { installs: null, scheduler: false, tunnel: hub, nodeAccess: tunnel.access });
  await master.listen({ port: 0, host: '127.0.0.1' });
  const address = `http://127.0.0.1:${(master.server.address() as { port: number }).port}`;

  const nodeDriver = new MockDriver();
  await nodeDriver.initialize();
  nodeRegistry = await ServerRegistry.open(path.join(dir, 'n'));
  node = await createCoreServer(nodeDriver, new EventBus(), nodeRegistry, { installs: null, scheduler: false });
  await node.listen({ port: 0, host: '127.0.0.1' });
  const eggs = await loadEggs();
  [egg, other] = [eggs[0]!.id, eggs[1]!.id];

  const code = tunnel.access.createInvite('knoten').code;
  const joined = await node.inject({ method: 'POST', url: '/api/v1/admin/cluster/membership', headers: ADMIN, payload: { address, code, acceptTrust: true } });
  expect(joined.statusCode, joined.body).toBe(200);
  nodeId = joined.json().membership.nodeId;
  await until(() => hub.isOnline(nodeId));
});
afterAll(async () => {
  await node.close();
  await master.close();
  nodeRegistry.close();
  masterRegistry.close();
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

const send = async (method: string, url: string, body?: unknown) => {
  const res = await hub.request(nodeId, { method, url, ...(body !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  return { status: res.status, body: JSON.parse(res.body) as { code?: string; server?: { id: string }; servers?: Array<{ id: string }> } };
};
const create = (name: string, extra: Record<string, unknown> = {}) => send('POST', '/core/v1/servers/from-egg', { name, eggId: egg, ramMb: 1024, cpuPercent: 100, ...extra });
const offer = async (limits: { eggs: '*' | string[]; maxRamMb: number; maxCpuPercent: number }) => {
  const r = await node.inject({ method: 'PUT', url: '/api/v1/admin/cluster/limits', headers: ADMIN, payload: limits });
  expect(r.statusCode, r.body).toBe(200);
};
const marked = () => nodeRegistry.getSetting<string[]>('cluster.servers') ?? [];

describe('Grenzen des Knotens', () => {
  it('Ohne gesetzte Grenzen ist nichts erlaubt', async () => {
    const r = await create('erster');
    expect(r.body.code).toBe('egg_not_allowed');
    await offer({ eggs: '*', maxRamMb: 0, maxCpuPercent: 0 });
    expect((await create('erster')).body.code).toBe('budget_ram');
    expect(nodeRegistry.list()).toEqual([]);
  });

  it('Verbotenes Spiel, unsinnige Werte, fremde Dateien und Konten werden abgelehnt', async () => {
    await offer({ eggs: [egg], maxRamMb: 4096, maxCpuPercent: 400 });
    expect((await create('x', { eggId: other })).body.code).toBe('egg_not_allowed');
    expect((await create('x', { eggId: 'gibt-es-nicht' })).body.code).toBe('egg_not_allowed');
    for (const bad of [{ ramMb: -4096 }, { ramMb: 0 }, { ramMb: '1024' }, { ramMb: 1.5 }, { cpuPercent: 0 }, { cpuPercent: -100 }]) {
      expect((await create('x', bad)).body.code, JSON.stringify(bad)).toBe('invalid_request');
    }
    expect((await create('x"; rm -rf /', {})).body.code).toBe('invalid_request');
    expect((await create('x', { steamAccountId: 'abc' })).body.code).toBe('not_offered');
    expect((await create('x', { importFile: 'alles.zip' })).body.code).toBe('not_offered');
    expect(nodeRegistry.list()).toEqual([]);
  });

  it('Fremde Variablen werden nicht uebernommen', async () => {
    const hidden = (await loadEggs()).find((e) => e.id === egg)!.raw.variables?.find((v) => !isUserVariable(v))?.env_variable;
    const r = await create('variablen', { variables: { PATH: '/boese', JAVA_TOOL_OPTIONS: '-javaagent:x', ...(hidden ? { [hidden]: 'boese' } : {}) } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const stored = JSON.stringify(nodeRegistry.get(r.body.server!.id));
    expect(stored).not.toContain('boese');
    expect(stored).not.toContain('javaagent');
    expect(marked()).toEqual([r.body.server!.id]);
    await nodeRegistry.remove(r.body.server!.id);
    expect(marked()).toEqual([]); // eine spaeter wieder vergebene ID erbt nichts
  });

  it('Das Budget gilt auch bei gleichzeitigen Auftraegen', async () => {
    await offer({ eggs: [egg], maxRamMb: 2048, maxCpuPercent: 400 });
    const results = await Promise.all(['a', 'b', 'c', 'd'].map((n) => create(`parallel-${n}`)));
    expect(results.filter((r) => r.status === 201).length).toBe(2);
    expect(results.filter((r) => r.body.code === 'budget_ram').length).toBe(2);
    expect((await create('cpu', { ramMb: 64, cpuPercent: 400 })).body.code).toBe('budget_ram');
  });

  it('Start prueft erneut: Budget gesenkt oder Spiel nicht mehr erlaubt', async () => {
    const [first, second] = marked() as [string, string];
    await offer({ eggs: [egg], maxRamMb: 1500, maxCpuPercent: 400 });
    expect((await send('POST', `/core/v1/servers/${first}/start`)).status).toBeLessThan(300);
    expect((await send('POST', `/core/v1/servers/${second}/start`)).body.code).toBe('budget_ram');
    await offer({ eggs: [], maxRamMb: 8192, maxCpuPercent: 800 });
    expect((await send('POST', `/core/v1/servers/${second}/start`)).body.code).toBe('egg_not_allowed');
    expect((await send('POST', `/core/v1/servers/${first}/stop`)).status).toBeLessThan(300); // Stoppen geht immer
  });

  it('Eigene Server des Besitzers gibt es fuer den Master nicht', async () => {
    const own = await node.inject({ method: 'POST', url: '/api/v1/servers', headers: ADMIN, payload: { name: 'privat', eggId: egg } });
    expect(own.statusCode, own.body).toBe(201);
    const id = own.json().server.id as string;
    const list = await send('GET', '/core/v1/servers');
    expect(list.body.servers!.map((s) => s.id).sort()).toEqual([...marked()].sort());
    for (const [method, action] of [['POST', 'start'], ['POST', 'stop'], ['POST', 'kill'], ['GET', 'logs'], ['GET', 'stats'], ['POST', 'command']] as const) {
      const r = await send(method, `/core/v1/servers/${id}/${action}`, action === 'command' ? { command: 'op boese' } : undefined);
      expect(r.status, action).toBe(404);
    }
    const reason = await new Promise<string>((resolve) => hub.openStream(nodeId, 'console', { serverId: id }, { onData: () => resolve('DATEN'), onClose: resolve }));
    expect(reason).toBe('not_found');
  });

  it('Installierende und fehlgeschlagene Server sieht der Master; fehlgeschlagene kann er loeschen', async () => {
    // Beim echten Treiber kennt nur die Registry den Server, solange die Installation laeuft oder gescheitert ist
    await offer({ eggs: [egg], maxRamMb: 100_000, maxCpuPercent: 10_000 });
    const before = marked();
    const add = async (id: string, state: 'installing' | 'failed') =>
      nodeRegistry.add({ id, name: id, game: egg, executable: '', args: [], workingDir: path.join(dir, 'n', 'servers', id), ports: [], maxMemoryMb: 1024, maxCpuPercent: 100, install: { state, kind: 'download' } });
    await add('laedt', 'installing');
    await add('kaputt', 'failed');
    nodeRegistry.setSetting('cluster.servers', [...before, 'laedt', 'kaputt']);

    const listed = (await send('GET', '/core/v1/servers')).body.servers as Array<{ id: string; status?: string }>;
    expect(listed.find((s) => s.id === 'laedt')?.status).toBe('installing');
    expect(listed.find((s) => s.id === 'kaputt')?.status).toBe('install_failed');
    expect((await send('DELETE', '/core/v1/servers/laedt')).status).toBe(409);
    expect((await send('DELETE', '/core/v1/servers/kaputt')).status).toBe(200);
    expect(marked()).not.toContain('kaputt');
    await nodeRegistry.remove('laedt');
  });

  it('WebSocket mit Anmeldung aus dem Cookie: eine fremde Herkunft wird abgewiesen', async () => {
    const address = `127.0.0.1:${(master.server.address() as { port: number }).port}`;
    const upgrade = (origin: string) =>
      master.inject({ method: 'GET', url: '/api/v1/admin/hosts/x/servers/y/console', headers: { host: address, origin, upgrade: 'websocket', cookie: `nxp_session=${process.env.NEXUSCORE_TOKEN}` } });
    const foreign = await upgrade('http://demo.example.org');
    expect(foreign.statusCode).toBe(403);
    expect(foreign.body).toContain('Herkunft');
    expect((await upgrade(`http://${address}`)).statusCode).not.toBe(403);
  });

  it('Webseiten und Selbstpruefung sind Verwaltern vorbehalten', () => {
    for (const [method, route] of [['GET', '/api/v1/admin/sites'], ['POST', '/api/v1/admin/sites/:id/upload'], ['PUT', '/api/v1/admin/sites/server']] as const) {
      expect(classify(method, route).need, route).toEqual({ kind: 'admin' });
    }
  });

  it('Loeschen und Selbstpruefung ueber das Kernprotokoll sind Verwaltern vorbehalten', () => {
    for (const [method, route] of [['DELETE', '/core/v1/servers/:id'], ['GET', '/core/v1/self-check'], ['DELETE', '/api/v1/admin/hosts/:id/servers/:serverId']] as const) {
      // Die Host-Routen haengen am Verwalterrecht "Knoten", alles andere ist reiner Verwalter
      expect(classify(method, route).need, route).toEqual(route.includes('/admin/hosts/') ? { kind: 'perm', perm: 'admin.nodes' } : { kind: 'admin' });
    }
  });

  it('Der Master kann die Grenzen nicht lesen oder aendern', () => {
    for (const url of ['/core/v1/cluster/limits', '/api/v1/admin/cluster/limits']) for (const m of ['GET', 'PUT', 'POST']) expect(isTunnelAllowed(m, url), `${m} ${url}`).toBe(false);
  });

  it('Server des Clusters werden immer begrenzt, andere nur auf Wunsch', () => {
    const policy = limitsPolicy(nodeRegistry);
    expect(policy(marked()[0])).toBe(true);
    expect(policy('privat')).toBe(false);
    nodeRegistry.setSetting('limits.enforce', true);
    expect(policy('privat')).toBe(true);
  });

  it('Loeschen: nur eigene Server des Clusters, gibt das Budget frei, alte Dateien werden nie uebernommen', async () => {
    await offer({ eggs: [egg], maxRamMb: 4096, maxCpuPercent: 400 });
    // Ein eigener Server des Besitzers bleibt unerreichbar
    await node.inject({ method: 'POST', url: '/api/v1/servers', headers: ADMIN, payload: { name: 'privat', eggId: egg } });
    const own = nodeRegistry.list().find((c) => c.name === 'privat')!;
    expect((await send('DELETE', `/core/v1/servers/${own.id}`)).status).toBe(404);
    expect(nodeRegistry.get(own.id)).toBeDefined();

    // Liegen unter dem Namen schon Dateien, bekommt der Cluster-Server einen anderen Ordner
    const left = path.join(dir, 'n', 'servers', 'reste');
    await fs.mkdir(left, { recursive: true });
    await fs.writeFile(path.join(left, 'geheim.txt'), 'x');
    const made = (await create('reste')).body.server!.id;
    expect(made).not.toBe('reste');
    expect(marked()).toContain(made);

    await send('POST', `/core/v1/servers/${made}/start`);
    // Der Mock braucht zum Hochfahren einen Moment; vorher stoppen wuerde vom Start-Timer ueberholt
    const status = async () => ((await send('GET', '/core/v1/servers')).body.servers as Array<{ id: string; status?: string }>).find((x) => x.id === made)?.status;
    for (let i = 0; i < 100 && (await status()) !== 'running'; i++) await new Promise((r) => setTimeout(r, 50));
    expect((await send('DELETE', `/core/v1/servers/${made}`)).status).toBe(409);
    await send('POST', `/core/v1/servers/${made}/stop`);
    for (let i = 0; i < 100 && (await status()) !== 'offline'; i++) await new Promise((r) => setTimeout(r, 50));
    const gone = await send('DELETE', `/core/v1/servers/${made}?force=true`);
    expect(gone.status, JSON.stringify(gone.body)).toBe(200);
    expect(nodeRegistry.get(made)).toBeUndefined();
    expect(marked()).not.toContain(made);
    expect(await fs.readFile(path.join(left, 'geheim.txt'), 'utf8')).toBe('x');
  });

  it('steht nur in der Auskunft durch den Tunnel, mit aufgeloestem "alle Spiele"', async () => {
    await offer({ eggs: '*', maxRamMb: 100_000, maxCpuPercent: 10_000 });
    const viaTunnel = (await send('GET', '/core/v1/info')).body as unknown as { offer: { eggs: string[]; freeRamMb: number; canEnforce: boolean } };
    expect(viaTunnel.offer.eggs).toEqual((await loadEggs()).map((e) => e.id));
    expect(viaTunnel.offer.freeRamMb).toBeGreaterThan(0);
    expect((await node.inject({ method: 'GET', url: '/core/v1/info' })).json()).not.toHaveProperty('offer');

    const linked = await master.inject({ method: 'POST', url: '/api/v1/admin/hosts/tunnel', headers: ADMIN, payload: { name: 'knoten', nodeId } });
    expect(linked.statusCode, linked.body).toBe(200);
    const host = linked.json().host as { id: string; offer: { eggs: string[] } };
    expect(host.offer.eggs).toContain(egg);

    // Die Begruendung des Knotens kommt beim Verwalter an
    await offer({ eggs: [], maxRamMb: 0, maxCpuPercent: 0 });
    const refused = await master.inject({ method: 'POST', url: `/api/v1/admin/hosts/${host.id}/servers`, headers: ADMIN, payload: { name: 'nein', eggId: egg, ramMb: 1024, cpuPercent: 100 } });
    expect(refused.body).toContain('nicht erlaubt');
  });

  it('Spieler erreichen den Server ueber den Hauptrechner (TCP und UDP), nur solange freigegeben', async () => {
    await offer({ eggs: '*', maxRamMb: 100_000, maxCpuPercent: 10_000 });
    const made = await create('spielbar');
    const serverId = made.body.server!.id;
    // Die "Spiel"-Gegenstelle auf dem Knoten: antwortet auf TCP und UDP mit dem, was kommt
    const port = nodeRegistry.get(serverId)!.ports[0]!.hostPort;
    // Zusaetzlich UDP-Abfrage und RCON: nur das Spiel darf nach aussen
    const config = nodeRegistry.get(serverId)!;
    await nodeRegistry.update({ ...config, ports: [{ name: 'game', hostPort: port, protocol: 'tcp' }, { name: 'query', hostPort: port, protocol: 'udp' }, { name: 'rcon', hostPort: port + 50, protocol: 'tcp' }] });
    const tcp = net.createServer((c) => c.pipe(c));
    await new Promise<void>((r) => tcp.listen(port, '127.0.0.1', r));
    const udp = dgram.createSocket('udp4');
    udp.on('message', (m, from) => udp.send(m, from.port, from.address));
    await new Promise<void>((r) => udp.bind(port, '127.0.0.1', r));

    const hosts = (await master.inject({ url: '/api/v1/admin/hosts', headers: ADMIN })).json().hosts as Array<{ id: string; type: string }>;
    const hostId = hosts.find((h) => h.type === 'tunnel')!.id;
    const forward = (enabled: boolean, udp = true) => master.inject({ method: 'POST', url: `/api/v1/admin/hosts/${hostId}/servers/${serverId}/forward`, headers: ADMIN, payload: { enabled, udp } });
    const tcpOnly = await forward(true, false);
    expect((tcpOnly.json() as { udp: boolean; public: number[] }).udp).toBe(false);
    const opened = await forward(true);
    expect((opened.json() as { public: number[] }).public).toHaveLength(1); // RCON bleibt zu
    expect(opened.statusCode, opened.body).toBe(200);
    const publicPort = (opened.json() as { public: number[] }).public[0]!;
    expect(publicPort).not.toBe(port); // Knoten und Master laufen hier auf demselben Rechner

    const big = Buffer.alloc(3 * 1024 * 1024, 7);
    const echoed = await new Promise<number>((resolve, reject) => {
      let got = 0;
      const player = net.connect(publicPort, '127.0.0.1', () => player.write(big));
      player.on('data', (d) => {
        got += d.length;
        if (got >= big.length) {
          player.destroy();
          resolve(got);
        }
      });
      player.on('error', reject);
      player.on('close', () => resolve(got));
    });
    expect(echoed).toBe(big.length);

    const answer = await new Promise<string>((resolve, reject) => {
      const player = dgram.createSocket('udp4');
      const timer = setTimeout(() => reject(new Error('keine UDP-Antwort')), 5000);
      player.on('message', (m) => {
        clearTimeout(timer);
        player.close();
        resolve(m.toString());
      });
      player.send('hallo', publicPort, '127.0.0.1');
    });
    expect(answer).toBe('hallo');
    expect((await send('POST', '/core/v1/relay', { ticket: 'y'.repeat(32), serverId, port: port + 50, protocol: 'tcp' })).status).toBe(409);

    // Fremder Port oder fremder Server: der Knoten baut nichts auf
    const ticket = 'x'.repeat(32);
    expect((await send('POST', '/core/v1/relay', { ticket, serverId, port: port + 1, protocol: 'tcp' })).status).toBe(409);
    expect((await send('POST', '/core/v1/relay', { ticket, serverId: 'gibtsnicht', port, protocol: 'tcp' })).status).toBe(404);

    expect((await forward(false)).statusCode).toBe(200);
    await expect(new Promise((resolve, reject) => net.connect(publicPort, '127.0.0.1', () => resolve('offen')).on('error', reject))).rejects.toThrow();
    tcp.close();
    udp.close();
  });

  it('Dateien, Backups und Einstellungen: nur mit Freigabe des Zusatzrechners', async () => {
    await offer({ eggs: '*', maxRamMb: 100_000, maxCpuPercent: 10_000 });
    const id = (await create('verwaltet')).body.server!.id;
    const hosts = (await master.inject({ url: '/api/v1/admin/hosts', headers: ADMIN })).json().hosts as Array<{ id: string; type: string }>;
    const base = `/api/v1/admin/hosts/${hosts.find((h) => h.type === 'tunnel')!.id}/servers/${id}`;
    const call = (method: 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE', sub: string, payload?: object) => master.inject({ method, url: `${base}/manage/${sub}`, headers: ADMIN, ...(payload ? { payload } : {}) });

    const off = await call('GET', 'files?path=');
    expect(off.statusCode).toBe(409);
    expect(off.body).toContain('nicht freigegeben');
    expect((await master.inject({ url: `${base}/download?path=x`, headers: ADMIN })).body).toContain('nicht freigegeben');

    const on = await node.inject({ method: 'PUT', url: '/api/v1/admin/cluster/limits', headers: ADMIN, payload: { eggs: '*', maxRamMb: 100_000, maxCpuPercent: 10_000, allowManage: true } });
    expect(on.statusCode, on.body).toBe(200);

    const written = await call('PUT', 'files/content', { path: 'motd.txt', content: 'Hallo ü' });
    expect(written.statusCode, written.body).toBe(200);
    expect((await call('GET', 'files/content?path=motd.txt')).json().content).toBe('Hallo ü');
    expect((await call('GET', 'files?path=')).body).toContain('motd.txt');
    expect((await call('GET', 'files/content?path=../../n/core.db')).statusCode).toBeGreaterThanOrEqual(400);

    // Grosse Binaerdatei hoch und wieder herunter, Byte fuer Byte
    const bytes = Buffer.alloc(5 * 1024 * 1024);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31) & 0xff;
    const boundary = 'nxtest';
    const up = await master.inject({
      method: 'POST',
      url: `${base}/upload?path=`,
      headers: { ...ADMIN, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="welt.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]),
    });
    expect(up.statusCode, up.body).toBe(200);
    const down = await master.inject({ url: `${base}/download?path=welt.bin`, headers: ADMIN });
    expect(down.statusCode, down.body.slice(0, 200)).toBe(200);
    expect(down.rawPayload.equals(bytes)).toBe(true);

    // Backup anlegen, abwarten, herunterladen
    expect((await call('POST', 'backups', { name: 'vom-haupt', targetIds: ['fremd'] })).statusCode).toBeLessThan(300);
    let backup: { id: string; status: string } | undefined;
    for (let i = 0; i < 100 && backup?.status !== 'completed'; i++) {
      await new Promise((r) => setTimeout(r, 50));
      backup = (await call('GET', 'backups')).json().backups[0];
    }
    expect(backup?.status).toBe('completed');
    const archive = await master.inject({ url: `${base}/download?backupId=${backup!.id}`, headers: ADMIN });
    expect(archive.statusCode).toBe(200);
    expect(archive.rawPayload.subarray(0, 2)).toEqual(Buffer.from([0x1f, 0x8b]));

    // Einstellungen: nur die vorgesehenen Felder, und nie ueber das Budget
    expect((await call('PATCH', 'general', { name: 'umbenannt', tags: ['x'] })).statusCode).toBe(200);
    expect(nodeRegistry.get(id)!.name).toBe('umbenannt');
    expect((await call('PATCH', 'resources', { ramMb: 200_000 })).body).toContain('Arbeitsspeicher-Grenze');
    expect((await call('PATCH', 'resources', { ramMb: 2048 })).statusCode).toBe(200);
    expect(nodeRegistry.get(id)!.maxMemoryMb).toBe(2048);

    expect((await call('PATCH', 'general', { name: 'a"; boese' })).statusCode).toBe(400);
    // Alles andere am Server bleibt zu
    for (const sub of ['allocations', 'reallocate', 'access', 'files/compress']) expect((await call('POST', sub, {})).statusCode, sub).toBeGreaterThanOrEqual(400);
    expect(isTunnelAllowed('GET', '/core/v1/servers/x/manage/../../admin')).toBe(false);
  });

  it('Beim Verlassen verfaellt alles', async () => {
    await node.inject({ method: 'DELETE', url: '/api/v1/admin/cluster/membership', headers: ADMIN });
    expect(marked()).toEqual([]);
    expect(nodeRegistry.getSetting('cluster.limits')).toBeUndefined();
  });

});
