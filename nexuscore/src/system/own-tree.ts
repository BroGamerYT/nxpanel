import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Vorhandene Dateien dem Spielbenutzer uebergeben. Aendert sich "run_as" (anderes Image, Egg-Update), gehoeren die alten
 * Dateien sonst weiter dem vorigen Benutzer und das Spiel kann nicht mehr schreiben.
 *
 * Verknuepfungen werden selbst uebergeben, nie ihr Ziel - ein Spiel koennte sonst auf fremde Dateien zeigen.
 */
export interface OwnFs {
  lstat(p: string): Promise<{ uid: number; gid: number; isDirectory(): boolean; isSymbolicLink?(): boolean }>;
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

/**
 * Der Core laeuft unter Linux nicht als root, er darf nur Besitzer wechseln (CAP_CHOWN). Einen gesperrten Ordner eines
 * anderen Benutzers kann er erst lesen, wenn er ihn kurz selbst uebernimmt ("self"). Deshalb zuerst alles einsammeln und
 * dann von innen nach aussen uebergeben - nach der Uebergabe eines Ordners kommt der Core nicht mehr hinein.
 */
export async function ownTree(root: string, uid: number, gid: number, io: OwnFs = fs, self?: { uid: number; gid: number }): Promise<{ changed: number; failed: number }> {
  let changed = 0;
  let failed = 0;
  const found: Array<{ p: string; owned: boolean }> = [];
  const open = [root];
  while (open.length) {
    const p = open.pop()!;
    try {
      const s = await io.lstat(p);
      let owned = s.uid === uid && s.gid === gid;
      if (s.isDirectory()) {
        let names: string[];
        try {
          names = await io.readdir(p);
        } catch (err) {
          if (!self) throw err;
          await io.lchown(p, self.uid, self.gid);
          owned = false;
          names = await io.readdir(p);
        }
        for (const name of names) open.push(path.join(p, name));
      }
      found.push({ p, owned });
    } catch {
      failed++;
    }
  }
  // Kinder stehen immer hinter ihrem Ordner: rueckwaerts heisst von innen nach aussen
  for (let i = found.length - 1; i >= 0; i--) {
    if (found[i]!.owned) continue;
    try {
      await io.lchown(found[i]!.p, uid, gid);
      changed++;
    } catch {
      failed++;
    }
  }
  return { changed, failed };
}

/**
 * Die Wege zu einzelnen Dateien (vom Ordner abwaerts), soweit sie existieren - zum kurzen Uebernehmen vor dem Schreiben
 * der Konfiguration. Verknuepfungen und ".." beenden den Weg: nichts ausserhalb wird angefasst.
 */
export async function ownPaths(root: string, files: string[], uid: number, gid: number, io: OwnFs = fs): Promise<string[]> {
  const done: string[] = [];
  for (const file of files) {
    let current = root;
    for (const part of file.split(/[\\/]+/)) {
      if (!part || part === '.') continue;
      if (part === '..') break;
      current = path.join(current, part);
      const s = await io.lstat(current).catch(() => null);
      if (!s || s.isSymbolicLink?.()) break;
      if (s.uid !== uid || s.gid !== gid) await io.lchown(current, uid, gid).catch(() => {});
      done.push(current);
    }
  }
  return done;
}

/** Nach dem Schreiben zurueck an den Spielbenutzer, von innen nach aussen. */
export async function releasePaths(root: string, files: string[], uid: number, gid: number, io: OwnFs = fs): Promise<void> {
  const paths: string[] = [];
  for (const file of files) {
    let current = root;
    for (const part of file.split(/[\\/]+/)) {
      if (!part || part === '.') continue;
      if (part === '..') break;
      current = path.join(current, part);
      const s = await io.lstat(current).catch(() => null);
      if (!s || s.isSymbolicLink?.()) break;
      paths.push(current);
    }
  }
  for (const p of [...new Set(paths)].sort((a, b) => b.length - a.length)) await io.lchown(p, uid, gid).catch(() => {});
}
