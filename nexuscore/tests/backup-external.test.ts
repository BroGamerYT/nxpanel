import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NEXUSCORE_TOKEN = 'test-token-0123456789abcdefghij';
process.env.NEXUSCORE_MODE = 'test';

const { startSftpBox } = await import('./helpers/sftp-box.js');
const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');

let server: Awaited<ReturnType<typeof createCoreServer>>;
let registry: InstanceType<typeof ServerRegistry>;
let driver: InstanceType<typeof MockDriver>;
let dataDir: string;
let remoteDir: string;
let boxDir: string;
let box: Awaited<ReturnType<typeof startSftpBox>>;
let auth: Record<string, string>;
const json = { 'content-type': 'application/json' };
const BOX_PW = 'box-passwort-extern-1';
const SID = 'ext-1';

const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
  server.inject({ method, url, headers: payload === undefined ? auth : { ...auth, ...json }, ...(payload === undefined ? {} : { payload: payload as object }) });

type Row = Record<string, any>;

async function backups(): Promise<Row[]> {
  return (await call('GET', `/api/v1/servers/${SID}/backups`)).json().backups as Row[];
}

async function waitFor(backupId: string, until: (b: Row) => boolean): Promise<Row> {
  for (let i = 0; i < 300; i++) {
    const b = (await backups()).find((x) => x.id === backupId)!;
    if (until(b)) return b;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Zeitüberschreitung');
}

/** Backup anlegen und warten, bis es fertig ist und alle Kopien einen Endzustand haben. */
async function makeBackup(body: object = {}): Promise<Row> {
  const res = await call('POST', `/api/v1/servers/${SID}/backups`, body);
  expect(res.statusCode, res.body).toBe(200);
  return waitFor(res.json().backup.id, (b) => b.status !== 'running' && b.copies.every((c: Row) => c.status !== 'uploading') && (b.copies.length > 0 || b.status === 'failed' || !!b.completed_at));
}

let localTarget: string;
let sftpTarget: string;

beforeAll(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-ext-'));
  remoteDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-ext-remote-'));
  boxDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-ext-box-'));
  const dir = path.join(dataDir, 'servers', SID);
  await fs.mkdir(path.join(dir, 'world'), { recursive: true });
  await fs.writeFile(path.join(dir, 'server.properties'), 'motd=original\n');
  await fs.writeFile(path.join(dir, 'world', 'level.dat'), 'welt');
  registry = await ServerRegistry.open(dataDir);
  driver = new MockDriver();
  await driver.initialize();
  server = await createCoreServer(driver, new EventBus(), registry, { installs: null, scheduler: false });
  const login = await server.inject({ method: 'POST', url: '/api/v1/auth/login', headers: json, payload: { login: 'admin', password: 'nur-fuer-tests-0815' } });
  auth = { authorization: `Bearer ${login.json().accessToken}` };
  const config = { id: SID, name: 'Extern Test', game: 'minecraft-paper', executable: 'x', args: [], workingDir: dir, ports: [] };
  await registry.add(config);
  await driver.registerServer(config);
  box = await startSftpBox({ root: boxDir, user: 'box', password: BOX_PW });
  const l = await call('POST', '/api/v1/admin/storage-targets', { name: 'Platte', kind: 'local_path', config: { path: remoteDir } });
  expect(l.statusCode, l.body).toBe(201);
  localTarget = l.json().target.id;
  const s = await call('POST', '/api/v1/admin/storage-targets', { name: 'NAS', kind: 'sftp', config: { host: '127.0.0.1', port: box.port, username: 'box', password: BOX_PW, path: '/backups' } });
  expect(s.statusCode, s.body).toBe(201);
  sftpTarget = s.json().target.id;
});

afterAll(async () => {
  await box.close();
  await server.close();
  registry.close();
  for (const d of [dataDir, remoteDir, boxDir]) await fs.rm(d, { recursive: true, force: true });
});

describe('Backups auf externe Speicher', () => {
  it('ohne Einstellung bleibt alles lokal; das Ziel wird nicht angefasst', async () => {
    const b = await makeBackup();
    expect(b.status).toBe('completed');
    expect(b.copies).toEqual([]);
    expect(b.local).toBe(true);
    expect(b.nas_stored).toBe(false);
    expect(await fs.readdir(remoteDir)).toEqual([]);
  });

  it('Einstellung: unbekannte Ziele und "nur extern" ohne Ziel werden abgelehnt', async () => {
    expect((await call('PUT', `/api/v1/servers/${SID}/backup-destination`, { targetIds: ['gibtsnicht'], keepLocal: true })).statusCode).toBe(404);
    expect((await call('PUT', `/api/v1/servers/${SID}/backup-destination`, { targetIds: [], keepLocal: false })).statusCode).toBe(400);
    const ok = await call('PUT', `/api/v1/servers/${SID}/backup-destination`, { targetIds: [localTarget, sftpTarget], keepLocal: true });
    expect(ok.json().destination).toEqual({ targetIds: [localTarget, sftpTarget], keepLocal: true });
    expect((await call('GET', `/api/v1/servers/${SID}/backup-destination`)).json().destination.targetIds).toHaveLength(2);
  });

  it('ein neues Backup wird auf alle eingestellten Ziele kopiert und dort kontrolliert', async () => {
    const b = await makeBackup();
    expect(b.status).toBe('completed');
    expect(b.local).toBe(true);
    expect(b.copies.map((c: Row) => [c.target_name, c.status]).sort()).toEqual([['NAS', 'stored'], ['Platte', 'stored']]);
    expect(b.nas_stored).toBe(true);
    const remote = path.join(remoteDir, `Extern-Test_${SID.slice(0, 8)}`, b.filename);
    expect((await fs.stat(remote)).size).toBe(b.bytes);
    expect((await fs.stat(path.join(boxDir, 'backups', `Extern-Test_${SID.slice(0, 8)}`, b.filename))).size).toBe(b.bytes);
    // keine Zwischendateien
    expect((await fs.readdir(path.dirname(remote))).every((n) => !n.endsWith('.nxpart'))).toBe(true);
  });

  it('nur extern: die lokale Datei geht erst weg, wenn jedes Ziel sie hat; Wiederherstellen holt sie zurueck', async () => {
    await call('PUT', `/api/v1/servers/${SID}/backup-destination`, { targetIds: [localTarget], keepLocal: false });
    // Die lokale Datei verschwindet erst kurz nach dem letzten Hochladen - darauf warten
    const b = await waitFor((await makeBackup()).id, (x) => !x.local);
    expect(b.local).toBe(false);
    expect(b.copies).toHaveLength(1);
    expect(b.copies[0].status).toBe('stored');

    const dir = path.join(dataDir, 'servers', SID);
    await fs.writeFile(path.join(dir, 'server.properties'), 'motd=kaputt\n');
    const res = await call('POST', `/api/v1/servers/${SID}/backups/${b.id}/restore`);
    expect(res.statusCode, res.body).toBe(200);
    expect(await fs.readFile(path.join(dir, 'server.properties'), 'utf8')).toBe('motd=original\n');
    expect((await backups()).find((x) => x.id === b.id)!.local).toBe(false); // die zurueckgeholte Datei ist wieder weg
  });

  it('beschaedigte Datei auf dem Ziel wird beim Wiederherstellen erkannt, der Server bleibt unberuehrt', async () => {
    const b = (await backups()).find((x) => x.local === false)!;
    const remote = path.join(remoteDir, `Extern-Test_${SID.slice(0, 8)}`, b.filename);
    const original = await fs.readFile(remote);
    await fs.writeFile(remote, Buffer.concat([original.subarray(0, original.length - 5), Buffer.from('XXXXX')]));
    const dir = path.join(dataDir, 'servers', SID);
    await fs.writeFile(path.join(dir, 'server.properties'), 'motd=bleibt\n');
    const res = await call('POST', `/api/v1/servers/${SID}/backups/${b.id}/restore`);
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('Prüfsumme');
    expect(await fs.readFile(path.join(dir, 'server.properties'), 'utf8')).toBe('motd=bleibt\n');
    expect((await backups()).find((x) => x.id === b.id)!.status).toBe('completed');
    await fs.writeFile(remote, original);
  });

  it('die einzige Kopie wird nicht einzeln geloescht; mit lokaler Datei geht es', async () => {
    const only = (await backups()).find((x) => x.local === false)!;
    const res = await call('DELETE', `/api/v1/servers/${SID}/backups/${only.id}/copies/${localTarget}`);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('last_copy');
    const withLocal = (await backups()).find((x) => x.local && x.copies.length === 2)!;
    expect((await call('DELETE', `/api/v1/servers/${SID}/backups/${withLocal.id}/copies/${sftpTarget}`)).statusCode).toBe(200);
    expect(existsSync(path.join(boxDir, 'backups', `Extern-Test_${SID.slice(0, 8)}`, withLocal.filename))).toBe(false);
    expect((await backups()).find((x) => x.id === withLocal.id)!.copies.map((c: Row) => c.target_name)).toEqual(['Platte']);
  });

  it('nachtraeglich kopieren (Button "Auf Ziel kopieren") und der alte Name sync-nas', async () => {
    await call('PUT', `/api/v1/servers/${SID}/backup-destination`, { targetIds: [], keepLocal: true });
    const b = await makeBackup();
    expect(b.copies).toEqual([]);
    const res = await call('POST', `/api/v1/servers/${SID}/backups/${b.id}/copy`, { targetId: sftpTarget });
    expect(res.statusCode, res.body).toBe(202);
    const after = await waitFor(b.id, (x) => x.copies.length > 0 && x.copies.every((c: Row) => c.status !== 'uploading'));
    expect(after.copies[0]).toMatchObject({ target_name: 'NAS', status: 'stored', bytes: b.bytes });
    expect((await call('POST', `/api/v1/servers/${SID}/backups/${b.id}/sync-nas`)).statusCode).toBe(400); // kein Ziel eingestellt
    expect((await call('POST', `/api/v1/servers/${SID}/backups/${b.id}/copy`, { targetId: 'gibtsnicht' })).statusCode).toBe(404);
  });

  it('ein Backup loeschen loescht auch die Kopien auf den Zielen', async () => {
    const list = await backups();
    const b = list.find((x) => x.copies.some((c: Row) => c.target_name === 'NAS' && c.status === 'stored'))!;
    const remote = path.join(boxDir, 'backups', `Extern-Test_${SID.slice(0, 8)}`, b.filename);
    expect(existsSync(remote)).toBe(true);
    expect((await call('DELETE', `/api/v1/servers/${SID}/backups/${b.id}`)).statusCode).toBe(200);
    expect(existsSync(remote)).toBe(false);
    expect(registry.copiesOf(b.id)).toEqual([]);
  });

  it('ein Ziel trennen: liegt dort die einzige Kopie, nur mit force; die Dateien bleiben', async () => {
    const only = (await backups()).find((x) => x.local === false)!;
    const remote = path.join(remoteDir, `Extern-Test_${SID.slice(0, 8)}`, only.filename);
    const refused = await call('DELETE', `/api/v1/admin/storage-targets/${localTarget}`);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().code).toBe('in_use');
    const done = await call('DELETE', `/api/v1/admin/storage-targets/${localTarget}?force=true`);
    expect(done.statusCode, done.body).toBe(200);
    expect(existsSync(remote)).toBe(true); // die Datei liegt weiter dort
    expect(registry.copiesOnTarget(localTarget)).toEqual([]);
    expect((await call('GET', `/api/v1/servers/${SID}/backup-destination`)).json().destination.targetIds).toEqual([]);
  });

  it('ein Ziel, das nicht antwortet: das Backup bleibt fertig und lokal, die Kopie steht als fehlgeschlagen da', async () => {
    const dead = await call('POST', '/api/v1/admin/storage-targets', { name: 'Tot', kind: 'sftp', config: { host: '127.0.0.1', port: 1, username: 'x', password: 'y' } });
    const id = dead.json().target.id as string;
    await call('PUT', `/api/v1/servers/${SID}/backup-destination`, { targetIds: [id], keepLocal: false });
    const b = await makeBackup();
    expect(b.status).toBe('completed');
    expect(b.local).toBe(true); // nie die einzige Kopie loeschen, wenn der Upload scheiterte
    expect(b.copies[0].status).toBe('failed');
    expect(b.copies[0].error).toContain('Keine Verbindung');
  });
});
