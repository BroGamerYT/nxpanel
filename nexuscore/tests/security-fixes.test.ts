import { listDirectory } from '../src/files/files.js';
import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PathOutsideRootError, resolveInsideRoot } from '../src/protocol/paths.js';
import { normalizeAddress } from '../src/hosts/remote.js';
import { pairingAttemptsRemaining, validatePairingPin } from '../src/protocol/security.js';
import { ownHost } from '../src/http/routes/steam-login.js';
import { restrictDataDir } from '../src/platform/restrict-file.js';

describe('Korrekturen aus der Sicherheitspruefung', () => {
  it('Verknuepfung ins Leere fuehrt nicht aus dem Server-Ordner', async () => {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-link-'));
    const root = path.join(base, 'server');
    await fs.mkdir(path.join(root, 'daten'), { recursive: true });
    // Unter Windows sind Verzeichnisverbindungen ohne Sonderrecht moeglich
    const link = async (target: string, name: string) => fs.symlink(target, path.join(root, name), 'junction');
    await link(path.join(base, 'gibt-es-noch-nicht'), 'raus');
    await link(path.join(root, 'daten', 'spaeter'), 'innen');
    await expect(resolveInsideRoot(root, 'raus', 'Pfad')).rejects.toThrow(PathOutsideRootError);
    await expect(resolveInsideRoot(root, 'raus/datei.json', 'Pfad')).rejects.toThrow(PathOutsideRootError);
    await expect(resolveInsideRoot(root, 'innen/datei.json', 'Pfad')).rejects.toThrow(PathOutsideRootError);
    // Umweg ueber einen Link nach oben, dahinter ein Link ins Leere
    await fs.mkdir(path.join(root, 'd1', 'd2'), { recursive: true });
    await fs.symlink(root, path.join(root, 'd1', 'd2', 'a'), 'junction');
    await link(path.join(base, 'geheim'), 'tief');
    await expect(resolveInsideRoot(root, 'd1/d2/a/tief', 'Pfad')).rejects.toThrow(PathOutsideRootError);
    await fs.rm(base, { recursive: true, force: true });
  });

  it('http:// nur im eigenen Netz', () => {
    for (const a of ['http://192.168.1.50:8443', 'http://100.101.1.2:8443', 'http://nas:8443', 'http://spiele.fritz.box', 'https://panel.example.com']) {
      expect(() => normalizeAddress(a)).not.toThrow();
    }
    for (const a of ['http://panel.example.com', 'http://203.0.113.5:8443']) expect(() => normalizeAddress(a)).toThrow(/https/);
  });

  it('falsche PINs sperren nur den, der sie eingibt', () => {
    for (let i = 0; i < 5; i++) validatePairingPin('FALSCH', 'angreifer');
    expect(pairingAttemptsRemaining('angreifer')).toBe(0);
    expect(pairingAttemptsRemaining('du')).toBe(5);
  });

  it('Steam nur ueber eigene Adressen', () => {
    expect(ownHost('localhost:8443')).toBe(true);
    expect(ownHost('127.0.0.1:8443')).toBe(true);
    expect(ownHost('203.0.113.5')).toBe(false);
  });

  it.runIf(process.platform === 'win32')('Datenordner: Vererbung weg, Spielordner bleiben lesbar', async () => {
    const calls: string[][] = [];
    const dir = path.join(os.tmpdir(), `nx-acl-${process.pid}`);
    await restrictDataDir(dir, [], async (_file, args) => void calls.push(args));
    expect(calls[0]).toEqual([path.join(dir, 'servers'), '/grant', '*S-1-5-32-545:(OI)(CI)RX']);
    expect(calls[1]).toEqual([dir, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F']);
  });
});

describe('Ordner mit Verknuepfung ins Leere', () => {
  it('laesst sich weiter auflisten', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-dangling-'));
    await fs.symlink(path.join(root, 'fehlt'), path.join(root, 'tot'), 'junction');
    await fs.writeFile(path.join(root, 'da.txt'), 'x');
    expect((await listDirectory(root)).entries.map((e) => e.name).sort()).toEqual(['da.txt', 'tot']);
    await fs.rm(root, { recursive: true, force: true });
  });
});
