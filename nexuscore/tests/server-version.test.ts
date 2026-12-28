import { describe, expect, it } from 'vitest';
import { serverVersion } from '../src/games/server-version.js';
import type { ServerInstanceConfig } from '../src/types.js';

const config = (part: Partial<ServerInstanceConfig>): ServerInstanceConfig => ({ id: 'a', name: 'A', ...part }) as ServerInstanceConfig;

describe('Version in der Kopfzeile', () => {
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
