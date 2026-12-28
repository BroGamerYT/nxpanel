import fs from 'node:fs/promises';
import path from 'node:path';
import { customEggsDir, loadEggs, resetEggCache } from './loader.js';
import type { PreparedEgg } from './import.js';

/**
 * Importierte Eggs liegen als JSON-Dateien im Ordner `eggs` des Datenordners - neben den mitgelieferten, nie darin.
 * Die ID ist der Dateiname (aus dem Namen gebildet). Mitgelieferte Eggs lassen sich nicht ueberschreiben oder loeschen.
 */

export class CustomEggError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'CustomEggError';
  }
}

export const SAFE_EGG_ID = /^[a-z0-9][a-z0-9-]{0,60}$/;

export function eggIdFor(name: string): string {
  const id = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return id || 'egg';
}

/**
 * Legt ein geprueftes Egg ab. Gleicher Name oder gleiche ID wie ein vorhandenes: abgelehnt - ausser `replace` ersetzt
 * ein importiertes. Dabei bleibt die ID, damit die Server dieses Spiels verbunden bleiben. Mitgelieferte nie.
 */
export async function saveCustomEgg(prepared: PreparedEgg, replace = false): Promise<string> {
  const wanted = eggIdFor(prepared.name);
  const taken = (await loadEggs()).filter((e) => e.id === wanted || e.name.toLowerCase() === prepared.name.toLowerCase());
  const message = `Ein Spiel mit dem Namen "${prepared.name}" ist bereits installiert`;
  const [old] = taken;
  if (old && (taken.length > 1 || !old.custom)) throw new CustomEggError(message, 409, 'conflict');
  if (old && !replace) throw new CustomEggError(message, 409, 'egg_exists');

  const id = old?.id ?? wanted;
  const dir = customEggsDir();
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${id}.json`);
  const content = JSON.stringify(prepared.egg, null, 2);
  if (old) {
    // Erst daneben schreiben: ein Abbruch darf das alte Egg nicht zerstoeren
    await fs.writeFile(`${file}.tmp`, content, 'utf8');
    await fs.rename(`${file}.tmp`, file);
  } else {
    // wx: nie eine vorhandene Datei ueberschreiben
    try {
      await fs.writeFile(file, content, { flag: 'wx', encoding: 'utf8' });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new CustomEggError(message, 409, 'conflict');
      throw err;
    }
  }
  resetEggCache();
  return id;
}

/** Loescht ein importiertes Egg. `inUse` = Anzahl der Server, die es benutzen. */
export async function deleteCustomEgg(id: string, inUse: number): Promise<string> {
  if (!SAFE_EGG_ID.test(id)) throw new CustomEggError('Egg nicht gefunden', 404, 'not_found');
  const egg = (await loadEggs()).find((e) => e.id === id);
  if (!egg) throw new CustomEggError('Egg nicht gefunden', 404, 'not_found');
  if (!egg.custom) throw new CustomEggError('Dieses Spiel wird mit dem Core ausgeliefert und lässt sich nicht löschen - nur importierte Spiele.', 409, 'built_in');
  if (inUse > 0) throw new CustomEggError(`Wird noch von ${inUse} Server(n) genutzt`, 409, 'in_use');
  await fs.unlink(path.join(customEggsDir(), `${id}.json`));
  resetEggCache();
  return egg.name;
}
