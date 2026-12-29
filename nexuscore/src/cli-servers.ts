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
}

interface Row {
  id: string;
  shortId: string;
  name: string;
  status: string;
  eggName: string;
  primaryPort: number;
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

  try {
    if (!o.token) throw new Error('NEXUSCORE_TOKEN ist hier nicht gesetzt.');
    const { servers } = await call<{ servers: Row[] }>('/api/v1/servers');
    if (command === 'status' && !args.length) {
      const about = await call<UpdateStatus>('/api/v1/admin/core-update');
      print(`NexusCore ${about.current} laeuft.`);
      const { membership } = await call<{ membership?: { joined: boolean; masterUrl: string | null } }>('/api/v1/admin/cluster/membership');
      const { nodes } = await call<{ nodes?: unknown[] }>('/api/v1/admin/cluster/nodes');
      if (membership?.joined) print(`Rolle:  Zusatzrechner, verbunden mit ${membership.masterUrl}`);
      else if (nodes?.length) print(`Rolle:  Hauptrechner mit ${nodes.length} Zusatzrechner(n)`);
      if (about.updateAvailable && about.latest) print(`Update ${about.latest.version} ist verfuegbar: sudo nexuscore update`);
      const count = new Map<string, number>();
      for (const s of servers) count.set(s.status, (count.get(s.status) ?? 0) + 1);
      print(`Server: ${servers.length}${servers.length ? ` (${[...count].map(([k, n]) => `${n} ${STATUS[k] ?? k}`).join(', ')})` : ''}`);
      return 0;
    }
    if (command === 'servers' || command === 'list') {
      // Nur die Namen, fuer die Tab-Vervollstaendigung: ein doppelter Name waere nicht eindeutig, dann die Kennung
      if (args.includes('--namen')) {
        for (const s of servers) print(servers.filter((x) => x.name.toLowerCase() === s.name.toLowerCase()).length > 1 ? s.shortId : s.name);
        return 0;
      }
      if (!servers.length) print('Noch keine Server.');
      for (const s of servers) print(`${(STATUS[s.status] ?? s.status).padEnd(14)} ${s.name}  (${s.shortId}, ${s.eggName}, Port ${s.primaryPort})`);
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
  return { base: `http://${host.includes(':') ? `[${host}]` : host}:${config.port}`, token: config.token };
}
