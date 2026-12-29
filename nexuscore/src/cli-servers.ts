import { createInterface } from 'node:readline/promises';
import { config } from './config/index.js';

/**
 * Spielserver von der Konsole aus: `nexuscore servers | start | stop | restart | kill | update | delete <Server>`.
 * Alles laeuft ueber den Core auf diesem Rechner, also mit denselben Regeln und Protokolleintraegen wie im Panel.
 */

export const SERVER_COMMANDS = ['servers', 'start', 'stop', 'restart', 'kill', 'update', 'delete'];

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
    if (command === 'servers') {
      if (!servers.length) print('Noch keine Server.');
      for (const s of servers) print(`${s.status.padEnd(10)} ${s.name}  (${s.shortId}, ${s.eggName}, Port ${s.primaryPort})`);
      return 0;
    }

    const wanted = args.filter((a) => !a.startsWith('--')).join(' ').toLowerCase();
    if (!wanted) throw new Error(`Welcher Server? sudo nexuscore ${command} <Name oder Kennung>`);
    // Kennung geht vor Name; ein mehrdeutiger Name trifft nie irgendeinen
    const byId = servers.filter((s) => s.id.toLowerCase() === wanted || s.shortId.toLowerCase() === wanted);
    const hits = byId.length ? byId : servers.filter((s) => s.name.toLowerCase() === wanted);
    const [server] = hits;
    if (!server) throw new Error(`Server "${wanted}" gibt es nicht. "sudo nexuscore servers" zeigt alle.`);
    if (hits.length > 1) throw new Error(`Mehrere Server heissen so - bitte die Kennung nehmen: ${hits.map((s) => s.shortId).join(', ')}`);
    const path = `/api/v1/servers/${encodeURIComponent(server.id)}`;

    if (command === 'update') {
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
