import { open, readdir, stat } from 'node:fs/promises';
import type { EventBus } from '../protocol/events.js';
import { loadEggs, type LoadedEgg } from '../eggs/loader.js';
import type { ServerRegistry } from '../store/registry.js';
import { resolveEntry } from '../files/files.js';
import type { ServerInstanceConfig } from '../types.js';

/**
 * Version selbst aus den Dateien des Servers lesen - auch bei uebernommenen Servern, die der Core nie installiert hat.
 *
 * 0. Das Egg sagt `console: true`: die Zeile in der Konsole, gemerkt ueber Neustarts des Cores.
 * 1. Das Egg nennt Datei und Muster (`version_detect`): die Version, die das Spiel wirklich gemeldet hat.
 * 2. Sonst bei SteamCMD-Spielen die Build-Nummer aus steamapps/appmanifest_*.acf (ohne Spielwissen).
 */

const PART = 512 * 1024;
const cache = new Map<string, { stamp: string; value: string | null }>();

/** Anfang und Ende einer Datei: Versionszeilen stehen beim Start, Logs koennen riesig sein. */
async function match(root: string, relative: string, pattern: RegExp): Promise<string | null> {
  try {
    // resolveEntry folgt keinen Verknuepfungen aus dem Serverordner heraus
    const file = await resolveEntry(root, relative);
    const info = await stat(file);
    if (!info.isFile()) return null;
    const key = `${file}\0${pattern.source}`;
    const stamp = `${info.mtimeMs}:${info.size}`;
    const known = cache.get(key);
    if (known?.stamp === stamp) return known.value;

    const handle = await open(file, 'r');
    let text = '';
    try {
      const read = async (position: number, length: number): Promise<string> => {
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buffer, 0, length, position);
        return buffer.toString('utf8', 0, bytesRead);
      };
      text = await read(0, Math.min(info.size, PART));
      if (info.size > PART) text += `\n${await read(Math.max(PART, info.size - PART), Math.min(PART, info.size - PART))}`;
    } finally {
      await handle.close();
    }
    const value = [...text.matchAll(pattern)].at(-1)?.[1]?.trim().slice(0, 40) || null;
    cache.set(key, { stamp, value });
    return value;
  } catch {
    return null;
  }
}

const eggOf = (c: ServerInstanceConfig, eggs: LoadedEgg[]): LoadedEgg | undefined => eggs.find((e) => e.id === c.game || e.name === c.game);
const setting = (serverId: string): string => `version.${serverId}`;

/** Aus der Konsole gemerkte Version - nur, solange der Server noch dasselbe Spiel ist. */
export function seenVersion(registry: ServerRegistry, c: ServerInstanceConfig): string | null {
  const seen = registry.getSetting<{ game: string; value: string }>(setting(c.id));
  return seen && seen.game === c.game ? seen.value : null;
}

/** Eine Konsolenzeile gegen das Muster des Eggs halten und den Fund merken. */
export function noteConsoleLine(registry: ServerRegistry, eggs: LoadedEgg[], serverId: string, line: string): void {
  const c = registry.list().find((s) => s.id === serverId);
  if (!c) return;
  const rule = eggOf(c, eggs)?.raw.version_detect;
  if (!rule?.console) return;
  try {
    const value = new RegExp(rule.regex).exec(line.slice(0, 500))?.[1]?.trim().slice(0, 40);
    if (value && value !== seenVersion(registry, c)) registry.setSetting(setting(c.id), { game: c.game, value });
  } catch {
    // Ungueltiges Muster im Egg
  }
}

export function watchConsoleVersions(bus: EventBus, registry: ServerRegistry): () => void {
  return bus.on((event) => {
    if (event.type !== 'console') return;
    void loadEggs().then((eggs) => noteConsoleLine(registry, eggs, event.serverId, event.line)).catch(() => {});
  });
}

export async function detectVersion(c: ServerInstanceConfig, eggs: LoadedEgg[], queried: string | null = null): Promise<string | null> {
  if (!c.workingDir) return queried;
  const rule = eggOf(c, eggs)?.raw.version_detect;
  if (rule?.file) {
    try {
      const found = await match(c.workingDir, rule.file, new RegExp(rule.regex, 'g'));
      if (found) return found;
    } catch {
      // Ungueltiges Muster im Egg: weiter mit dem allgemeinen Weg
    }
  }
  if (queried) return queried;
  const manifests = await resolveEntry(c.workingDir, 'steamapps')
    .then((dir) => readdir(dir))
    .catch(() => [] as string[]);
  // 228980 sind die gemeinsamen Steam-Bibliotheken, nicht das Spiel
  const own = manifests.filter((f) => /^appmanifest_\d+\.acf$/.test(f) && f !== 'appmanifest_228980.acf');
  if (own.length !== 1) return null;
  const build = await match(c.workingDir, `steamapps/${own[0]}`, /"buildid"\s+"(\d+)"/g);
  return build ? `Build ${build}` : null;
}
