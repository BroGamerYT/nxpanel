import { copyFile, mkdtemp, mkdir, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import multipart from '@fastify/multipart';
import Fastify from 'fastify';
import { createZip } from '../src/files/archive.js';
import { registerSiteRoutes } from '../src/http/routes/sites.js';
import { ServerRegistry } from '../src/store/registry.js';
import { SITES_SERVER_SETTING, Sites, type Site } from '../src/sites/sites.js';

const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

describe('Webseiten', () => {
  let dir: string;
  let registry: ServerRegistry;
  let sites: Sites;
  let port: number;
  let game: Site;

  // Ohne fetch: der Pfad soll genau so ankommen, wie ein Angreifer ihn schickt, und der Host-Header frei sein
  const get = (url: string, headers: Record<string, string> = {}, method = 'GET') =>
    new Promise<{ status: number; headers: Record<string, string | undefined>; body: string }>((resolve, reject) => {
      request({ host: '127.0.0.1', port, path: url, method, headers: { host: 'spiel.example.org', ...headers } }, (res) => {
        let body = '';
        res.on('data', (d) => (body += d));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers as Record<string, string>, body }));
      })
        .on('error', reject)
        .end();
    });

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'nx-sites-'));
    registry = await ServerRegistry.open(dir);
    port = await freePort();
    registry.setSetting(SITES_SERVER_SETTING, { port, public: false });
    sites = new Sites(registry, { maxUploadMb: 1 });
    game = await sites.create({ name: 'Mein <Spiel>', domains: ['https://Spiel.Example.org/'] });
    const base = sites.dirOf(game);
    await writeFile(path.join(base, 'demo.zip'), '0123456789');
    await writeFile(path.join(base, '.geheim'), 'x');
    await mkdir(path.join(base, 'bilder'));
    await writeFile(path.join(base, 'bilder', 'index.html'), 'bilder');
    await writeFile(path.join(base, 'alt.upload-0123456789abcdef'), 'halb');
    await mkdir(path.join(dir, 'draussen'));
    await writeFile(path.join(dir, 'draussen', 'passwort.txt'), 'streng geheim');
    await symlink(path.join(dir, 'draussen'), path.join(base, 'link'), 'junction');
  });
  afterAll(async () => {
    await sites.stop();
    registry.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it('liefert die Startseite ungecacht, der Name ist maskiert', async () => {
    const r = await get('/');
    expect(r.status).toBe(200);
    expect(r.body).toContain('Mein &#60;Spiel&#62;');
    expect(r.headers['cache-control']).toBe('no-cache');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
  });

  it('Downloads: Anhang, Teilabruf zum Fortsetzen, HEAD ohne Inhalt', async () => {
    const all = await get('/demo.zip');
    expect(all).toMatchObject({ status: 200, body: '0123456789' });
    expect(all.headers['content-disposition']).toContain('attachment');
    const part = await get('/demo.zip', { range: 'bytes=4-' });
    expect(part).toMatchObject({ status: 206, body: '456789' });
    expect((await get('/demo.zip', { 'if-none-match': all.headers['etag']! })).status).toBe(304);
    const head = await get('/demo.zip', {}, 'HEAD');
    expect(head).toMatchObject({ status: 200, body: '' });
    expect(head.headers['content-length']).toBe('10');
  });

  it('Ordner: Weiterleitung auf den Schraegstrich, dann index.html - nie eine Liste', async () => {
    expect(await get('/bilder')).toMatchObject({ status: 301, headers: { location: '/bilder/' } });
    expect((await get('/bilder/')).body).toBe('bilder');
    await mkdir(path.join(sites.dirOf(game), 'leer'));
    expect((await get('/leer/')).status).toBe(404);
    // Ein doppelter Schraegstrich darf nie zu einer Weiterleitung auf eine fremde Adresse werden
    expect((await get('//bilder')).headers['location']).toBe('/bilder/');
  });

  it('kein Ausbruch, keine versteckten oder halben Dateien', async () => {
    for (const url of ['/../secret.key', '/%2e%2e/%2e%2e/secret.key', '/..%5c..%5csecret.key', '/%2e%2e%2fdraussen/passwort.txt', '/link/passwort.txt', '/.geheim', '/alt.upload-0123456789abcdef', '/demo.zip::$DATA', '/%00', '/%zz']) {
      const r = await get(url);
      expect([400, 404], url).toContain(r.status);
      expect(r.body, url).not.toContain('geheim.');
      expect(r.body, url).not.toContain('streng');
    }
    expect((await get('/demo.zip', {}, 'DELETE')).status).toBe(404);
    expect((await get('/api/v1/servers')).status).toBe(404);
    expect((await get('/core/v1/info')).status).toBe(404);
  });

  it('unbekannte Domain: 404; eine Seite ohne Domain faengt den Rest', async () => {
    expect((await get('/', { host: 'fremd.example.org' })).status).toBe(404);
    const rest = await sites.create({ name: 'Rest', domains: [] });
    expect((await get('/', { host: 'fremd.example.org' })).body).toContain('Rest');
    expect((await get('/', { host: 'SPIEL.example.org.:8080' })).body).toContain('Spiel');
    await expect(sites.create({ name: 'Zweite ohne', domains: [] })).rejects.toThrow(/ohne Domain/);
    await expect(sites.create({ name: 'Doppelt', domains: ['spiel.example.org'] })).rejects.toThrow(/gehört schon/);
    await expect(sites.create({ name: 'Unsinn', domains: ['a b'] })).rejects.toThrow(/Domainname/);
    await sites.remove(rest.id);
  });

  it('Upload in Stuecken: erst das letzte gibt der Datei den Namen', async () => {
    const up = (offset: number, data: string, extra: Partial<{ filename: string; total: number; dir: string }> = {}) =>
      sites.upload(game.id, { dir: '', filename: 'gross.bin', uploadId: 'abcdef0123456789', offset, total: 8, ...extra }, Readable.from([Buffer.from(data)]));
    expect(await up(0, 'aaaa')).toEqual({ done: false, received: 4 });
    expect((await get('/gross.bin')).status).toBe(404);
    await expect(up(2, 'bbbb')).rejects.toThrow(/falschen Stelle/);
    expect(await up(4, 'bbbb')).toEqual({ done: true, received: 8 });
    expect((await get('/gross.bin')).body).toBe('aaaabbbb');
    await expect(up(0, 'x', { total: 2 * 1024 * 1024 })).rejects.toThrow(/größer als erlaubt/);
    await expect(up(0, 'x'.repeat(20))).rejects.toThrow(/mehr Daten/);
    // Aus einem Pfad wird nur der Dateiname
    await up(0, 'x', { filename: '../../raus.txt', total: 1 });
    expect((await sites.files(game.id)).map((f) => f.path)).toContain('raus.txt');
    await expect(up(0, 'x', { dir: '../..' })).rejects.toThrow();
    expect((await sites.files(game.id)).map((f) => f.path)).not.toContain('alt.upload-0123456789abcdef');
  });

  it('Reste abgebrochener Uploads verschwinden nach einem Tag beim naechsten Upload', async () => {
    const base = sites.dirOf(game);
    const old = path.join(base, 'bilder', 'weg.upload-0123456789abcdef');
    await writeFile(old, 'x');
    const before = new Date(Date.now() - 48 * 3600 * 1000);
    await utimes(old, before, before);
    await sites.upload(game.id, { dir: '', filename: 'neu.txt', uploadId: 'abcdef0123456789', offset: 0, total: 1 }, Readable.from([Buffer.from('n')]));
    await expect(stat(old)).rejects.toThrow();
    expect((await stat(path.join(base, 'alt.upload-0123456789abcdef'))).size).toBe(4);
  });

  it('Schnittstelle: ZIP entpacken, ausschalten, Datei und Seite loeschen', async () => {
    const app = Fastify();
    await app.register(multipart);
    registerSiteRoutes(app, { registry, sites, corePort: 8443 });
    const call = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', url: string, payload?: object) => {
      const r = await app.inject({ method, url: `/api/v1/admin/sites${url}`, ...(payload ? { payload } : {}) });
      return { status: r.statusCode, body: r.json() };
    };
    const site = (await call('POST', '', { name: 'Zip', domains: ['zip.example.org'] })).body.site as Site;
    const source = path.join(dir, 'quelle');
    await mkdir(path.join(source, 'unter'), { recursive: true });
    await writeFile(path.join(source, 'unter', 'seite.html'), 'aus dem zip');
    await mkdir(path.join(sites.dirOf(site), 'paket'));
    await createZip(source, ['unter'], 'inhalt.zip');
    await copyFile(path.join(source, 'inhalt.zip'), path.join(sites.dirOf(site), 'paket', 'inhalt.zip'));
    expect((await call('POST', `/${site.id}/extract`, { path: 'paket/inhalt.zip' })).status).toBe(200);
    expect((await get('/paket/unter/seite.html', { host: 'zip.example.org' })).body).toBe('aus dem zip');
    expect((await call('DELETE', `/${site.id}/files`, { path: 'paket/unter/seite.html' })).status).toBe(200);
    expect((await get('/paket/unter/seite.html', { host: 'zip.example.org' })).status).toBe(404);
    expect((await call('DELETE', `/${site.id}/files`, { path: '..' })).status).toBeGreaterThanOrEqual(400);
    expect((await call('PATCH', `/${site.id}`, { enabled: false })).body.site.enabled).toBe(false);
    expect((await call('PUT', '/server', { port: 8443, public: false })).status).toBe(400);
    expect((await call('DELETE', `/${site.id}`)).status).toBe(200);
    await expect(stat(sites.dirOf(site))).rejects.toThrow();
    expect((await call('GET', `/${site.id}/files`)).status).toBe(404);
    await app.close();
  });

  it('ein belegter Port ist eine Meldung, kein Absturz; ausgeschaltet laeuft nichts', async () => {
    const taken = createServer();
    const busy = await freePort();
    await new Promise<void>((r) => taken.listen(busy, '127.0.0.1', r));
    await sites.setServer({ port: busy, public: false });
    expect(sites.status()).toMatchObject({ listening: false, error: expect.stringContaining('belegt') });
    taken.close();
    await sites.setServer({ port, public: false });
    expect(sites.status()).toMatchObject({ listening: true, error: null });
    await sites.update(game.id, { enabled: false });
    expect(sites.status()).toMatchObject({ listening: false, wanted: false });
    await expect(get('/')).rejects.toThrow();
    await sites.update(game.id, { enabled: true });
    expect((await get('/')).status).toBe(200);
  });
});
