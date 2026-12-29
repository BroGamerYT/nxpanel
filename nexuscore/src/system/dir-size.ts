import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Groesse der Datenordner. Ein Spielserver hat leicht zehntausende Dateien - eine Anfrage wartet deshalb nie darauf:
 * sie bekommt den letzten Stand (anfangs keinen), gemessen wird nebenher und nacheinander.
 * Verknuepfungen zaehlen nicht und werden nicht verfolgt; nicht lesbare Unterordner fehlen in der Summe.
 */
export interface DirSize { mb: number; measuredAt: number }

export class DirSizes {
  private readonly known = new Map<string, DirSize>();
  private readonly pending = new Map<string, Promise<void>>();
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly maxAgeMs = 5 * 60_000, private readonly now: () => number = Date.now) {}

  get(dir: string): DirSize | null {
    const last = this.known.get(dir) ?? null;
    if (!last || this.now() - last.measuredAt > this.maxAgeMs) void this.measure(dir);
    return last;
  }

  measure(dir: string): Promise<void> {
    let running = this.pending.get(dir);
    if (!running) {
      running = this.queue.then(async () => {
        const bytes = await sizeOf(dir);
        if (bytes === null) this.known.delete(dir);
        else this.known.set(dir, { mb: Math.round(bytes / (1024 * 1024)), measuredAt: this.now() });
      }).finally(() => this.pending.delete(dir));
      this.pending.set(dir, running);
      this.queue = running.catch(() => {});
    }
    return running;
  }
}

/** null = den Ordner selbst gibt es nicht oder er ist nicht lesbar. */
async function sizeOf(root: string): Promise<number | null> {
  let total = 0;
  const open = [root];
  while (open.length) {
    const dir = open.pop()!;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      if (dir === root) return null;
      continue;
    }
    const files = entries.filter((e) => e.isFile()).map((e) => path.join(dir, e.name));
    for (let i = 0; i < files.length; i += 64) {
      const sizes = await Promise.all(files.slice(i, i + 64).map((f) => fs.lstat(f).then((s) => s.size, () => 0)));
      for (const size of sizes) total += size;
    }
    for (const e of entries) if (e.isDirectory()) open.push(path.join(dir, e.name));
  }
  return total;
}

export const dirSizes = new DirSizes();
