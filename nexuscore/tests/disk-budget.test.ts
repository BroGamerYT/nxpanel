import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ssh2 from 'ssh2';

process.env.NEXUSCORE_TOKEN = 'test-token-0123456789abcdefghij';
process.env.NEXUSCORE_MODE = 'test';
process.env.NEXUSCORE_ROLE = 'standalone';

const { MockDriver } = await import('../src/drivers/mock-driver.js');
const { EventBus } = await import('../src/protocol/events.js');
const { ServerRegistry } = await import('../src/store/registry.js');
const { createCoreServer } = await import('../src/http/server.js');
const { saveServerMeta } = await import('../src/http/routes/settings.js');
const { createSessionToken } = await import('../src/protocol/security.js');
const { createZip } = await import('../src/files/archive.js');
const { DiskBudget } = await import('../src/files/disk-budget.js');
const { SERVER_FLAGS } = await import('../src/auth/permissions.js');

const ADMIN = { authorization: `Bearer ${process.env.NEXUSCORE_TOKEN}` };
const MB = 1024 * 1024;
const PASSWORD = 'nur-fuer-tests-0815';
let dir: string;
let root: string;
let server: Awaited<ReturnType<typeof createCoreServer>>;
let registry: InstanceType<typeof ServerRegistry>;
let user: { authorization: string };

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-disk-'));
  registry = await ServerRegistry.open(dir);
  const driver = new MockDriver();
  await driver.initialize();
  server = await createCoreServer(driver, new EventBus(), registry, { installs: null, scheduler: false, sftp: { host: '127.0.0.1', port: 0 } });
  root = path.join(dir, 'servers', 'klein');
  await fs.mkdir(root, { recursive: true });
  await registry.add({ id: 'klein-0001', name: 'klein', game: 'x', executable: 'x', args: [], workingDir: root, ports: [] });
  saveServerMeta(registry, 'klein-0001', { diskMb: 4 });
  const made = await server.inject({ method: 'POST', url: '/api/v1/admin/users', headers: ADMIN, payload: { username: 'mitnutzer', password: PASSWORD } });
  expect(made.statusCode, made.body).toBe(201);
  const id = made.json().user.id as string;
  const share = await server.inject({ method: 'PUT', url: `/api/v1/admin/users/${id}/servers/klein-0001`, headers: ADMIN, payload: { permissions: [...SERVER_FLAGS] } });
  expect(share.statusCode, share.body).toBe(200);
  user = { authorization: `Bearer ${createSessionToken({ userId: id })}` };
});
afterAll(async () => {
  await server.close();
  registry.close();
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

const base = '/api/v1/servers/klein-0001/files';
const upload = (headers: { authorization: string }, name: string, bytes: number) =>
  server.inject({
    method: 'POST',
    url: `${base}/upload?path=`,
    headers: { ...headers, 'content-type': 'multipart/form-data; boundary=nx' },
    payload: Buffer.concat([Buffer.from(`--nx\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\n\r\n`), Buffer.alloc(bytes, 1), Buffer.from('\r\n--nx--\r\n')]),
  });

describe('Speicherlimit eines Servers', () => {
  it('Hochladen und Bearbeiten: bis zur Grenze ja, darueber nein, nach dem Aufraeumen wieder ja', async () => {
    expect((await upload(user, 'a.bin', 3 * MB)).statusCode).toBe(200);
    const no = await upload(user, 'b.bin', 2 * MB);
    expect(no.statusCode).toBe(413);
    expect(no.json().code).toBe('disk_full');
    expect(await fs.readdir(root)).toEqual(['a.bin']);
    const edit = await server.inject({ method: 'PUT', url: `${base}/content`, headers: user, payload: { path: 'c.txt', content: 'x'.repeat(2 * MB) } });
    expect(edit.statusCode).toBe(413);
    await fs.rm(path.join(root, 'a.bin'));
    expect((await upload(user, 'b.bin', 2 * MB)).statusCode).toBe(200);
  });

  it('gleichzeitige Uploads ueberziehen das Limit nicht gemeinsam', async () => {
    await fs.rm(path.join(root, 'b.bin'), { force: true });
    const codes = (await Promise.all(['1', '2', '3', '4'].map((n) => upload(user, `p${n}.bin`, 1.5 * MB)))).map((r) => r.statusCode);
    expect(codes.filter((c) => c === 200).length).toBeLessThanOrEqual(2);
    for (const f of await fs.readdir(root)) await fs.rm(path.join(root, f));
  });

  it('Entpacken: ein kleines Archiv mit grossem Inhalt wird abgebrochen', async () => {
    await fs.writeFile(path.join(root, 'gross.bin'), Buffer.alloc(8 * MB));
    await createZip(root, ['gross.bin'], 'bombe.zip');
    await fs.rm(path.join(root, 'gross.bin'));
    const r = await server.inject({ method: 'POST', url: `${base}/decompress`, headers: user, payload: { path: 'bombe.zip' } });
    expect(r.statusCode).toBe(400);
    expect(r.body).toContain('Speicherlimit');
  });

  it('SFTP: Schreiben ueber die Grenze scheitert', async () => {
    const { port } = (server as unknown as { sftp: { port: number } }).sftp;
    const client = new ssh2.Client();
    const write = (name: string, bytes: number) =>
      new Promise<Error | null>((resolve, reject) => {
        client.sftp((err, s) => (err ? reject(err) : s.writeFile(name, Buffer.alloc(bytes, 1), (e) => resolve(e ?? null))));
      });
    await new Promise<void>((resolve, reject) => client.on('ready', () => resolve()).on('error', reject).connect({ host: '127.0.0.1', port, username: 'mitnutzer.klein-00', password: PASSWORD }));
    try {
      expect(await write('/ok.bin', 1 * MB)).toBeNull();
      expect(await write('/zuviel.bin', 5 * MB)).not.toBeNull();
      expect((await fs.stat(path.join(root, 'zuviel.bin'))).size).toBeLessThan(4 * MB);
    } finally {
      client.end();
    }
  });

  it('Administratoren duerfen darueber, aber nie das Laufwerk fuellen', async () => {
    expect((await upload(ADMIN, 'admin.bin', 5 * MB)).statusCode).toBe(200);
    const full = new DiskBudget(async () => 1024 * MB + 10);
    const scope = { registry, id: 'klein-0001', root, admin: true };
    await expect(full.check(scope, 11)).rejects.toThrow(/Laufwerk/);
    expect(await full.check(scope, 10)).toBe(10);
  });
});
