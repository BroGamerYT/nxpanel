import { cleanJoinCode } from '../games/join-code.js';
import { isRouterState, type RouterState } from '../system/router-ports.js';
import { isIP } from 'node:net';
import { isPrivateIp } from '../http/client-ip.js';
import crypto from 'node:crypto';
import type { ServerRegistry } from '../store/registry.js';
import type { SecretStore } from '../store/secrets.js';

/**
 * Gekoppelte Cores. Jeder Core laeuft allein, solange nichts gekoppelt ist. Wird ein anderer Core gekoppelt, kann dieser
 * Core dort nur: Status und Auslastung abfragen, Server anzeigen, anlegen, starten, stoppen und beenden. Dateien, Konsole
 * und Backups bleiben auf dem jeweiligen Rechner (dort in dessen eigener Oberflaeche).
 *
 * Die Kopplung braucht die Adresse und das Token des anderen Cores (NEXUSCORE_TOKEN dort); das Token liegt im
 * verschluesselten Speicher und geht nie in eine Antwort oder ins Protokoll.
 */

export class HostError extends Error {
  constructor(message: string, readonly statusCode = 400, readonly code = 'host_error') {
    super(message);
    this.name = 'HostError';
  }
}

export type HostStatus = 'online' | 'offline' | 'unreachable' | 'unknown';
export type HostFetch = (url: string, init?: RequestInit) => Promise<Response>;
export type PowerAction = 'start' | 'stop' | 'kill';

/** Was RemoteHosts vom Tunnel braucht (der TunnelHub erfuellt das). */
export interface TunnelLink {
  request(nodeId: string, req: { method: string; url: string; headers?: Record<string, string>; body?: string | null }): Promise<{ status: number; headers: Record<string, string>; body: string }>;
  isOnline(nodeId: string): boolean;
  list(): Array<{ nodeId: string; coreVersion: string; connectedAt: string; lastSeenAt: string; rttMs: number | null }>;
  openStream(nodeId: string, kind: string, params: Record<string, unknown>, handlers: { onData: (data: Buffer, ack: () => void) => void; onClose: (reason: string) => void }): { close(): void } | null;
}
const TUNNEL_PREFIX = 'tunnel://';
const NODE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Was ein Cluster-Knoten gerade hergibt. */
export interface NodeOffer {
  eggs: string[];
  freeRamMb: number;
  freeCpuPercent: number;
  /** null oder fehlend: keine Grenze */
  freeDiskMb?: number | null;
  canEnforce: boolean;
  /** true: der Knoten laesst sich vom Hauptrechner aus aktualisieren. */
  update?: boolean;
}

export interface HostRowView {
  /** Nur bei Tunnel-Knoten ab 0.3.58. */
  offer: NodeOffer | null;
  id: string;
  name: string;
  type: 'local' | 'core' | 'tunnel';
  address: string | null;
  runtime: string;
  status: HostStatus;
  certFingerprint: string | null;
  lastSeenAt: string | null;
  ramTotalMb: number;
  ramUsedMb: number;
  diskTotalMb: number;
  diskUsedMb: number;
  cpuPercent: number;
  servers: number;
}

interface Rec {
  id: string;
  name: string;
  address: string;
  runtime: string;
  status: HostStatus;
  lastSeenAt: string | null;
  ramTotalMb: number;
  ramUsedMb: number;
  diskTotalMb: number;
  diskUsedMb: number;
  cpuPercent: number;
  servers: number;
  createdAt: string;
  offer?: NodeOffer | null;
  /** `tunnel`: der Knoten hat sich selbst mit diesem Core verbunden (keine Adresse, kein Token). */
  kind?: 'tunnel';
}

export interface RemoteServer {
  id: string;
  name: string;
  game: string;
  status: string;
  /** Ports auf dem anderen Rechner (ab 0.3.58). */
  ports?: import('../tunnel/public-ports.js').PublicPort[];
  /** Zuteilung und Messwerte (Knoten ab 0.3.61). */
  usage?: ServerUsage;
  /** Kennung, ueber die Spieler beitreten; `null` = Spiel nutzt eine, sie ist aber gerade nicht bekannt. */
  joinCode?: string | null;
  /** Der Zusatzrechner gibt die Ports an seinem Router selbst frei: Stand, `waiting` = noch keiner. */
  router?: RouterState | 'waiting';
  /** Eigener Server des Zusatzrechners, von dort freigegeben. */
  shared?: boolean;
}

export interface ServerUsage { ramMb?: number; cpuPercent?: number; diskMb?: number; diskUsedMb?: number; memMb?: number; cpu?: number; startedAt?: string }

/** Angaben eines Knotens sind nicht vertrauenswuerdig: nur endliche, nicht negative Zahlen und ein Zeitstempel. */
const SAFE_ID = /^(?!\.+$)[A-Za-z0-9_.-]{1,100}$/;

function cleanUsage(raw: unknown): ServerUsage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const given = raw as Record<string, unknown>;
  const out: ServerUsage = {};
  for (const key of ['ramMb', 'cpuPercent', 'diskMb', 'diskUsedMb', 'memMb', 'cpu'] as const) {
    const v = given[key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[key] = v;
  }
  if (typeof given.startedAt === 'string' && !Number.isNaN(Date.parse(given.startedAt))) out.startedAt = given.startedAt.slice(0, 40);
  return out;
}

interface Info {
  host?: { name?: string; runtime?: string };
  metrics?: { cpuUsagePercent?: number; totalMemoryMb?: number; usedMemoryMb?: number; diskTotalGb?: number; diskFreeGb?: number };
  core?: { tokenFingerprint?: string };
  offer?: NodeOffer;
}

const SETTING = 'hosts.list';
const secretName = (id: string): string => `host.${id}.token`;
const TIMEOUT_MS = 8_000;

export const fingerprintOf = (token: string): string => crypto.createHash('sha256').update(token, 'utf8').digest('hex').slice(0, 12);

/** Adresse eines Cores: nur http(s), ohne Zugangsdaten und Pfad. */
export function normalizeAddress(address: string): string {
  let u: URL;
  try {
    u = new URL(address.trim());
  } catch {
    throw new HostError('Adresse muss eine URL sein, z. B. http://192.168.1.50:8443', 400, 'invalid_address');
  }
  if (!/^https?:$/.test(u.protocol)) throw new HostError('Die Adresse muss mit http:// oder https:// beginnen.', 400, 'invalid_address');
  if (u.username || u.password) throw new HostError('Zugangsdaten gehören nicht in die Adresse - das Token wird getrennt eingetragen.', 400, 'invalid_address');
  if ((u.pathname !== '/' && u.pathname !== '') || u.search || u.hash) throw new HostError('Die Adresse besteht nur aus Rechner und Port, z. B. http://192.168.1.50:8443', 400, 'invalid_address');
  if (u.protocol === 'http:' && !isLocalName(u.hostname)) {
    throw new HostError('Über das Internet nur mit https:// - mit http:// ginge das Zugriffstoken im Klartext.', 400, 'insecure_address');
  }
  return u.origin;
}

/** Eigenes Netz, VPN (auch Tailscale 100.64/10) oder ein Name ohne Domain. */
function isLocalName(hostname: string): boolean {
  const name = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isIP(name)) return isPrivateIp(name) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(name);
  return !name.includes('.') || /\.(local|lan|home|internal|localhost|test|ts\.net|fritz\.box|home\.arpa)$/.test(name);
}

/** Knoten-IDs, die als Tunnel-Host eingetragen sind. */
export function tunnelHostIds(registry: ServerRegistry): Set<string> {
  const list = registry.getSetting<Rec[]>(SETTING) ?? [];
  return new Set(list.filter((r) => r.kind === 'tunnel').map((r) => r.address.slice(TUNNEL_PREFIX.length)));
}

/** Widerrufener Knoten: sein Host-Eintrag waere nur noch tot. */
export function removeTunnelHost(registry: ServerRegistry, nodeId: string): void {
  const list = registry.getSetting<Rec[]>(SETTING) ?? [];
  const next = list.filter((r) => !(r.kind === 'tunnel' && r.address === `${TUNNEL_PREFIX}${nodeId}`));
  if (next.length !== list.length) registry.setSetting(SETTING, next);
}

export class RemoteHosts {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly registry: ServerRegistry,
    private readonly secrets: SecretStore,
    private readonly io: { fetch?: HostFetch; tunnel?: TunnelLink; ownFingerprint?: () => string } = {},
  ) {}

  private get http(): HostFetch {
    const direct: HostFetch = this.io.fetch ?? ((url, init) => fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS) }));
    const tunnel = this.io.tunnel;
    // Knoten im Tunnel: die Anfrage geht als REQ durch den Tunnel, nicht ins Netz
    return async (url, init) => {
      if (!url.startsWith(TUNNEL_PREFIX)) return direct(url, init);
      if (!tunnel) throw new Error('Der Tunnel ist nicht eingeschaltet.');
      const rest = url.slice(TUNNEL_PREFIX.length);
      const slash = rest.indexOf('/');
      const nodeId = slash < 0 ? rest : rest.slice(0, slash);
      const headers: Record<string, string> = {};
      const ct = new Headers(init?.headers).get('content-type');
      if (ct) headers['content-type'] = ct;
      const res = await tunnel.request(nodeId, { method: init?.method ?? 'GET', url: slash < 0 ? '/' : rest.slice(slash), headers, body: typeof init?.body === 'string' ? init.body : null });
      const status = res.status >= 200 && res.status <= 599 ? res.status : 502;
      return new Response(res.body === '' || [204, 205, 304].includes(status) ? null : res.body, { status, headers: res.headers });
    };
  }

  private all(): Rec[] {
    return this.registry.getSetting<Rec[]>(SETTING) ?? [];
  }
  private put(list: Rec[]): void {
    this.registry.setSetting(SETTING, list);
  }
  private view(r: Rec): HostRowView {
    return { id: r.id, name: r.name, type: r.kind === 'tunnel' ? 'tunnel' : 'core', address: r.address, runtime: r.runtime, status: r.status, offer: r.offer ?? null, certFingerprint: null, lastSeenAt: r.lastSeenAt, ramTotalMb: r.ramTotalMb, ramUsedMb: r.ramUsedMb, diskTotalMb: r.diskTotalMb, diskUsedMb: r.diskUsedMb, cpuPercent: r.cpuPercent, servers: r.servers };
  }
  /** Die Knoten-ID eines Tunnel-Rechners, sonst null. */
  nodeIdOf(id: string): string | null {
    const r = this.require(id);
    return r.kind === 'tunnel' ? r.address.slice(TUNNEL_PREFIX.length) : null;
  }
  private require(id: string): Rec {
    const r = this.all().find((x) => x.id === id);
    if (!r) throw new HostError('Host nicht gefunden', 404, 'not_found');
    return r;
  }
  private tokenOf(id: string): string {
    // Tunnel-Knoten: der Knoten meldet sich dem Core gegenueber selbst an und setzt seine Anmeldung selbst
    if (this.all().find((x) => x.id === id)?.kind === 'tunnel') return '';
    const t = this.secrets.status(secretName(id)) === 'ok' ? this.secrets.get(secretName(id)) : null;
    if (!t) throw new HostError('Das Token dieses Hosts ist nicht lesbar - bitte neu eintragen.', 400, 'token_unreadable');
    return t;
  }

  list(): HostRowView[] {
    return this.all().map((r) => this.view(r));
  }
  has(id: string): boolean {
    return this.all().some((r) => r.id === id);
  }

  // ----------------------------------------------------------- Zugriff auf den anderen Core

  private async request<T>(address: string, token: string | null, path: string, init: { method?: string; body?: unknown; keepStatus?: boolean } = {}): Promise<T> {
    let res: Response;
    try {
      res = await this.http(`${address}${path}`, {
        method: init.method ?? 'GET',
        headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}) },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      });
    } catch (err) {
      throw new HostError(`Der Core ist nicht erreichbar (${err instanceof Error ? err.message : String(err)})`, 502, 'unreachable');
    }
    const body = (await res.json().catch(() => null)) as (T & { message?: string; error?: string; code?: string }) | null;
    if (res.status === 403 && body?.code === 'node_mode') throw new HostError('Dieser Core läuft im Knoten-Modus und nimmt diesen Aufruf nicht an.', 400, 'node_mode');
    if (res.status === 403 && body?.code === 'tunnel_forbidden') throw new HostError('Der Core auf dem anderen Rechner ist zu alt dafür – dort erst aktualisieren.', 409, 'node_outdated');
    if (res.status === 401 || res.status === 403) throw new HostError('Der Core lehnt das Token ab', 400, 'token_rejected');
    // Verwaltungsauftraege: Meldung und Status des anderen Cores unveraendert weitergeben
    if (!res.ok && init.keepStatus && res.status < 500) throw new HostError(body?.message ?? body?.error ?? `Fehler ${res.status}`, res.status, body?.code ?? 'remote_error');
    if (!res.ok) throw new HostError(`Der Core antwortet mit ${res.status}${body?.message || body?.error ? `: ${body.message ?? body.error}` : ''}`, res.status === 404 ? 404 : res.status < 500 ? 400 : 502, 'remote_error');
    return body as T;
  }

  /** Prueft Adresse und Token gegen den echten Core und liefert dessen Angaben. */
  private async verify(address: string, token: string, pin?: string): Promise<Pick<Rec, 'runtime' | 'ramTotalMb' | 'ramUsedMb' | 'diskTotalMb' | 'diskUsedMb' | 'cpuPercent'>> {
    // Mit PIN: der andere Core nennt den Fingerabdruck seines Tokens, der muss zu dem eingegebenen passen
    if (pin) {
      const pair = await this.request<{ core?: { tokenFingerprint?: string } }>(address, null, '/core/v1/pair', { method: 'POST', body: { pin } });
      if (pair.core?.tokenFingerprint !== fingerprintOf(token)) throw new HostError('Das Token passt nicht zu diesem Core - bitte das NEXUSCORE_TOKEN des Cores eintragen.', 400, 'token_mismatch');
    }
    // Immer: ein erfolgreicher Zugriff auf eine geschuetzte Route bestaetigt das Token
    await this.request(address, token, '/core/v1/servers');
    const info = await this.request<Info>(address, token, '/core/v1/info').catch(() => ({}) as Info);
    const own = this.io.ownFingerprint?.();
    if (own && info.core?.tokenFingerprint && info.core.tokenFingerprint === own) throw new HostError('Das ist dieser Core selbst - bitte die Adresse eines anderen Rechners angeben.', 400, 'self');
    return this.metricsOf(info);
  }

  private metricsOf(info: Info): Pick<Rec, 'offer' | 'runtime' | 'ramTotalMb' | 'ramUsedMb' | 'diskTotalMb' | 'diskUsedMb' | 'cpuPercent'> {
    const m = info.metrics ?? {};
    return {
      offer: info.offer ?? null,
      runtime: info.host?.runtime ?? 'docker',
      ramTotalMb: Math.round(m.totalMemoryMb ?? 0),
      ramUsedMb: Math.round(m.usedMemoryMb ?? 0),
      diskTotalMb: Math.round((m.diskTotalGb ?? 0) * 1024),
      diskUsedMb: Math.round(((m.diskTotalGb ?? 0) - (m.diskFreeGb ?? 0)) * 1024),
      cpuPercent: Math.round((m.cpuUsagePercent ?? 0) * 100) / 100,
    };
  }

  // ------------------------------------------------------------------ Verwaltung

  async create(input: { name: string; address: string; token: string; pin?: string | undefined }): Promise<HostRowView> {
    const address = normalizeAddress(input.address);
    const list = this.all();
    if (list.some((r) => r.name.toLowerCase() === input.name.toLowerCase())) throw new HostError('Ein Host mit diesem Namen gibt es schon.', 409, 'name_taken');
    if (list.some((r) => r.address === address)) throw new HostError('Dieser Core ist schon gekoppelt.', 409, 'address_taken');
    const v = await this.verify(address, input.token, input.pin);
    const rec: Rec = { id: crypto.randomUUID(), name: input.name, address, ...v, status: 'online', lastSeenAt: new Date().toISOString(), servers: 0, createdAt: new Date().toISOString() };
    this.secrets.set(secretName(rec.id), input.token);
    this.put([...list, rec]);
    return this.view(rec);
  }

  async update(id: string, input: { name?: string | undefined; address?: string | undefined; token?: string | undefined }): Promise<HostRowView> {
    const rec = this.require(id);
    if (rec.kind === 'tunnel' && (input.address !== undefined || input.token !== undefined)) throw new HostError('Ein Tunnel-Knoten hat weder Adresse noch Token.', 400, 'tunnel_host');
    const list = this.all();
    if (input.name && list.some((r) => r.id !== id && r.name.toLowerCase() === input.name!.toLowerCase())) throw new HostError('Ein Host mit diesem Namen gibt es schon.', 409, 'name_taken');
    const address = input.address ? normalizeAddress(input.address) : rec.address;
    if (list.some((r) => r.id !== id && r.address === address)) throw new HostError('Dieser Core ist schon gekoppelt.', 409, 'address_taken');
    const token = input.token ?? this.tokenOf(id);
    let next: Rec = { ...rec, name: input.name ?? rec.name, address };
    // Adresse oder Token geaendert: erneut pruefen, ein nicht erreichbarer Host wird nicht gespeichert
    if (input.address !== undefined || input.token !== undefined) {
      next = { ...next, ...(await this.verify(address, token)), status: 'online', lastSeenAt: new Date().toISOString() };
      if (input.token) this.secrets.set(secretName(id), input.token);
    }
    this.put(list.map((r) => (r.id === id ? next : r)));
    return this.view(next);
  }

  /** Verbundenen Tunnel-Knoten als Host eintragen. Der Knoten muss gerade verbunden sein und antworten. */
  async createTunnel(input: { name: string; nodeId: string }): Promise<HostRowView> {
    if (!NODE_ID.test(input.nodeId)) throw new HostError('Ungültige Knoten-ID.', 400, 'invalid_node');
    if (!this.io.tunnel) throw new HostError('Dieser Core nimmt keine Knoten an (Knoten-Modus).', 400, 'tunnel_off');
    const address = `${TUNNEL_PREFIX}${input.nodeId}`;
    const list = this.all();
    if (list.some((r) => r.name.toLowerCase() === input.name.toLowerCase())) throw new HostError('Ein Host mit diesem Namen gibt es schon.', 409, 'name_taken');
    if (list.some((r) => r.address === address)) throw new HostError('Dieser Knoten ist schon eingetragen.', 409, 'address_taken');
    if (!this.io.tunnel.isOnline(input.nodeId)) throw new HostError('Dieser Knoten ist gerade nicht mit dem Tunnel verbunden.', 409, 'node_offline');
    await this.request(address, null, '/core/v1/servers');
    const info = await this.request<Info>(address, null, '/core/v1/info').catch(() => ({}) as Info);
    const rec: Rec = { id: crypto.randomUUID(), name: input.name, address, ...this.metricsOf(info), status: 'online', lastSeenAt: new Date().toISOString(), servers: 0, createdAt: new Date().toISOString(), kind: 'tunnel' };
    this.put([...list, rec]);
    return this.view(rec);
  }

  /** Knoten, die gerade verbunden sind, und ob sie schon als Host eingetragen sind. */
  tunnelNodes(): Array<{ nodeId: string; coreVersion: string; connectedAt: string; rttMs: number | null; linked: boolean }> {
    const linked = new Set(this.all().filter((r) => r.kind === 'tunnel').map((r) => r.address));
    return (this.io.tunnel?.list() ?? []).map((n) => ({ nodeId: n.nodeId, coreVersion: n.coreVersion, connectedAt: n.connectedAt, rttMs: n.rttMs, linked: linked.has(`${TUNNEL_PREFIX}${n.nodeId}`) }));
  }

  delete(id: string): void {
    const rec = this.require(id);
    if (rec.kind !== 'tunnel') this.secrets.delete(secretName(id));
    this.put(this.all().filter((r) => r.id !== id));
  }

  /** Status neu abfragen. Antwortet der Core nicht, gilt er als nicht erreichbar - er verschwindet nicht aus der Liste. */
  async refresh(id: string): Promise<HostRowView> {
    const rec = this.require(id);
    let next: Rec;
    try {
      const info = await this.request<Info>(rec.address, this.tokenOf(id), '/core/v1/info');
      // Ein Core, der das Token nicht mehr akzeptiert, ist nicht "online" im Sinn dieses Cores
      await this.request(rec.address, this.tokenOf(id), '/core/v1/servers');
      next = { ...rec, ...this.metricsOf(info), status: 'online', lastSeenAt: new Date().toISOString() };
    } catch {
      next = { ...rec, status: 'unreachable' };
    }
    this.put(this.all().map((r) => (r.id === id ? next : r)));
    return this.view(next);
  }

  async refreshAll(): Promise<void> {
    for (const r of this.all()) await this.refresh(r.id).catch(() => {});
  }

  start(intervalMs = 60_000): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.refreshAll(), intervalMs);
    this.timer.unref();
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // ------------------------------------------------------- Server auf dem anderen Core

  async servers(id: string): Promise<RemoteServer[]> {
    const rec = this.require(id);
    const token = this.tokenOf(id);
    type Entry = { id: string; name?: string; eggName?: string; status: string; ports?: import('../tunnel/public-ports.js').PublicPort[]; usage?: unknown; shared?: unknown; joinCode?: unknown; router?: unknown };
    // Das Kernprotokoll gilt auch im Knoten-Modus (dort ist /api/v1 gesperrt) und kennt Namen und Spiel.
    const core = await this.request<{ servers?: Entry[] }>(rec.address, token, '/core/v1/servers');
    // Die Kennungen landen in Adressen: ein Knoten darf damit nicht auf andere Server zeigen
    const safe = (s: { id: unknown }): boolean => typeof s.id === 'string' && SAFE_ID.test(s.id);
    const entries = (core.servers ?? []).filter(safe);
    let list: RemoteServer[] = entries.map((s) => ({ id: s.id, name: s.name ?? s.id, game: s.eggName ?? '', status: s.status, ...(Array.isArray(s.ports) ? { ports: s.ports } : {}), ...(cleanUsage(s.usage) ? { usage: cleanUsage(s.usage)! } : {}), ...(s.shared === true ? { shared: true } : {}), ...(s.joinCode !== undefined ? { joinCode: cleanJoinCode(s.joinCode) } : {}), ...(s.router === 'waiting' || isRouterState(s.router) ? { router: s.router } : {}) }));
    if (entries.some((s) => s.name === undefined)) {
      // Aelterer Core: sein Kernprotokoll nennt keine Namen - die Anzeige-Liste liefert sie, wenn es sie gibt
      try {
        const body = await this.request<{ servers?: Entry[] }>(rec.address, token, '/api/v1/servers');
        list = (body.servers ?? []).filter(safe).map((s) => ({ id: s.id, name: s.name ?? s.id, game: s.eggName ?? '', status: s.status, ...(Array.isArray(s.ports) ? { ports: s.ports } : {}) }));
      } catch (err) {
        if (!(err instanceof HostError)) throw err;
        // ohne Namen weiterarbeiten
      }
    }
    this.put(this.all().map((r) => (r.id === id ? { ...r, servers: list.length } : r)));
    return list;
  }

  async power(id: string, serverId: string, action: PowerAction): Promise<void> {
    const rec = this.require(id);
    await this.request(rec.address, this.tokenOf(id), `/core/v1/servers/${encodeURIComponent(serverId)}/${action}`, { method: 'POST' });
  }

  async deleteServer(id: string, serverId: string): Promise<void> {
    const rec = this.require(id);
    await this.request(rec.address, this.tokenOf(id), `/core/v1/servers/${encodeURIComponent(serverId)}`, { method: 'DELETE' });
  }

  /**
   * Live-Konsole eines Servers auf einem Tunnel-Knoten. Nur Tunnel-Hosts: bei direkt gekoppelten Cores bleibt die Konsole
   * auf deren eigener Oberflaeche. Liefert eine Funktion zum Schliessen.
   */
  openConsole(id: string, serverId: string, handlers: { onData: (data: Buffer, ack: () => void) => void; onClose: (reason: string) => void }): () => void {
    const rec = this.require(id);
    if (rec.kind !== 'tunnel' || !this.io.tunnel) throw new HostError('Die Live-Konsole gibt es nur für Knoten im Tunnel.', 400, 'not_tunnel');
    const nodeId = rec.address.slice(TUNNEL_PREFIX.length);
    const stream = this.io.tunnel.openStream(nodeId, 'console', { serverId }, handlers);
    return () => stream?.close();
  }

  /** Befehl an die Konsole eines Servers auf dem anderen Core. */
  async command(id: string, serverId: string, command: string): Promise<void> {
    const rec = this.require(id);
    await this.request(rec.address, this.tokenOf(id), `/core/v1/servers/${encodeURIComponent(serverId)}/command`, { method: 'POST', body: { command } });
  }

  /** Verwaltungsauftrag an einen Server auf einem Tunnel-Knoten (Dateien, Backups, Einstellungen). */
  async manage(id: string, serverId: string, method: string, sub: string, body: unknown): Promise<unknown> {
    const rec = this.require(id);
    return this.request(rec.address, this.tokenOf(id), `/core/v1/servers/${encodeURIComponent(serverId)}/manage/${sub}`, { method, keepStatus: true, ...(body !== undefined ? { body } : {}) });
  }

  /** Stoesst auf einem Tunnel-Knoten das Core-Update an, hoechstens bis `version`. */
  async updateCore(id: string, version: string, force: boolean): Promise<{ version: string }> {
    const rec = this.require(id);
    if (rec.kind !== 'tunnel') throw new HostError('Das geht nur bei Zusatzrechnern.', 400, 'not_tunnel');
    return this.request(rec.address, this.tokenOf(id), '/core/v1/update', { method: 'POST', body: { version, force }, keepStatus: true });
  }

  /** Wie weit das angestossene Update auf dem Knoten ist. */
  async updateStatus(id: string): Promise<{ current: string; state: string; message: string | null }> {
    const rec = this.require(id);
    if (rec.kind !== 'tunnel') throw new HostError('Das geht nur bei Zusatzrechnern.', 400, 'not_tunnel');
    return this.request(rec.address, this.tokenOf(id), '/core/v1/update', { keepStatus: true });
  }

  /** Legt auf dem anderen Core einen Server aus einem Spiel (Egg) an - dort laeuft die Installation. */
  async createServer(id: string, body: { name: string; eggId: string; ramMb?: number | undefined; cpuPercent?: number | undefined; diskMb?: number | undefined; variables?: Record<string, string> | undefined; imageKey?: string | undefined }): Promise<{ server?: { id: string }; taskId?: string }> {
    const rec = this.require(id);
    type Created = { server?: { id: string }; taskId?: string };
    const token = this.tokenOf(id);
    let res: Created;
    try {
      res = await this.request<Created>(rec.address, token, '/core/v1/servers/from-egg', { method: 'POST', body });
    } catch (err) {
      // Nur wenn die Route fehlt (aelterer Core), nicht bei einem anderen 404 wie "Dieses Spiel gibt es nicht.".
      // Ein Core antwortet auf einen unbekannten Pfad mit "Nicht gefunden" (siehe web.ts), reines Fastify mit "Route ... not found".
      if (!(err instanceof HostError) || err.statusCode !== 404 || !/^Der Core antwortet mit 404: (Nicht gefunden|Route .* not found)$/i.test(err.message)) throw err;
      res = await this.request<Created>(rec.address, token, '/api/v1/servers', { method: 'POST', body });
    }
    this.put(this.all().map((r) => (r.id === id ? { ...r, servers: r.servers + 1 } : r)));
    return res;
  }
}
