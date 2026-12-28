import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEggs, resetEggCache } from '../src/eggs/loader.js';
import { prepareEggImport } from '../src/eggs/import.js';
import { detectVersion, noteConsoleLine, seenVersion } from '../src/games/detect-version.js';
import { ServerRegistry } from '../src/store/registry.js';
import { serverVersion } from '../src/games/server-version.js';
import type { ServerInstanceConfig } from '../src/types.js';

const config = (part: Partial<ServerInstanceConfig>): ServerInstanceConfig => ({ id: 'a', name: 'A', ...part }) as ServerInstanceConfig;

describe('Version in der Kopfzeile', () => {
  it('liest die Version aus der Datei, die das Egg nennt - sonst die Steam-Build-Nummer', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'nx-version-'));
    resetEggCache();
    const eggs = await loadEggs();
    const ark = config({ game: 'ark-survival-ascended', workingDir: dir });
    expect(await detectVersion(ark, eggs)).toBeNull();
    await mkdir(path.join(dir, 'steamapps'));
    await writeFile(path.join(dir, 'steamapps', 'appmanifest_2430930.acf'), '"AppState" { "buildid"  "17000001" }');
    expect(await detectVersion(ark, eggs)).toBe('Build 17000001');
    await mkdir(path.join(dir, 'ShooterGame', 'Saved', 'Logs'), { recursive: true });
    await writeFile(path.join(dir, 'ShooterGame', 'Saved', 'Logs', 'ShooterGame.log'), `[x] ARK Version: 58.1\n${'y'.repeat(2_000_000)}`);
    expect(await detectVersion(ark, eggs)).toBe('58.1');
    await mkdir(path.join(dir, 'logs'));
    await writeFile(path.join(dir, 'logs', 'latest.log'), '[Server thread/INFO]: Starting minecraft server version 1.21.4\n');
    expect(await detectVersion(config({ game: 'minecraft-paper', workingDir: dir }), eggs)).toBe('1.21.4');
    await rm(dir, { recursive: true, force: true });
  });

  it('merkt sich die Version aus der Konsole, wenn das (eigene) Egg es so sagt', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'nx-version-'));
    const registry = await ServerRegistry.open(dir);
    const server = config({ game: 'pc-werkstatt', workingDir: dir, executable: 'x', args: [], ports: [] });
    await registry.add(server);
    const prepared = prepareEggImport({ name: 'PC Werkstatt', startup: './godot', docker_images: { a: 'debian:12' }, version_detect: { console: true, regex: 'PC Werkstatt Server · Version ([0-9.]+)' } } as never);
    const eggs = [{ id: 'pc-werkstatt', name: 'PC Werkstatt', raw: prepared.egg }] as never;
    noteConsoleLine(registry, eggs, 'a', '[x] etwas anderes 9.9');
    expect(seenVersion(registry, server)).toBeNull();
    noteConsoleLine(registry, eggs, 'a', '[2026-12-28 12:05:11] === PC Werkstatt Server · Version 0.1.10 ===');
    expect(seenVersion(registry, server)).toBe('0.1.10');
    expect(seenVersion(registry, { ...server, game: 'anderes' })).toBeNull();
    registry.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it('die installierte Version geht vor, LATEST ist keine Version', () => {
    expect(serverVersion(config({ install: { state: 'done', kind: 'minecraft-paper', version: '1.21.4', variables: { VERSION: 'LATEST' } } }))).toMatchObject({ gameVersion: '1.21.4', serverType: 'Paper' });
    expect(serverVersion(config({ env: { VERSION: 'LATEST', TYPE: 'FABRIC' } }))).toMatchObject({ gameVersion: null, serverType: 'Fabric' });
    expect(serverVersion(config({ env: { VERSION: '1.20.1' } })).gameVersion).toBe('1.20.1');
  });

  it('Steam nennt nur eine Build-Nummer; ohne Angaben steht nichts da', () => {
    expect(serverVersion(config({ install: { state: 'done', kind: 'steamcmd', version: '1234567' } }))).toMatchObject({ gameVersion: 'Build 1234567', serverType: null });
    expect(serverVersion(config({}))).toEqual({ gameVersion: null, serverType: null, modpackName: null, modpackVersion: null });
  });

  it('Modpacks: Name aus der Kennung', () => {
    expect(serverVersion(config({ env: { TYPE: 'MODRINTH', MODRINTH_MODPACK: 'https://modrinth.com/modpack/cobblemon-fabric', MODRINTH_VERSION: '1.6' } }))).toMatchObject({ serverType: 'Modrinth', modpackName: 'Cobblemon Fabric', modpackVersion: '1.6' });
    expect(serverVersion(config({ env: { TYPE: 'AUTO_CURSEFORGE', CF_SLUG: 'all-the-mods-10' } }))).toMatchObject({ serverType: 'CurseForge', modpackName: 'All The Mods 10' });
  });
});
