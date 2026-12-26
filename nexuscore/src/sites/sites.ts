import crypto from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { resolveEntry, resolveUploadTarget } from '../files/files.js';
import { logger } from '../logger.js';
import type { ServerRegistry } from '../store/registry.js';

/**
 * Webseiten: statische Dateien (HTML, Bilder, Downloads), ausgeliefert von einem eigenen kleinen Webserver.
 *
 * - Eigener Port ohne API und Anmeldung: was auf einer Seite liegt, laeuft nie in der Herkunft der Oberflaeche.
 * - Welche Seite gemeint ist, entscheidet der Domainname (Host-Header). Unbekannte Namen: 404.
 * - Es wird nichts ausgefuehrt, nur gelesen (GET, HEAD). Punktdateien und halbe Uploads gibt es nicht.
 * - Der Webserver laeuft nur, solange mindestens eine Seite eingeschaltet ist.
 */

export const SITES_SETTING = 'sites.list';
export const SITES_SERVER_SETTING = 'sites.server';

export interface Site {
  id: string;
  name: string;
  /** Domainnamen dieser Seite. Ohne Angabe: die Seite fuer alles, was zu keiner anderen passt. */
  domains: string[];
  enabled: boolean;
  createdAt: string;
}

export interface SitesServerConfig {
  port: number;
  /** false: nur dieser Rechner (Proxy oder Tunnel davor). true: aus dem Netz erreichbar. */
  public: boolean;
}
export const DEFAULT_SERVER: SitesServerConfig = { port: 8080, public: false };

export class SiteError extends Error {
  constructor(message: string, readonly statusCode: number, readonly code: string) {
    super(message);
  }
}

const DOMAIN = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;
const UPLOAD_ID = /^[a-f0-9]{8,32}$/;
const PARTIAL = /\.upload-[a-f0-9]{8,32}$/;
const STALE_MS = 24 * 3600 * 1000;
const DOWNLOAD = /\.(zip|7z|rar|gz|xz|tar|exe|msi|apk|dmg|iso|pck|bin)$/i;

const STARTER = (name: string): string => `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0f1420; color: #e6e9f0; font: 16px/1.6 system-ui, sans-serif; }
  main { max-width: 32rem; padding: 2rem; text-align: center; }
  a.button { display: inline-block; margin-top: 1rem; padding: .75rem 1.5rem; border-radius: .5rem; background: #f5a623; color: #111; font-weight: 600; text-decoration: none; }
</style>
</head>
<body>
<main>
  <h1>${name}</h1>
  <p>Hier entsteht die Seite zum Spiel.</p>
  <!-- Die Demo als demo.zip hochladen oder hier den Link anpassen -->
  <a class="button" href="demo.zip">Demo herunterladen</a>
</main>
</body>
</html>
`;

export const normalizeDomain = (value: string): string => value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '').replace(/\.$/, '');

export class Sites {
  private server: FastifyInstance | null = null;
  private active: SitesServerConfig | null = null;
  private error: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly registry: ServerRegistry, private readonly options: { maxUploadMb: number }) {}

  get root(): string {
    return path.join(this.registry.dir, 'sites');
  }

  list(): Site[] {
    return this.registry.getSetting<Site[]>(SITES_SETTING) ?? [];
  }

  get(id: string): Site {
    const site = this.list().find((s) => s.id === id);
    if (!site) throw new SiteError('Diese Webseite gibt es nicht.', 404, 'not_found');
    return site;
  }

  dirOf(site: Site): string {
    return path.join(this.root, site.id);
  }

  config(): SitesServerConfig {
    return this.registry.getSetting<SitesServerConfig>(SITES_SERVER_SETTING) ?? DEFAULT_SERVER;
  }

  status(): SitesServerConfig & { wanted: boolean; listening: boolean; error: string | null; listenPort: number | null } {
    const address = this.server?.server.address();
    return {
      ...this.config(),
      wanted: this.list().some((s) => s.enabled),
      listening: this.server !== null,
      listenPort: address && typeof address === 'object' ? address.port : null,
      error: this.error,
    };
  }

  private domains(input: string[], ownId: string | null): string[] {
    const clean = [...new Set(input.map(normalizeDomain).filter(Boolean))];
    for (const d of clean) {
      if (!DOMAIN.test(d)) throw new SiteError(`„${d}“ ist kein gültiger Domainname.`, 400, 'invalid_domain');
      const other = this.list().find((s) => s.id !== ownId && s.domains.includes(d));
      if (other) throw new SiteError(`„${d}“ gehört schon zur Seite „${other.name}“.`, 409, 'domain_taken');
    }
    return clean;
  }

  async create(input: { name: string; domains: string[] }): Promise<Site> {
    const domains = this.domains(input.domains, null);
    if (domains.length === 0 && this.list().some((s) => s.domains.length === 0)) {
      throw new SiteError('Es gibt schon eine Seite ohne Domain. Bitte eine Domain angeben.', 409, 'domain_required');
    }
    const site: Site = { id: crypto.randomBytes(5).toString('hex'), name: input.name.trim(), domains, enabled: true, createdAt: new Date().toISOString() };
    await mkdir(this.dirOf(site), { recursive: true });
    const escaped = site.name.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    await writeFile(path.join(this.dirOf(site), 'index.html'), STARTER(escaped));
    this.registry.setSetting(SITES_SETTING, [...this.list(), site]);
    await this.sync();
    return site;
  }

  async update(id: string, patch: { name?: string | undefined; domains?: string[] | undefined; enabled?: boolean | undefined }): Promise<Site> {
    const site = this.get(id);
    const domains = patch.domains === undefined ? site.domains : this.domains(patch.domains, id);
    if (domains.length === 0 && this.list().some((s) => s.id !== id && s.domains.length === 0)) {
      throw new SiteError('Es gibt schon eine Seite ohne Domain. Bitte eine Domain angeben.', 409, 'domain_required');
    }
    const next: Site = { ...site, domains, ...(patch.name !== undefined ? { name: patch.name.trim() } : {}), ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}) };
    this.registry.setSetting(SITES_SETTING, this.list().map((s) => (s.id === id ? next : s)));
    await this.sync();
    return next;
  }

  async remove(id: string): Promise<void> {
    const site = this.get(id);
    this.registry.setSetting(SITES_SETTING, this.list().filter((s) => s.id !== id));
    await this.sync();
    await rm(this.dirOf(site), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  async setServer(config: SitesServerConfig): Promise<void> {
    this.registry.setSetting(SITES_SERVER_SETTING, config);
    await this.sync();
  }

  /**
   * Ein Stueck eines Uploads anhaengen. Grosse Dateien kommen in Teilen, weil Proxys die Groesse je Anfrage begrenzen
   * (Cloudflare kostenlos: 100 MB). Erst das letzte Stueck gibt der Datei ihren Namen.
   */
  async upload(id: string, input: { dir: string; filename: string; uploadId: string; offset: number; total: number }, data: Readable): Promise<{ done: boolean; received: number }> {
    const site = this.get(id);
    if (!UPLOAD_ID.test(input.uploadId)) throw new SiteError('Ungültige Upload-Kennung.', 400, 'invalid_request');
    if (input.total > this.options.maxUploadMb * 1024 * 1024) throw new SiteError(`Die Datei ist größer als erlaubt (${this.options.maxUploadMb} MB).`, 413, 'too_large');
    const destination = await resolveUploadTarget(this.dirOf(site), input.dir, input.filename);
    const temp = `${destination}.upload-${input.uploadId}`;
    const have = (await stat(temp).catch(() => null))?.size ?? 0;
    if (input.offset !== 0 && input.offset !== have) throw new SiteError(`Upload an der falschen Stelle fortgesetzt (erwartet ${have}).`, 409, 'bad_offset');
    if (input.offset === 0) {
      await this.removeStaleUploads(this.dirOf(site));
      const disk = await statfs(this.dirOf(site));
      if (input.total > disk.bavail * disk.bsize) throw new SiteError('Nicht genug freier Speicherplatz.', 409, 'disk_full');
    }
    try {
      await pipeline(data, createWriteStream(temp, { flags: input.offset === 0 ? 'w' : 'a' }));
      const received = (await stat(temp)).size;
      if (received > input.total) throw new SiteError('Es kamen mehr Daten an als angekündigt.', 400, 'invalid_request');
      if (received < input.total) return { done: false, received };
      await rename(temp, destination);
      return { done: true, received };
    } catch (err) {
      await rm(temp, { force: true }).catch(() => {});
      throw err;
    }
  }

  /** Reste abgebrochener Uploads (aelter als ein Tag): unsichtbar in der Dateiliste, sonst blieben sie fuer immer. */
  private async removeStaleUploads(dir: string): Promise<void> {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await this.removeStaleUploads(full);
      else if (PARTIAL.test(e.name) && Date.now() - (await stat(full)).mtimeMs > STALE_MS) await rm(full, { force: true });
    }
  }

  /** Alle fertigen Dateien einer Seite (mit Unterordnern), hoechstens 2000. */
  async files(id: string): Promise<Array<{ path: string; bytes: number }>> {
    const base = this.dirOf(this.get(id));
    const out: Array<{ path: string; bytes: number }> = [];
    const walk = async (rel: string): Promise<void> => {
      for (const e of await readdir(path.join(base, rel), { withFileTypes: true }).catch(() => [])) {
        if (out.length >= 2000) return;
        const next = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) await walk(next);
        else if (e.isFile() && !PARTIAL.test(e.name)) out.push({ path: next, bytes: (await stat(path.join(base, next))).size });
      }
    };
    await walk('');
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  // ------------------------------------------------------------------ Webserver

  /** Startet, stoppt oder verlegt den Webserver passend zu den Einstellungen. Ein belegter Port ist kein Absturz. */
  sync(): Promise<void> {
    const next = this.queue.then(async () => {
      const wanted = this.list().some((s) => s.enabled);
      const config = this.config();
      if (this.server && wanted && this.active?.port === config.port && this.active.public === config.public) return;
      await this.close();
      this.error = null;
      if (!wanted) return;
      const server = await this.build();
      try {
        await server.listen({ port: config.port, host: config.public ? '0.0.0.0' : '127.0.0.1' });
        this.server = server;
        this.active = config;
        logger.info({ port: config.port, public: config.public }, 'Webseiten werden ausgeliefert');
      } catch (err) {
        await server.close().catch(() => {});
        this.error = (err as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `Port ${config.port} ist schon belegt.` : (err as Error).message;
        logger.warn({ port: config.port, err: this.error }, 'Webseiten-Server nicht gestartet');
      }
    });
    this.queue = next.catch(() => {});
    return next;
  }

  private async close(): Promise<void> {
    const server = this.server;
    this.server = null;
    this.active = null;
    if (!server) return;
    server.server.closeAllConnections();
    await server.close();
  }

  async stop(): Promise<void> {
    await this.queue;
    await this.close();
  }

  private siteFor(hostHeader: string | undefined): Site | undefined {
    const host = normalizeDomain(hostHeader ?? '');
    const enabled = this.list().filter((s) => s.enabled);
    return enabled.find((s) => s.domains.includes(host)) ?? enabled.find((s) => s.domains.length === 0);
  }

  private async build(): Promise<FastifyInstance> {
    const app = Fastify({ logger: false, exposeHeadRoutes: true });
    await mkdir(this.root, { recursive: true });
    await app.register(fastifyStatic, { root: this.root, serve: false });
    const serve = async (req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> => {
      reply.header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'strict-origin-when-cross-origin');
      const site = this.siteFor(req.headers.host);
      if (!site) return reply.status(404).type('text/plain; charset=utf-8').send('Nicht gefunden');
      const base = this.dirOf(site);
      const found = await this.locate(base, req.url);
      if (found && 'redirect' in found) return reply.redirect(found.redirect, 301);
      if (!found) {
        const custom = path.join(base, '404.html');
        if ((await stat(custom).catch(() => null))?.isFile()) return reply.status(404).type('text/html; charset=utf-8').send(createReadStream(custom));
        return reply.status(404).type('text/plain; charset=utf-8').send('Nicht gefunden');
      }
      const name = path.basename(found.file);
      if (DOWNLOAD.test(name)) reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
      // sendFile kann Teilabrufe (Range), ETag und HEAD; HTML soll nie veraltet aus einem Zwischenspeicher kommen
      reply.header('Cache-Control', /\.html?$/i.test(name) ? 'no-cache' : 'public, max-age=3600');
      return reply.sendFile(path.relative(base, found.file).split(path.sep).join('/'), base, { cacheControl: false });
    };
    app.get('/', serve);
    app.get('/*', serve);
    app.setNotFoundHandler((_req, reply) => reply.status(404).type('text/plain; charset=utf-8').send('Nicht gefunden'));
    return app;
  }

  /** Die Datei zu einer Adresse - nur innerhalb des Ordners, nie versteckte Dateien. */
  private async locate(base: string, url: string): Promise<{ file: string } | { redirect: string } | null> {
    let rel: string;
    const raw = url.split('?')[0] ?? '/';
    try {
      rel = decodeURIComponent(raw);
    } catch {
      return null;
    }
    const parts = rel.split('/').filter(Boolean);
    if (rel.includes('\\') || rel.includes('\0') || parts.some((p) => p.startsWith('.') || p.includes(':') || PARTIAL.test(p))) return null;
    try {
      let file = await resolveEntry(base, parts.join('/'));
      let info = await stat(file);
      if (info.isDirectory()) {
        // Ohne Schraegstrich am Ende wuerden Verweise in der Seite ins Leere zeigen (kein "//" am Anfang: fremde Adresse)
        if (!raw.endsWith('/')) return { redirect: `/${parts.map(encodeURIComponent).join('/')}/` };
        file = await resolveEntry(base, [...parts, 'index.html'].join('/'));
        info = await stat(file);
      }
      return info.isFile() ? { file } : null;
    } catch {
      return null;
    }
  }
}
