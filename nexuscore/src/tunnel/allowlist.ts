import { normalizeRequestPath } from '../protocol/security.js';

/**
 * Welche Aufrufe ein Knoten ueber den Tunnel annimmt (Spezifikation 4.4). Zusaetzlich zu allen Hooks des Cores:
 * Wer den Master uebernimmt, bekommt dadurch nicht automatisch Dateien, Konto oder Benutzer des Knotens.
 * Alles, was hier nicht steht, wird abgewiesen - auch Schreibweisen mit %2e, doppelten Schraegstrichen und Gross-/Kleinschreibung.
 */
const ID = '[A-Za-z0-9._-]{1,128}';
const RULES: Array<{ method: string; path: RegExp }> = [
  { method: 'GET', path: /^\/core\/v1\/info$/ },
  // Core-Update: nur wenn der Knoten es freigegeben hat (limits.ts); er laedt selbst von GitHub
  { method: 'GET', path: /^\/core\/v1\/update$/ },
  { method: 'POST', path: /^\/core\/v1\/update$/ },
  { method: 'POST', path: /^\/core\/v1\/relay$/ },
  { method: 'POST', path: /^\/core\/v1\/transfer$/ },
  // Verwaltung: welche Unterpfade es wirklich gibt, entscheidet manage.ts - und nur, wenn der Knoten sie freigegeben hat
  ...['GET', 'PUT', 'POST', 'PATCH', 'DELETE'].map((method) => ({ method, path: new RegExp(`^/core/v1/servers/${ID}/manage/[A-Za-z0-9/-]{1,120}$`) })),
  { method: 'GET', path: /^\/core\/v1\/servers$/ },
  { method: 'POST', path: /^\/core\/v1\/servers\/from-egg$/ },
  { method: 'POST', path: new RegExp(`^/core/v1/servers/${ID}/(start|stop|kill)$`) },
  { method: 'DELETE', path: new RegExp(`^/core/v1/servers/${ID}$`) },
  { method: 'GET', path: new RegExp(`^/core/v1/servers/${ID}/stats$`) },
  { method: 'GET', path: new RegExp(`^/core/v1/servers/${ID}/logs$`) },
  { method: 'POST', path: new RegExp(`^/core/v1/servers/${ID}/command$`) },
];

export function isTunnelAllowed(method: string, url: string): boolean {
  if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//') || url.length > 2048) return false;
  const norm = normalizeRequestPath(url);
  // Der Pfad, den der Knoten ausfuehrt, muss dem geprueften entsprechen: kein Umweg ueber Kodierung oder Backslash
  const raw = url.split('?')[0] ?? '';
  if (norm !== raw.replace(/\/+$/, '')) return false;
  const m = method.toUpperCase();
  return RULES.some((r) => r.method === m && r.path.test(norm));
}
