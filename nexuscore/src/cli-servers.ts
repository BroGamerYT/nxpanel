import { createInterface } from 'node:readline/promises';
import { config } from './config/index.js';
import type { UpdateStatus } from './update/core-update.js';

/**
 * Spielserver von der Konsole aus: `nexuscore list | status | start | stop | restart | kill | update | delete <Server>`.
 * Alles laeuft ueber den Core auf diesem Rechner, also mit denselben Regeln und Protokolleintraegen wie im Panel.
 */

export const SERVER_COMMANDS = ['list', 'servers', 'status', 'start', 'stop', 'restart', 'kill', 'update', 'delete'];

export interface ServerCliOptions {
  base: string;
  token: string;
  fetchImpl?: typeof fetch;
  print?: (line: string) => void;
  confirm?: (question: string) => Promise<string>;
  color?: boolean;
}

interface Row {
  id: string;
  shortId: string;
  name: string;
  status: string;
  eggName: string;
  primaryPort: number;
  ramMb?: number;
  cpuPercent?: number;
  diskMb?: number;
  startedAt?: string | null;
}

interface Load { host?: { hostname: string; cpuPercent: number | null; coreUptimeS?: number } | null; perServer?: Record<string, { cpuPercent: number; memMb: number }>; diskUsed?: Record<string, number> }
interface Host { id: string; name: string; type: string; address: string | null; status: string; cpuPercent: number; ramUsedMb: number; ramTotalMb: number; diskUsedMb: number; diskTotalMb: number; servers: number }
interface Node { nodeId: string; name: string; online: boolean; rttMs: number | null; coreVersion: string | null; connectedAt?: string | null }

/** Spalten auf gleiche Breite; die Kopfzeile wird unterstrichen. */
export function table(head: string[], rows: string[][], color = false): string[] {
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  // Erst auffuellen, dann faerben: die Farbzeichen haben keine Breite
  const line = (cells: string[], paint: (cell: string, i: number) => string | null): string =>
    cells.map((c, i) => {
      const code = color ? paint(c, i) : null;
      const padded = i === cells.length - 1 ? c : c.padEnd(width[i]!);
      return code ? `\u001b[${code}m${padded}\u001b[0m` : padded;
    }).join('  ').trimEnd();
  return [line(head, () => '1;36'), line(width.map((w) => '-'.repeat(w)), () => '90'), ...rows.map((r) => line(r, (c) => CELL_COLOR[c] ?? null))];
}

const CELL_COLOR: Record<string, string> = {
  laeuft: '32', an: '32', aus: '90', startet: '33', stoppt: '33', installiert: '33', 'Install-Fehler': '31', abgestuerzt: '31', '-': '90',
};

/** Farben nur im Terminal; NO_COLOR schaltet sie ab (Umleitung in Dateien und Skripte bleibt sauber). */
const useColor = (): boolean => Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

const gb = (mb: number): string => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);

export function duration(since: string | null | undefined, now = Date.now()): string {
  if (!since) return '-';
  const min = Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
  if (Number.isNaN(min)) return '-';
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60);
  return d ? `${d} T ${h} Std` : h ? `${h} Std ${min % 60} Min` : `${min} Min`;
}

const STATUS: Record<string, string> = {
  running: 'laeuft',
  offline: 'aus',
  stopped: 'aus',
  starting: 'startet',
  stopping: 'stoppt',
  installing: 'installiert',
  install_failed: 'Install-Fehler',
  crashed: 'abgestuerzt',
};

interface Detail {
  name: string;
  shortId: string;
  status: string;
  startedAt: string | null;
  egg: { name: string };
  gameVersion?: string | null;
  ports: Array<{ port: number; protocol: string }>;
  limits: { ramMb: number; cpuPercent: number };
  autoRestart: boolean;
  autoStart?: boolean;
}

export async function runServerCli(command: string, args: string[], o: ServerCliOptions = defaults()): Promise<number> {
  const f = o.fetchImpl ?? fetch;
  const print = o.print ?? ((line: string) => console.log(line));
  const call = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    const res = await f(o.base + path, {
      method,
      headers: { authorization: `Bearer ${o.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(180_000),
    });
    const out = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    if (!res.ok) throw new Error(out.message ?? out.error ?? `Der Core antwortet ${res.status}`);
    return out as T;
  };

  // Auskuenfte, ohne die die Tabelle trotzdem erscheint (kein Verbund, aelterer Stand)
  const optional = async <T>(path: string): Promise<Partial<T>> => call<T>(path).catch(() => ({}));

  const serverTable = async (servers: Row[]): Promise<void> => {
    const load = (await optional<Load>('/api/v1/dashboard')) as Load;
    const { hosts = [] } = await optional<{ hosts: Host[] }>('/api/v1/admin/hosts');
    const remote = hosts.filter((h) => h.type !== 'local');
    const here = 'hier';
    const rows = servers.map((s) => {
      const live = load.perServer?.[s.id];
      const running = s.status === 'running';
      const disk = load.diskUsed?.[s.id];
      return [
        s.name, s.shortId, here, STATUS[s.status] ?? s.status,
        live && running ? `${Math.round(live.cpuPercent)}/${s.cpuPercent ?? '?'} %` : '-',
        live && running ? `${gb(live.memMb)} / ${gb(s.ramMb ?? 0)}` : s.ramMb ? `- / ${gb(s.ramMb)}` : '-',
        disk !== undefined ? `${gb(disk)}${s.diskMb ? ` / ${gb(s.diskMb)}` : ''}` : '-',
        running ? duration(s.startedAt) : '-',
        String(s.primaryPort),
      ];
    });
    for (const h of remote) {
      const { servers: there = [] } = await optional<{ servers: Array<{ id: string; name: string; status: string }> }>(`/api/v1/admin/hosts/${encodeURIComponent(h.id)}/servers`);
      for (const s of there) rows.push([s.name, s.id.slice(0, 8), h.name, STATUS[s.status] ?? s.status, '-', '-', '-', '-', '-']);
    }
    if (!rows.length) return print('Noch keine Server.');
    for (const line of table(['Server', 'Kennung', 'Rechner', 'Status', 'CPU', 'RAM', 'Speicher', 'Laufzeit', 'Port'], rows, o.color)) print(line);
  };

  // Zuerst dieser Core selbst, darunter die Zusatzrechner
  const machineTable = async (nodes: Node[], version: string, role: string): Promise<void> => {
    const { host } = (await optional<Load>('/api/v1/dashboard')) as Load;
    const { hosts = [] } = await optional<{ hosts: Host[] }>('/api/v1/admin/hosts');
    const usage = (h: Host | undefined): string[] =>
      h ? [`${Math.round(h.cpuPercent)} %`, `${gb(h.ramUsedMb)} / ${gb(h.ramTotalMb)}`, `${gb(h.diskUsedMb)} / ${gb(h.diskTotalMb)}`] : ['-', '-', '-'];
    const local = hosts.find((h) => h.type === 'local');
    const rows = [[
      `${local?.name ?? host?.hostname ?? 'dieser Rechner'}`, role, 'an', '-', ...usage(local),
      host?.coreUptimeS !== undefined ? duration(new Date(Date.now() - host.coreUptimeS * 1000).toISOString()) : '-',
      local ? String(local.servers) : '-', version,
    ]];
    for (const n of nodes) {
      const h = hosts.find((x) => x.address === `tunnel://${n.nodeId}`);
      rows.push([
        h?.name ?? n.name, 'Zusatzrechner', n.online ? 'an' : 'aus', n.online && n.rttMs !== null ? `${n.rttMs} ms` : '-',
        ...usage(n.online ? h : undefined), n.online ? duration(n.connectedAt) : '-', n.online && h ? String(h.servers) : '-', n.coreVersion ?? '-',
      ]);
    }
    for (const line of table(['Core', 'Rolle', 'Status', 'Antwort', 'CPU', 'RAM', 'Speicher', 'Laufzeit', 'Server', 'Version'], rows, o.color)) print(line);
  };

  try {
    if (!o.token) throw new Error('NEXUSCORE_TOKEN ist hier nicht gesetzt.');
    const { servers } = await call<{ servers: Row[] }>('/api/v1/servers');
    if (command === 'status' && !args.length) {
      const about = await call<UpdateStatus>('/api/v1/admin/core-update');
      print(`NexusCore ${about.current} laeuft.`);
      const { membership } = await call<{ membership?: { joined: boolean; masterUrl: string | null } }>('/api/v1/admin/cluster/membership');
      const { nodes } = await call<{ nodes?: Node[] }>('/api/v1/admin/cluster/nodes');
      if (membership?.joined) print(`Rolle:  Zusatzrechner, verbunden mit ${membership.masterUrl}`);
      else if (nodes?.length) print(`Rolle:  Hauptrechner mit ${nodes.length} Zusatzrechner(n)`);
      if (about.updateAvailable && about.latest) print(`Update ${about.latest.version} ist verfuegbar: sudo nexuscore update`);
      const count = new Map<string, number>();
      for (const s of servers) count.set(s.status, (count.get(s.status) ?? 0) + 1);
      print(`Server: ${servers.length}${servers.length ? ` (${[...count].map(([k, n]) => `${n} ${STATUS[k] ?? k}`).join(', ')})` : ''}`);
      print('');
      const role = membership?.joined ? 'Zusatzrechner' : nodes?.length ? 'Hauptrechner' : 'Core';
      await machineTable(membership?.joined ? [] : (nodes ?? []), about.current, role);
      print('');
      await serverTable(servers);
      return 0;
    }
    if (command === 'servers' || command === 'list') {
      // Nur die Namen, fuer die Tab-Vervollstaendigung: ein doppelter Name waere nicht eindeutig, dann die Kennung
      if (args.includes('--namen')) {
        for (const s of servers) print(servers.filter((x) => x.name.toLowerCase() === s.name.toLowerCase()).length > 1 ? s.shortId : s.name);
        return 0;
      }
      await serverTable(servers);
      return 0;
    }

    const wanted = args.filter((a) => !a.startsWith('--')).join(' ').toLowerCase();
    if (!wanted) throw new Error(`Welcher Server? sudo nexuscore ${command} <Name oder Kennung>`);
    // Kennung geht vor Name; ein mehrdeutiger Name trifft nie irgendeinen
    const byId = servers.filter((s) => s.id.toLowerCase() === wanted || s.shortId.toLowerCase() === wanted);
    const hits = byId.length ? byId : servers.filter((s) => s.name.toLowerCase() === wanted);
    const [server] = hits;
    if (!server) throw new Error(`Server "${wanted}" gibt es nicht. "sudo nexuscore list" zeigt alle.`);
    if (hits.length > 1) throw new Error(`Mehrere Server heissen so - bitte die Kennung nehmen: ${hits.map((s) => s.shortId).join(', ')}`);
    const path = `/api/v1/servers/${encodeURIComponent(server.id)}`;

    if (command === 'status') {
      const { server: d } = await call<{ server: Detail }>(path);
      print(`${d.name} (${d.shortId})`);
      print(`Status:    ${STATUS[d.status] ?? d.status}${d.status === 'running' && d.startedAt ? `, seit ${new Date(d.startedAt).toLocaleString('de-DE')}` : ''}`);
      print(`Spiel:     ${d.egg.name}${d.gameVersion ? ` ${d.gameVersion}` : ''}`);
      print(`Ports:     ${d.ports.map((p) => `${p.port}/${p.protocol}`).join(', ') || '-'}`);
      print(`Grenzen:   ${d.limits.ramMb} MB RAM, ${d.limits.cpuPercent} % CPU`);
      print(`Neustart bei Absturz: ${d.autoRestart ? 'an' : 'aus'}`);
      print(`Autostart nach Rechner-Neustart: ${d.autoStart ? 'an' : 'aus'}`);
    } else if (command === 'update') {
      await call(`${path}/update-game`, 'POST', {});
      print(`${server.name}: Update gestartet (mit Sicherung). Der Fortschritt steht im Panel in der Konsole des Servers.`);
    } else if (command === 'delete') {
      const answer = args.includes('--ja') ? server.name : await (o.confirm ?? ask)(`"${server.name}" mit allen Dateien endgueltig loeschen? Zum Bestaetigen den Namen eintippen: `);
      if (answer.trim() !== server.name) {
        print('Nichts geloescht.');
        return 1;
      }
      await call(path, 'DELETE');
      print(`${server.name} wurde geloescht.`);
    } else {
      await call(`${path}/power`, 'POST', { action: command });
      print(`${server.name}: ${command} ausgefuehrt.`);
    }
    return 0;
  } catch (err) {
    print(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

async function ask(question: string): Promise<string> {
  if (!process.stdin.isTTY) return '';
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

function defaults(): ServerCliOptions {
  const host = config.host === '0.0.0.0' || config.host === '::' ? '127.0.0.1' : config.host;
  return { base: `http://${host.includes(':') ? `[${host}]` : host}:${config.port}`, token: config.token, color: useColor() };
}
