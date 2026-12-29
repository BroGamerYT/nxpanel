/**
 * Was der Hauptrechner an einem Server des Zusatzrechners verwalten darf: Dateien, Backups und wenige Einstellungen.
 * Alles andere am Core (Konto, Benutzer, Ports, Image, Startbefehl, Updates) bleibt unerreichbar. Jede Regel fuehrt auf
 * die vorhandene Route des eigenen Cores; vom Auftrag bleiben nur die genannten Felder uebrig.
 */
export interface ManageTarget {
  url: string;
  body: string | null;
  /** Laeuft lange (Wiederherstellen): nicht auf das Ende warten. */
  slow?: boolean;
  resources?: boolean;
}

const BACKUP = '[A-Za-z0-9-]{1,64}';
interface Rule { method: string; sub: RegExp; to?: string; fields?: string[]; query?: boolean; slow?: boolean; resources?: boolean }
const RULES: Rule[] = [
  { method: 'GET', sub: /^files$/, query: true },
  { method: 'GET', sub: /^files\/content$/, query: true },
  { method: 'PUT', sub: /^files\/content$/, fields: ['path', 'content'] },
  { method: 'POST', sub: /^files\/directory$/, fields: ['path'] },
  { method: 'POST', sub: /^files\/rename$/, fields: ['from', 'to'] },
  { method: 'DELETE', sub: /^files$/, fields: ['path'] },
  { method: 'GET', sub: /^backups$/ },
  { method: 'POST', sub: /^backups$/, fields: ['name'] },
  { method: 'POST', sub: new RegExp(`^backups/${BACKUP}/restore$`), fields: [], slow: true },
  { method: 'DELETE', sub: new RegExp(`^backups/${BACKUP}$`), fields: [] },
  { method: 'GET', sub: /^startup$/ },
  { method: 'PATCH', sub: /^startup$/, fields: ['variables'] },
  { method: 'PATCH', sub: /^general$/, to: '', fields: ['name', 'autoRestart', 'autoStart', 'routerPorts'] },
  { method: 'PATCH', sub: /^resources$/, fields: ['ramMb', 'cpuPercent', 'diskMb'], resources: true },
];

/** Die Route des eigenen Cores zu einem Verwaltungsauftrag, oder null (nicht vorgesehen). */
export function manageTarget(serverId: string, method: string, sub: string, query: string, body: string | null): ManageTarget | null {
  const rule = RULES.find((r) => r.method === method && r.sub.test(sub));
  if (!rule || serverId === '.' || serverId === '..') return null;
  let clean: string | null = null;
  if (rule.fields) {
    let given: Record<string, unknown> = {};
    if (body) {
      try {
        given = JSON.parse(body) as Record<string, unknown>;
      } catch {
        return null;
      }
      if (!given || typeof given !== 'object' || Array.isArray(given)) return null;
    }
    clean = JSON.stringify(Object.fromEntries(rule.fields.filter((f) => Object.hasOwn(given, f)).map((f) => [f, given[f]])));
  }
  const path = rule.to ?? sub;
  return {
    url: `/api/v1/servers/${serverId}${path ? `/${path}` : ''}${rule.query && query ? `?${query}` : ''}`,
    body: clean,
    ...(rule.slow ? { slow: true } : {}),
    ...(rule.resources ? { resources: true } : {}),
  };
}
