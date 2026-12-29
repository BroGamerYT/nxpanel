import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { needsOwner, ownTree, type OwnFs } from '../src/system/own-tree.js';

// Nachgebautes Dateisystem: unter Windows gibt es kein chown
function tree(owners: Record<string, number>, dirs: Record<string, string[]>) {
  const changed: string[] = [];
  const io: OwnFs = {
    lstat: async (p) => ({ uid: owners[p]!, gid: owners[p]!, isDirectory: () => p in dirs }),
    readdir: async (p) => dirs[p] ?? [],
    lchown: async (p, uid) => { owners[p] = uid; changed.push(p); },
  };
  return { io, changed, owners };
}
const root = 'srv';
const sub = path.join(root, 'daten');
const file = path.join(sub, 'welt.db');

describe('Dateien an den Spielbenutzer uebergeben', () => {
  it('nach einem Benutzerwechsel alles darunter, danach nichts mehr', async () => {
    // Der oberste Ordner gehoert schon dem neuen Benutzer, der Inhalt noch dem alten (so war es beim TeamSpeak-Server)
    const t = tree({ [root]: 1000, [sub]: 9987, [file]: 9987 }, { [root]: ['daten'], [sub]: ['welt.db'] });
    expect(await needsOwner(root, 1000, 1000, t.io)).toBe(true);
    expect(await ownTree(root, 1000, 1000, t.io)).toEqual({ changed: 2, failed: 0 });
    expect(t.changed.sort()).toEqual([sub, file].sort());
    expect(await needsOwner(root, 1000, 1000, t.io)).toBe(false);
  });
});
