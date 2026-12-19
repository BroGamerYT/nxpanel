import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { startSftpBox, type Box } from './helpers/sftp-box.js';

const { LocalDriver } = await import('../src/storage/local.js');
const { SftpDriver } = await import('../src/storage/sftp.js');
const { S3Driver } = await import('../src/storage/s3.js');
const { pathSegments, joinRemote } = await import('../src/storage/driver.js');
type Driver = import('../src/storage/driver.js').StorageDriver;

async function read(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}

/** Dieselben Pruefungen fuer jeden Treiber. */
function contract(name: string, make: () => Driver | Promise<Driver>): void {
  describe(`${name}: Schnittstelle`, () => {
    it('Test, Hochladen mit Fortschritt, Auflisten, Lesen, Loeschen', async () => {
      const d = await make();
      try {
        expect((await d.test()).ok).toBe(true);
        const data = crypto.randomBytes(300_000);
        const seen: number[] = [];
        await d.put('server-1/backup.tar.gz', Readable.from([data.subarray(0, 100_000), data.subarray(100_000)]), { size: data.length, onProgress: (n) => seen.push(n) });
        expect(seen.at(-1)).toBe(data.length);
        expect(await d.exists('server-1/backup.tar.gz')).toBe(true);
        const list = await d.list('server-1');
        expect(list.map((e) => e.name)).toEqual(['backup.tar.gz']); // keine .nxpart-Reste
        expect(list[0]!.bytes).toBe(data.length);
        expect((await read(await d.get('server-1/backup.tar.gz'))).equals(data)).toBe(true);
        await d.put('server-1/backup.tar.gz', Readable.from([Buffer.from('neu')])); // ueberschreiben
        expect((await read(await d.get('server-1/backup.tar.gz'))).toString()).toBe('neu');
        await d.remove('server-1/backup.tar.gz');
        expect(await d.exists('server-1/backup.tar.gz')).toBe(false);
        await d.remove('server-1/backup.tar.gz'); // schon weg: kein Fehler
      } finally {
        await d.close();
      }
    });
  });
}

describe('Pfade', () => {
  it('lehnt .. und Steuerzeichen ab, saeubert Trenner', () => {
    expect(() => pathSegments('a/../b')).toThrow();
    expect(() => pathSegments('a/\u0001b')).toThrow();
    expect(joinRemote('/a//b/', '.', 'c\\d')).toBe('a/b/c/d');
  });
});

let tmp: string;
beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-drivers-'));
});
afterAll(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

contract('Lokaler Pfad', async () => new LocalDriver(await fs.mkdtemp(path.join(tmp, 'local-'))));

describe('Lokaler Pfad: Sonderfaelle', () => {
  it('kein Ausbruch aus dem Ordner; fehlender Ordner = Test schlaegt fehl', async () => {
    const root = await fs.mkdtemp(path.join(tmp, 'jail-'));
    const d = new LocalDriver(root);
    await expect(d.put('../aus.txt', Readable.from([Buffer.from('x')]))).rejects.toThrow(/Ungültiger Pfad/);
    expect((await new LocalDriver(path.join(root, 'gibtsnicht')).test()).ok).toBe(false);
  });

  it('ein abgebrochener Upload hinterlaesst keine halbe Datei', async () => {
    const root = await fs.mkdtemp(path.join(tmp, 'abort-'));
    const d = new LocalDriver(root);
    const broken = new Readable({
      read() {
        this.push(Buffer.from('anfang'));
        this.destroy(new Error('Quelle weg'));
      },
    });
    await expect(d.put('s/b.tar.gz', broken)).rejects.toThrow();
    expect(await fs.readdir(path.join(root, 's'))).toEqual([]);
  });
});

describe('SFTP', () => {
  let box: Box;
  let root: string;
  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(tmp, 'sftp-'));
    box = await startSftpBox({ root, user: 'box', password: 'pw-geheim-1' });
  });
  afterAll(async () => box.close());

  const make = (over: Record<string, unknown> = {}): InstanceType<typeof SftpDriver> => new SftpDriver({ host: '127.0.0.1', port: box.port, username: 'box', password: 'pw-geheim-1', path: '/backups', ...over });

  contract('SFTP', () => make());

  it('legt den Zielordner an und merkt den Host-Schluessel (nur beim ersten Mal)', async () => {
    const got: string[] = [];
    const d = make({ path: '/neu/tief', onFingerprint: (fp: string) => got.push(fp) });
    await d.put('a/b.bin', Readable.from([Buffer.from('x')]));
    await d.close();
    expect(await fs.readFile(path.join(root, 'neu', 'tief', 'a', 'b.bin'), 'utf8')).toBe('x');
    expect(got).toHaveLength(1);
    expect(got[0]).toMatch(/^SHA256:/);
    const again = make({ path: '/neu/tief', pinnedFingerprint: got[0], onFingerprint: (fp: string) => got.push(fp) });
    expect((await again.test()).ok).toBe(true);
    await again.close();
    expect(got).toHaveLength(1);
  });

  it('falsches Passwort, falscher Host-Schluessel, kein Server', async () => {
    const wrong = await make({ password: 'falsch' }).test();
    expect(wrong).toMatchObject({ ok: false });
    expect(wrong.message).toContain('Anmeldung abgelehnt');
    const pinned = await make({ pinnedFingerprint: 'SHA256:nichtderrichtige' }).test();
    expect(pinned.ok).toBe(false);
    expect(pinned.message).toContain('Host-Schlüssel hat sich geändert');
    const dead = await make({ port: 1 }).test();
    expect(dead.ok).toBe(false);
    expect(dead.message).toContain('Keine Verbindung');
  });
});

/** Minimaler S3-Server (Pfad-Stil): genug fuer PutObject, GetObject, Head, Delete und ListObjectsV2. */
function startFakeS3(): Promise<{ port: number; objects: Map<string, Buffer>; close: () => Promise<void> }> {
  const objects = new Map<string, Buffer>();
  const srv = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const [, bucket, ...rest] = url.pathname.split('/');
    const key = decodeURIComponent(rest.join('/'));
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const id = `${bucket}/${key}`;
      if (req.method === 'PUT') {
        let body = Buffer.concat(chunks);
        // aws-chunked? Der SDK sendet bei http ohne TLS den Koerper unveraendert (Content-Length)
        if (/aws-chunked/.test(String(req.headers['content-encoding'] ?? '')) || req.headers['x-amz-content-sha256'] === 'STREAMING-UNSIGNED-PAYLOAD-TRAILER') {
          // einfache Entpackung: "<hex>\r\n<daten>\r\n ... 0\r\n"
          const out: Buffer[] = [];
          let i = 0;
          while (i < body.length) {
            const eol = body.indexOf('\r\n', i);
            const len = parseInt(body.subarray(i, eol).toString(), 16);
            if (!len) break;
            out.push(body.subarray(eol + 2, eol + 2 + len));
            i = eol + 2 + len + 2;
          }
          body = Buffer.concat(out);
        }
        objects.set(id, body);
        res.writeHead(200, { ETag: '"x"' }).end();
      } else if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
        const prefix = url.searchParams.get('prefix') ?? '';
        const items = [...objects.entries()].filter(([k]) => k.startsWith(`${bucket}/${prefix}`) && !k.slice(`${bucket}/${prefix}`.length).includes('/'));
        const xml = `<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${items
          .map(([k, v]) => `<Contents><Key>${k.slice(bucket!.length + 1)}</Key><Size>${v.length}</Size><LastModified>2026-01-01T00:00:00.000Z</LastModified></Contents>`)
          .join('')}</ListBucketResult>`;
        res.writeHead(200, { 'content-type': 'application/xml' }).end(xml);
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        const o = objects.get(id);
        if (!o) return void res.writeHead(404, { 'content-type': 'application/xml' }).end('<Error><Code>NoSuchKey</Code></Error>');
        res.writeHead(200, { 'content-length': o.length }).end(req.method === 'HEAD' ? undefined : o);
      } else if (req.method === 'DELETE') {
        objects.delete(id);
        res.writeHead(204).end();
      } else res.writeHead(405).end();
    });
  });
  return new Promise((resolve) =>
    srv.listen(0, '127.0.0.1', () => resolve({ port: (srv.address() as { port: number }).port, objects, close: () => new Promise<void>((r) => srv.close(() => r())) })),
  );
}

describe('S3', () => {
  let s3: Awaited<ReturnType<typeof startFakeS3>>;
  beforeAll(async () => {
    s3 = await startFakeS3();
  });
  afterAll(async () => s3.close());

  const make = (over: Record<string, unknown> = {}): InstanceType<typeof S3Driver> =>
    new S3Driver({ endpoint: `http://127.0.0.1:${s3.port}`, region: 'eu-central-1', bucket: 'backups', accessKeyId: 'AKIA', secretAccessKey: 'geheim', prefix: 'nexus', ...over });

  contract('S3', () => make());

  it('legt Objekte unter dem Prefix ab', async () => {
    const d = make();
    await d.put('srv/x.tar.gz', Readable.from([Buffer.from('abc')]));
    await d.close();
    expect(s3.objects.get('backups/nexus/srv/x.tar.gz')?.toString()).toBe('abc');
  });

  it('kein Server: der Test meldet es verstaendlich', async () => {
    const r = await make({ endpoint: 'http://127.0.0.1:1' }).test();
    expect(r.ok).toBe(false);
    expect(r.message).toContain('Keine Verbindung');
  });
});
