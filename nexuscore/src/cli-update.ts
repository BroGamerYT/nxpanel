import { config } from './config/index.js';
import type { UpdateStatus } from './update/core-update.js';
import { CORE_VERSION } from './version.js';

/**
 * `nexuscore version` und `nexuscore update`: fragt den laufenden Core auf diesem Rechner. Das Update selbst ist
 * derselbe Weg wie der Knopf im Admin-Hub (Sicherung vorher, Pruefsumme, unter Linux mit Zuruecksetzen bei Fehlern).
 */

export interface UpdateCliOptions {
  base: string;
  token: string;
  fetchImpl?: typeof fetch;
  print?: (line: string) => void;
  pollMs?: number;
  timeoutMs?: number;
}

export async function runUpdateCli(command: 'version' | 'update', o: UpdateCliOptions = defaults()): Promise<number> {
  const f = o.fetchImpl ?? fetch;
  const print = o.print ?? ((line: string) => console.log(line));
  const call = async <T>(path: string, method = 'GET'): Promise<T> => {
    const res = await f(o.base + path, { method, headers: { authorization: `Bearer ${o.token}` }, signal: AbortSignal.timeout(30_000) });
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    if (!res.ok) throw new Error(body.message ?? `Der Core antwortet ${res.status}`);
    return body as T;
  };

  print(`NexusCore ${CORE_VERSION}`);
  let status: UpdateStatus;
  try {
    if (!o.token) throw new Error('NEXUSCORE_TOKEN ist hier nicht gesetzt - Updates gehen im Admin-Hub.');
    status = await call<UpdateStatus>('/api/v1/admin/core-update?refresh=1');
  } catch (err) {
    print(`Nach Updates konnte nicht gesucht werden: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
  if (status.current !== CORE_VERSION) print(`Es laeuft noch ${status.current} - der Dienst muss neu gestartet werden.`);
  if (status.error) print(`GitHub: ${status.error}`);
  if (!status.updateAvailable || !status.latest) {
    print(status.error ? 'Ob es ein Update gibt, ist unbekannt.' : 'Das ist die neueste Version.');
    return status.error ? 1 : 0;
  }
  const wanted = status.latest.version;
  if (command === 'version') {
    print(`Update ${wanted} ist verfuegbar: sudo nexuscore update`);
    return 0;
  }
  if (!status.supported) {
    print(status.reason ?? 'Dieses System kann sich nicht selbst aktualisieren.');
    return 1;
  }

  print(`Spiele ${wanted} ein ...`);
  try {
    await call('/api/v1/admin/core-update/install', 'POST');
  } catch (err) {
    print(err instanceof Error ? err.message : String(err));
    return 1;
  }
  const end = Date.now() + (o.timeoutMs ?? 15 * 60_000);
  let last = '';
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, o.pollMs ?? 3000));
    let now: UpdateStatus;
    try {
      now = await call<UpdateStatus>('/api/v1/admin/core-update');
    } catch {
      continue; // der Core startet gerade neu
    }
    if (now.current === wanted) {
      print(`Fertig: NexusCore ${wanted} laeuft.`);
      return 0;
    }
    if (now.state === 'failed') {
      print(`Fehlgeschlagen: ${now.message ?? 'siehe Admin-Hub'}`);
      return 1;
    }
    if (now.message && now.message !== last) print((last = now.message));
  }
  print('Nach 15 Minuten noch nicht fertig - im Admin-Hub unter Core-Update nachsehen.');
  return 1;
}

function defaults(): UpdateCliOptions {
  const host = config.host === '0.0.0.0' || config.host === '::' ? '127.0.0.1' : config.host;
  return { base: `http://${host.includes(':') ? `[${host}]` : host}:${config.port}`, token: config.token };
}
