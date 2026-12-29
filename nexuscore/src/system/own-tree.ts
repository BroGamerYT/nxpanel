import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Vorhandene Dateien dem Spielbenutzer uebergeben. Aendert sich "run_as" (anderes Image, Egg-Update), gehoeren die alten
 * Dateien sonst weiter dem vorigen Benutzer und das Spiel kann nicht mehr schreiben.
 *
 * Verknuepfungen werden selbst uebergeben, nie ihr Ziel - ein Spiel koennte sonst auf fremde Dateien zeigen.
 */
export interface OwnFs {
  lstat(p: string): Promise<{ uid: number; gid: number; isDirectory(): boolean }>;
  readdir(p: string): Promise<string[]>;
  lchown(p: string, uid: number, gid: number): Promise<void>;
}

/** Gehoert der Ordner oder etwas direkt darin einem anderen? Nur dann lohnt der Gang durch den ganzen Baum. */
export async function needsOwner(root: string, uid: number, gid: number, io: OwnFs = fs): Promise<boolean> {
  const names = await io.readdir(root).catch(() => []);
  for (const p of [root, ...names.map((n) => path.join(root, n))]) {
    const s = await io.lstat(p).catch(() => null);
    if (s && (s.uid !== uid || s.gid !== gid)) return true;
  }
  return false;
}

export async function ownTree(root: string, uid: number, gid: number, io: OwnFs = fs): Promise<{ changed: number; failed: number }> {
  let changed = 0;
  let failed = 0;
  const open = [root];
  while (open.length) {
    const p = open.pop()!;
    try {
      const s = await io.lstat(p);
      // Erst den Inhalt einsammeln, dann uebergeben: danach darf der Core den Ordner vielleicht nicht mehr lesen
      if (s.isDirectory()) for (const name of await io.readdir(p)) open.push(path.join(p, name));
      if (s.uid !== uid || s.gid !== gid) {
        await io.lchown(p, uid, gid);
        changed++;
      }
    } catch {
      failed++;
    }
  }
  return { changed, failed };
}
