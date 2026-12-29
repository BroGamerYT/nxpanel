import { manageTarget } from './manage.js';
import type { TransferJob } from './transfer.js';
import { publicPorts } from './public-ports.js';
import { compareVersions } from '../update/core-update.js';
import type { HostDriver } from '../drivers/interface.js';
import type { LoadedEgg } from '../eggs/loader.js';
import { initialValue, isUserVariable, validateVariables } from '../eggs/rules.js';
import { normalizeRequestPath } from '../protocol/security.js';
import type { ServerRegistry } from '../store/registry.js';
import type { InjectRequest } from './client.js';
import { getServerMeta } from '../http/routes/settings.js';
import { dirSizes } from '../system/dir-size.js';

/**
 * Was dieser Rechner einem Cluster hergibt (Spezifikation 5, T6). Alles, was aus dem Tunnel kommt, laeuft hier durch:
 *
 * - nur erlaubte Spiele, nur bis zur eigenen Obergrenze fuer Arbeitsspeicher und CPU,
 * - der Master sieht und steuert nur die Server, die er selbst angelegt hat,
 * - beim Anlegen zaehlen nur die vorgesehenen Angaben (kein Steam-Konto, keine Dateien, nur Spieler-Variablen).
 *
 * Ohne gesetzte Grenzen ist nichts erlaubt. Der Master kann diese Einstellungen nicht lesen oder aendern.
 */

export const LIMITS_SETTING = 'cluster.limits';
export const SERVERS_SETTING = 'cluster.servers';
/** Eigene Server, die der Besitzer fuer den Hauptrechner freigegeben hat: sichtbar und bedienbar, zaehlen aber nicht zum Budget. */
export const SHARED_SETTING = 'cluster.shared';
export const sharedServerIds = (registry: ServerRegistry): string[] => registry.getSetting<string[]>(SHARED_SETTING) ?? [];

export interface ClusterLimits {
  /** `*`: alle Spiele. Sonst die IDs der erlaubten Spiele. */
  eggs: '*' | string[];
  maxRamMb: number;
  /** Prozent EINES Kerns, wie ueberall im Core (400 = vier Kerne). */
  maxCpuPercent: number;
  /** Speicherplatz fuer Server des Clusters. Fehlt der Wert, gibt es keine Grenze. */
  maxDiskMb?: number | undefined;
  /** Darf der Hauptrechner Dateien, Backups und Einstellungen dieser Server verwalten? Standard: nein. */
  allowManage?: boolean | undefined;
  /** Darf der Hauptrechner ein Core-Update anstossen? Standard: nein. */
  allowUpdate?: boolean | undefined;
  /** Darf der Hauptrechner Ports am Router dieses Rechners freigeben lassen? Standard: nein. */
  allowRouter?: boolean | undefined;
}
export const NOTHING: ClusterLimits = { eggs: [], maxRamMb: 0, maxCpuPercent: 0 };

export const clusterServerIds = (registry: ServerRegistry): string[] => registry.getSetting<string[]>(SERVERS_SETTING) ?? [];

/** Grenzen unter Windows durchsetzen: wenn eingeschaltet - und fuer Server des Clusters immer. */
export const limitsPolicy = (registry: ServerRegistry) => (serverId?: string): boolean =>
  registry.getSetting<boolean>('limits.enforce') === true || (serverId !== undefined && clusterServerIds(registry).includes(serverId));

type Response = { status: number; headers: Record<string, string>; body: string };
type Inject = (r: InjectRequest) => Promise<Response>;

const json = (status: number, body: unknown): Response => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
// Bewusst 409 und nicht 403: der Master deutet 403 als "Token abgelehnt" und wuerde die Begruendung verschlucken
const refuse = (message: string, code: string, status = 409): Response => json(status, { error: message, message, code });

const SERVER_NAME = /^[\p{L}\p{N} ._-]{1,64}$/u;
const isInt = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= 1_048_576;

export interface LimitsOptions {
  registry: ServerRegistry;
  driver: HostDriver;
  loadEggs: () => Promise<LoadedEgg[]>;
  /** Kann dieser Rechner Speicher und CPU wirklich begrenzen? */
  canEnforce: () => boolean;
  /** Baut die Verbindung fuer einen Spieler zum Hauptrechner auf. */
  relay?: (d: { ticket: string; port: number; protocol: 'tcp' | 'udp' }) => Promise<void>;
  /** Uebertraegt eine Datei ueber eine eigene Verbindung zum Hauptrechner. */
  transfer?: (job: TransferJob) => Promise<void>;
  /** Das Core-Update dieses Rechners (laedt selbst von GitHub). */
  updater?: () => NodeUpdater | undefined;
}

export interface NodeUpdater {
  status(refresh?: boolean): Promise<{ current: string; state: string; message: string | null; supported: boolean; reason: string | null; updateAvailable: boolean; latest: { version: string } | null }>;
  install(): Promise<unknown>;
}

export class NodeLimits {
  /** Pruefen und Ausfuehren nacheinander: zwei gleichzeitige Auftraege duerfen das Budget nicht gemeinsam ueberziehen. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly o: LimitsOptions) {}

  get(): ClusterLimits {
    return this.o.registry.getSetting<ClusterLimits>(LIMITS_SETTING) ?? NOTHING;
  }
  set(limits: ClusterLimits): ClusterLimits {
    const clean: ClusterLimits = { eggs: limits.eggs === '*' ? '*' : [...new Set(limits.eggs)], maxRamMb: limits.maxRamMb, maxCpuPercent: limits.maxCpuPercent, ...(limits.maxDiskMb !== undefined ? { maxDiskMb: limits.maxDiskMb } : {}), ...(limits.allowManage ? { allowManage: true } : {}), ...(limits.allowUpdate ? { allowUpdate: true } : {}), ...(limits.allowRouter ? { allowRouter: true } : {}) };
    this.o.registry.setSetting(LIMITS_SETTING, clean);
    this.o.registry.audit('cluster.limits_update', null, 'standalone', { eggs: clean.eggs === '*' ? '*' : clean.eggs.length, maxRamMb: clean.maxRamMb, maxCpuPercent: clean.maxCpuPercent, allowManage: clean.allowManage === true, allowUpdate: clean.allowUpdate === true, allowRouter: clean.allowRouter === true });
    return clean;
  }
  /** Cluster verlassen: nichts ist mehr erlaubt, die angelegten Server gehoeren wieder allein dem Besitzer. */
  clear(): void {
    this.o.registry.deleteSetting(LIMITS_SETTING);
    this.o.registry.deleteSetting(SERVERS_SETTING);
    this.o.registry.deleteSetting(SHARED_SETTING);
  }

  /** Darf der Master diesen Server sehen und steuern? */
  visible(serverId: string): boolean {
    return (clusterServerIds(this.o.registry).includes(serverId) || this.shared(serverId)) && this.o.registry.get(serverId) !== undefined;
  }

  /** Vom Besitzer freigegeben (nicht vom Hauptrechner angelegt). */
  shared(serverId: string): boolean {
    return sharedServerIds(this.o.registry).includes(serverId) && !clusterServerIds(this.o.registry).includes(serverId);
  }

  /** Stand aller Server fuer die Auswahl am Zusatzrechner. */
  shareList(): Array<{ id: string; name: string; shared: boolean; fromMain: boolean }> {
    const main = clusterServerIds(this.o.registry);
    return this.o.registry.list().map((c) => ({ id: c.id, name: c.name, shared: this.shared(c.id), fromMain: main.includes(c.id) }));
  }

  share(serverId: string, on: boolean): boolean {
    if (!this.o.registry.get(serverId) || clusterServerIds(this.o.registry).includes(serverId)) return false;
    const others = sharedServerIds(this.o.registry).filter((x) => x !== serverId);
    this.o.registry.setSetting(SHARED_SETTING, on ? [...others, serverId] : others);
    this.o.registry.audit(on ? 'cluster.server_shared' : 'cluster.server_unshared', serverId, 'standalone', {});
    return true;
  }

  private async running(): Promise<Set<string>> {
    return new Set((await this.o.driver.listServers()).filter((s) => s.status !== 'offline' && s.status !== 'error').map((s) => s.id));
  }
  private sum(ids: string[]): { ramMb: number; cpuPercent: number } {
    const configs = ids.map((id) => this.o.registry.get(id)).filter((c) => c !== undefined);
    return { ramMb: configs.reduce((n, c) => n + (c.maxMemoryMb ?? 2048), 0), cpuPercent: configs.reduce((n, c) => n + (c.maxCpuPercent ?? 100), 0) };
  }

  /** Belegung durch die Server des Clusters (angelegt = reserviert). */
  usage(): { ramMb: number; cpuPercent: number; diskMb: number; servers: number } {
    const ids = clusterServerIds(this.o.registry).filter((id) => this.o.registry.get(id) !== undefined);
    // Speicher: zugeteilt wie beim Arbeitsspeicher, nicht gemessen
    const diskMb = ids.reduce((n, id) => n + (getServerMeta(this.o.registry, id).diskMb ?? 10240), 0);
    return { ...this.sum(ids), diskMb, servers: ids.length };
  }

  /** Zuteilung und Messwerte eines Servers fuer die Kachel am Hauptrechner. */
  private async serverUsage(id: string): Promise<Record<string, number | string>> {
    const c = this.o.registry.get(id)!;
    const out: Record<string, number | string> = { ramMb: c.maxMemoryMb ?? 2048, cpuPercent: c.maxCpuPercent ?? 100, diskMb: getServerMeta(this.o.registry, id).diskMb ?? 10240 };
    const disk = c.workingDir ? dirSizes.get(c.workingDir) : null;
    if (disk) out.diskUsedMb = disk.mb;
    // Nur laufende Server lassen sich messen
    const live = await this.o.driver.getServerStats(id).catch(() => null);
    if (live?.status === 'running') {
      out.memMb = live.memoryMb;
      out.cpu = live.cpuPercent;
      if (live.startedAt) out.startedAt = live.startedAt;
    }
    return out;
  }

  private allows(eggId: string): boolean {
    const { eggs } = this.get();
    return eggs === '*' || eggs.includes(eggId);
  }

  private exclusive<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }

  /** Einziger Weg eines Auftrags aus dem Tunnel in den eigenen Core. Die Allowlist hat vorher schon geprueft. */
  async handle(request: InjectRequest, inject: Inject): Promise<Response> {
    const path = normalizeRequestPath(request.url);
    const method = request.method.toUpperCase();

    if (method === 'GET' && path === '/core/v1/info') return this.info(request, inject);
    if (method === 'GET' && path === '/core/v1/servers') {
      const res = await inject(request);
      if (res.status !== 200) return res;
      const body = JSON.parse(res.body) as { servers?: Array<{ id: string }> };
      const shown = (body.servers ?? []).filter((s) => this.visible(s.id));
      return json(200, { ...body, servers: await Promise.all(shown.map(async (s) => ({ ...s, usage: await this.serverUsage(s.id), ...(this.shared(s.id) ? { shared: true } : {}) }))) });
    }
    if (path === '/core/v1/update' && (method === 'GET' || method === 'POST')) return this.update(method, request);
    if (method === 'POST' && path === '/core/v1/relay') return this.relay(request);
    if (method === 'POST' && path === '/core/v1/transfer') return this.startTransfer(request);
    const managed = /^\/core\/v1\/servers\/([^/]+)\/manage\/(.+)$/.exec(path);
    if (managed) return this.manage(managed[1]!, managed[2]!, request, inject);
    if (method === 'POST' && path === '/core/v1/servers/from-egg') return this.exclusive(() => this.create(request, inject));

    // Loeschen: nur eigene Server des Clusters, und nie mit ?force=true (laufende erst stoppen)
    const gone = method === 'DELETE' ? /^\/core\/v1\/servers\/([^/]+)$/.exec(path) : null;
    if (gone) {
      if (!this.visible(gone[1]!)) return refuse('Server nicht gefunden', 'not_found', 404);
      if (this.shared(gone[1]!)) return refuse('Dieser Server gehört dem Zusatzrechner und lässt sich nur dort löschen.', 'shared_server');
      return this.exclusive(() => inject({ ...request, url: path }));
    }

    const match = /^\/core\/v1\/servers\/([^/]+)\/(start|stop|kill|stats|logs|command)$/.exec(path);
    if (!match) return refuse('Dieser Aufruf ist über den Cluster nicht möglich.', 'tunnel_forbidden');
    const [, id, action] = match as unknown as [string, string, string];
    // Fremde Server gibt es fuer den Master nicht - dieselbe Antwort wie bei einer unbekannten ID
    if (!this.visible(id)) return refuse('Server nicht gefunden', 'not_found', 404);
    // Eigene Server des Besitzers: sein Rechner, seine Grenzen
    if (action !== 'start' || this.shared(id)) return inject(request);
    return this.exclusive(() => this.start(id, request, inject));
  }

  /** Was dieser Rechner gerade hergibt - nur durch den Tunnel, nicht in der ohne Anmeldung lesbaren Auskunft. */
  private async info(request: InjectRequest, inject: Inject): Promise<Response> {
    const res = await inject(request);
    if (res.status !== 200) return res;
    const limits = this.get();
    const used = this.usage();
    const offer = {
      eggs: (await this.o.loadEggs()).map((e) => e.id).filter((id) => this.allows(id)),
      freeRamMb: Math.max(0, limits.maxRamMb - used.ramMb),
      freeCpuPercent: Math.max(0, limits.maxCpuPercent - used.cpuPercent),
      freeDiskMb: limits.maxDiskMb === undefined ? null : Math.max(0, limits.maxDiskMb - used.diskMb),
      canEnforce: this.o.canEnforce(),
      manage: limits.allowManage === true,
      update: limits.allowUpdate === true,
    };
    return json(200, { ...(JSON.parse(res.body) as Record<string, unknown>), offer });
  }

  /**
   * Core-Update auf Anstoss des Hauptrechners. Er bestimmt nur das OB und die hoechste Version: geladen und geprueft
   * wird das offizielle Release hier selbst.
   */
  private async update(method: string, request: InjectRequest): Promise<Response> {
    if (this.get().allowUpdate !== true) return refuse('Dieser Rechner erlaubt dem Hauptrechner keine Updates.', 'update_not_allowed');
    const updater = this.o.updater?.();
    if (!updater) return refuse('Dieser Rechner kann sich nicht selbst aktualisieren.', 'not_supported');
    if (method === 'GET') {
      const s = await updater.status();
      return json(200, { current: s.current, state: s.state, message: s.message });
    }
    let body: { version?: unknown; force?: unknown };
    try {
      body = JSON.parse(request.body ?? '') as typeof body;
    } catch {
      return refuse('Ungültige Anfrage.', 'invalid_request', 400);
    }
    if (typeof body?.version !== 'string' || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(body.version)) return refuse('Ungültige Anfrage.', 'invalid_request', 400);
    const s = await updater.status(true);
    if (!s.supported) return refuse(s.reason ?? 'Update hier nicht möglich.', 'not_supported');
    if (s.state === 'downloading' || s.state === 'installing') return refuse('Ein Update läuft bereits.', 'update_running');
    if (!s.updateAvailable || !s.latest) return refuse('Dieser Rechner ist schon aktuell.', 'no_update');
    if (compareVersions(s.latest.version, body.version) > 0) return refuse(`Es gibt schon ${s.latest.version}: bitte zuerst den Hauptrechner aktualisieren.`, 'main_outdated');
    // Der Neustart beendet unter Windows laufende Server - auch die des Besitzers
    const running = (await this.running()).size;
    if (running > 0 && body.force !== true) return refuse(`Auf diesem Rechner laufen noch ${running} Server.`, 'servers_running');
    this.o.registry.audit('cluster.update_requested', null, 'standalone', { from: s.current, to: s.latest.version, running });
    // Nicht abwarten: der Download dauert laenger als ein Auftrag im Tunnel; Fehler stehen im Update-Status
    void updater.install().catch(() => {});
    return json(202, { started: true, version: s.latest.version });
  }

  /** Spielerverbindung: nur zu eigenen Servern des Clusters und nur zu deren Ports. */
  private async relay(request: InjectRequest): Promise<Response> {
    let body: { ticket?: unknown; serverId?: unknown; port?: unknown; protocol?: unknown };
    try {
      body = JSON.parse(request.body ?? '') as typeof body;
    } catch {
      return refuse('Ungültige Anfrage.', 'invalid_request', 400);
    }
    const { ticket, serverId, port, protocol } = body ?? {};
    if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(ticket) || typeof serverId !== 'string' || (protocol !== 'tcp' && protocol !== 'udp')) return refuse('Ungültige Anfrage.', 'invalid_request', 400);
    if (!this.visible(serverId)) return refuse('Server nicht gefunden', 'not_found', 404);
    if (!publicPorts(this.o.registry.get(serverId)!.ports).some((p) => p.port === port && p.protocol === protocol)) return refuse('Dieser Port wird nicht freigegeben.', 'invalid_port');
    if (!this.o.relay) return refuse('Spielerverkehr ist hier nicht möglich.', 'relay_unavailable');
    try {
      await this.o.relay({ ticket, port: port as number, protocol });
    } catch (err) {
      return refuse((err as Error).message, 'relay_failed');
    }
    return json(200, { ok: true });
  }

  /** `write`: legt an, aendert oder loescht etwas (Dateien, Backups, Einstellungen) - nicht nur Lesen. */
  private mayManage(serverId: string, write: boolean): Response | null {
    if (!this.visible(serverId)) return refuse('Server nicht gefunden', 'not_found', 404);
    if (this.get().allowManage === true) return null;
    // Ohne eingeschaltete Verwaltung erlaubt die Freigabe eines eigenen Servers nur das Lesen (Dateien, Backups,
    // Startvariablen, auch zum Herunterladen) - Schreiben, Loeschen und Wiederherstellen bleibt an "nexuscore freigabe --verwaltung an" gebunden.
    if (!write && this.shared(serverId)) return null;
    return refuse('Die Verwaltung ist auf diesem Zusatzrechner nicht freigegeben (dort: nexuscore freigabe --verwaltung an).', 'manage_off');
  }

  private async manage(serverId: string, sub: string, request: InjectRequest, inject: Inject): Promise<Response> {
    const denied = this.mayManage(serverId, request.method.toUpperCase() !== 'GET');
    if (denied) return denied;
    const target = manageTarget(serverId, request.method.toUpperCase(), sub, request.url.split('?')[1] ?? '', request.body);
    if (!target) return refuse('Dieser Aufruf ist über den Cluster nicht möglich.', 'tunnel_forbidden');
    const run = async (): Promise<Response> => {
      const res = await inject({ ...request, url: target.url, body: target.body, headers: target.body === null ? {} : { 'content-type': 'application/json' } });
      // 401/403 wuerde der Hauptrechner als abgelehntes Token deuten
      if (res.status === 401 || res.status === 403) return { ...res, status: 409 };
      // Eine Antwort passt nur begrenzt in einen Rahmen des Tunnels
      if (Buffer.byteLength(JSON.stringify(res.body)) > 900_000) return refuse('Zu groß für die Anzeige über den Verbund – bitte die Datei herunterladen.', 'too_large');
      return res;
    };
    // Umbenennen: dieselbe Regel wie beim Anlegen (der Name landet in Konfigurationen und Umgebung)
    if (sub === 'general') {
      const { name, routerPorts } = JSON.parse(target.body ?? '{}') as { name?: unknown; routerPorts?: unknown };
      if (routerPorts !== undefined && routerPorts !== false && this.get().allowRouter !== true) return refuse('Dieser Zusatzrechner erlaubt das Freigeben von Ports am Router nicht (dort: nexuscore freigabe --router an).', 'router_off');
      if (name !== undefined && (typeof name !== 'string' || !SERVER_NAME.test(name))) return refuse('Name: Buchstaben, Ziffern, Leerzeichen, . _ -', 'invalid_request', 400);
    }
    const verb = request.method.toUpperCase();
    if ((sub === 'files/content' && verb === 'PUT') || (sub === 'backups' && verb === 'POST')) {
      const full = this.shared(serverId) ? null : await this.diskFull();
      if (full) return full;
    }
    if (target.resources && this.shared(serverId)) return refuse('Grenzen eines freigegebenen Servers stellt man am Zusatzrechner ein.', 'shared_server');
    if (target.resources) return this.exclusive(async () => this.checkResources(serverId, target.body) ?? run());
    if (!target.slow) return run();
    const done = run();
    done.catch(() => {});
    const later = new Promise<Response>((resolve) => setTimeout(() => resolve(json(202, { ok: true, running: true })), 5000).unref());
    return Promise.race([done, later]);
  }

  /** Belegter Speicher der Server des Clusters samt ihrer Backups, frisch gemessen (in MB). */
  private async diskTaken(): Promise<number> {
    let mb = 0;
    for (const id of clusterServerIds(this.o.registry)) {
      const dir = this.o.registry.get(id)?.workingDir;
      if (dir) {
        await dirSizes.measure(dir);
        mb += dirSizes.get(dir)?.mb ?? 0;
      }
      mb += Math.round(this.o.registry.listBackups(id).reduce((n, b) => n + b.bytes, 0) / (1024 * 1024));
    }
    return mb;
  }

  /** Belegen die Server des Clusters schon alles Freigegebene, wird nichts mehr geschrieben. */
  private async diskFull(): Promise<Response | null> {
    const max = this.get().maxDiskMb;
    if (max === undefined) return null;
    const taken = await this.diskTaken();
    return taken >= max ? refuse(`Die Server des Clusters belegen schon den freigegebenen Speicherplatz (${taken} von ${max} MB).`, 'budget_disk') : null;
  }

  /** Neue Grenzen eines Servers duerfen zusammen mit den anderen das Budget nicht ueberziehen. */
  private checkResources(serverId: string, body: string | null): Response | null {
    const wanted = JSON.parse(body ?? '{}') as Record<string, unknown>;
    const limits = this.get();
    const config = this.o.registry.get(serverId)!;
    const meta = getServerMeta(this.o.registry, serverId);
    const ram = wanted.ramMb ?? config.maxMemoryMb ?? 2048;
    const cpu = wanted.cpuPercent ?? config.maxCpuPercent ?? 100;
    const disk = wanted.diskMb ?? meta.diskMb ?? 10240;
    if (!isInt(ram, 64) || !isInt(cpu, 1) || !isInt(disk, 64)) return refuse('Ungültige Werte.', 'invalid_request', 400);
    const used = this.usage();
    if (used.ramMb - (config.maxMemoryMb ?? 2048) + ram > limits.maxRamMb) return refuse(`Arbeitsspeicher-Grenze dieses Rechners erreicht (${limits.maxRamMb} MB).`, 'budget_ram');
    if (used.cpuPercent - (config.maxCpuPercent ?? 100) + cpu > limits.maxCpuPercent) return refuse(`CPU-Grenze dieses Rechners erreicht (${limits.maxCpuPercent} %).`, 'budget_cpu');
    if (limits.maxDiskMb !== undefined && used.diskMb - (meta.diskMb ?? 10240) + disk > limits.maxDiskMb) return refuse(`Speicherplatz-Grenze dieses Rechners erreicht (${limits.maxDiskMb} MB).`, 'budget_disk');
    return null;
  }

  /** Datei herunterladen, Backup herunterladen oder hochladen. */
  private async startTransfer(request: InjectRequest): Promise<Response> {
    let body: { ticket?: unknown; serverId?: unknown; kind?: unknown; path?: unknown; backupId?: unknown; filename?: unknown };
    try {
      body = JSON.parse(request.body ?? '') as typeof body;
    } catch {
      return refuse('Ungültige Anfrage.', 'invalid_request', 400);
    }
    const { ticket, serverId, kind, path, backupId, filename } = body ?? {};
    if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(ticket) || typeof serverId !== 'string') return refuse('Ungültige Anfrage.', 'invalid_request', 400);
    const denied = this.mayManage(serverId, kind === 'upload');
    if (denied) return denied;
    const base = `/api/v1/servers/${encodeURIComponent(serverId)}`;
    if (path !== undefined && (typeof path !== 'string' || path.length > 1000)) return refuse('Der Pfad ist zu lang.', 'invalid_request', 400);
    const dir = typeof path === 'string' ? path : '';
    if (kind === 'upload') {
      const full = await this.diskFull();
      if (full) return full;
    }
    let job: TransferJob | null = null;
    if (kind === 'file' && dir) job = { ticket, direction: 'download', url: `${base}/files/download?path=${encodeURIComponent(dir)}` };
    else if (kind === 'backup' && typeof backupId === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(backupId)) job = { ticket, direction: 'download', url: `${base}/backups/${backupId}/download` };
    else if (kind === 'upload' && typeof filename === 'string' && /^[^"\\/\r\n\0]{1,255}$/.test(filename)) job = { ticket, direction: 'upload', url: `${base}/files/upload?path=${encodeURIComponent(dir)}`, filename };
    if (!job || !this.o.transfer) return refuse('Ungültige Anfrage.', 'invalid_request', 400);
    try {
      await this.o.transfer(job);
    } catch (err) {
      return refuse((err as Error).message, 'transfer_failed');
    }
    return json(200, { ok: true });
  }

  private async start(id: string, request: InjectRequest, inject: Inject): Promise<Response> {
    const config = this.o.registry.get(id)!;
    const limits = this.get();
    if (!this.allows(config.game ?? '')) return refuse('Dieses Spiel ist auf diesem Rechner für den Cluster nicht mehr erlaubt.', 'egg_not_allowed');
    if (!this.o.canEnforce()) return refuse('Dieser Rechner kann Speicher und CPU nicht begrenzen und startet deshalb keine Server für den Cluster.', 'limits_unavailable');
    const running = await this.running();
    const used = this.sum([...clusterServerIds(this.o.registry).filter((x) => x !== id && running.has(x)), id]);
    if (used.ramMb > limits.maxRamMb) return refuse(`Arbeitsspeicher-Grenze dieses Rechners erreicht (${limits.maxRamMb} MB).`, 'budget_ram');
    if (used.cpuPercent > limits.maxCpuPercent) return refuse(`CPU-Grenze dieses Rechners erreicht (${limits.maxCpuPercent} %).`, 'budget_cpu');
    if (limits.maxDiskMb !== undefined) {
      const taken = await this.diskTaken();
      if (taken > limits.maxDiskMb) return refuse(`Die Server des Clusters belegen mehr Speicherplatz als freigegeben (${taken} von ${limits.maxDiskMb} MB).`, 'budget_disk');
    }
    return inject(request);
  }

  private async create(request: InjectRequest, inject: Inject): Promise<Response> {
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(request.body ?? '') as Record<string, unknown>;
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('kein Objekt');
    } catch {
      return refuse('Ungültige Anfrage.', 'invalid_request', 400);
    }
    const { name, eggId, variables, imageKey } = body;
    const ramMb = body.ramMb ?? 2048;
    const cpuPercent = body.cpuPercent ?? 100;
    if (typeof name !== 'string' || !SERVER_NAME.test(name) || typeof eggId !== 'string') return refuse('Name (Buchstaben, Ziffern, Leerzeichen, . _ -) und Spiel sind erforderlich.', 'invalid_request', 400);
    if (!isInt(ramMb, 64) || !isInt(cpuPercent, 1)) return refuse('Arbeitsspeicher (ab 64 MB) und CPU (ab 1 %) müssen ganze Zahlen sein.', 'invalid_request', 400);
    const diskMb = body.diskMb ?? 10240;
    if (!isInt(diskMb, 64)) return refuse('Der Speicherplatz muss eine ganze Zahl in MB sein.', 'invalid_request', 400);
    if (body.steamAccountId || body.importFile) return refuse('Steam-Konten und Dateien dieses Rechners stehen dem Cluster nicht zur Verfügung.', 'not_offered');

    const egg = (await this.o.loadEggs()).find((e) => e.id === eggId);
    if (!egg || !this.allows(eggId)) return refuse('Dieses Spiel ist auf diesem Rechner für den Cluster nicht erlaubt.', 'egg_not_allowed');
    if (!this.o.canEnforce()) return refuse('Dieser Rechner kann Speicher und CPU nicht begrenzen und nimmt deshalb keine Server vom Cluster an.', 'limits_unavailable');

    const limits = this.get();
    const used = this.usage();
    if (used.ramMb + ramMb > limits.maxRamMb) return refuse(`Arbeitsspeicher-Grenze dieses Rechners erreicht (frei: ${Math.max(0, limits.maxRamMb - used.ramMb)} MB).`, 'budget_ram');
    if (used.cpuPercent + cpuPercent > limits.maxCpuPercent) return refuse(`CPU-Grenze dieses Rechners erreicht (frei: ${Math.max(0, limits.maxCpuPercent - used.cpuPercent)} %).`, 'budget_cpu');

    if (limits.maxDiskMb !== undefined && used.diskMb + diskMb > limits.maxDiskMb) return refuse(`Speicherplatz-Grenze dieses Rechners erreicht (frei: ${Math.max(0, limits.maxDiskMb - used.diskMb)} MB).`, 'budget_disk');

    // Nur die Variablen, die das Spiel fuer Spieler vorsieht - wie bei einem Benutzer ohne Verwalterrechte
    const defs = egg.raw.variables ?? [];
    const open = new Set(defs.filter(isUserVariable).map((d) => d.env_variable));
    const given = variables && typeof variables === 'object' && !Array.isArray(variables) ? Object.entries(variables as Record<string, unknown>) : [];
    const picked = Object.fromEntries(given.filter(([k, v]) => open.has(k) && ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [k, String(v)]));
    const checked = validateVariables(defs, { ...Object.fromEntries(defs.map((d) => [d.env_variable, initialValue(d)])), ...picked });
    if (checked.errors.length > 0) return refuse('Ungültige Werte für das Spiel.', 'invalid_variables', 400);

    const before = new Set(this.o.registry.list().map((c) => c.id));
    const res = await inject({
      ...request,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, eggId, ramMb, cpuPercent, diskMb, variables: checked.values, ...(typeof imageKey === 'string' ? { imageKey } : {}) }),
    });
    // Auch wenn das Anlegen mittendrin scheitert: ein dabei entstandener Server zaehlt zum Cluster (Budget, loeschbar)
    const created =
      res.status >= 200 && res.status < 300
        ? [(JSON.parse(res.body) as { server?: { id?: string } }).server?.id].filter((x): x is string => Boolean(x))
        : this.o.registry.list().filter((c) => !before.has(c.id) && c.name === name).map((c) => c.id);
    if (created.length > 0) this.o.registry.setSetting(SERVERS_SETTING, [...clusterServerIds(this.o.registry).filter((x) => !created.includes(x)), ...created]);
    return res;
  }
}
