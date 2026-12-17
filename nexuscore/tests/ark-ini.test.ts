import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyConfigFiles } from '../src/docker/config-apply.js';

const temps: string[] = [];
afterEach(async () => {
  for (const d of temps.splice(0)) await fs.rm(d, { recursive: true, force: true });
});

describe('ARK: Survival Ascended INI-Konfiguration', () => {
  it('erzeugt vollstaendige GameUserSettings.ini & Game.ini und behaelt Nutzer-Aenderungen bei Neustarts', async () => {
    const eggPath = path.resolve(import.meta.dirname, '../../eggs/ark-survival-ascended.json');
    const egg = JSON.parse(await fs.readFile(eggPath, 'utf8'));
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-ark-ini-'));
    temps.push(root);

    const ctx = {
      variables: {
        SESSION_NAME: 'Test ARK Server',
        ADMIN_PASSWORD: 'SecretAdminPassword123',
        SERVER_PASSWORD: '',
        PVE_MODE: 'True',
        XP_MULTIPLIER: '2.0',
        TAMING_SPEED: '5.0',
        HARVEST_AMOUNT: '3.0',
        DINO_DAMAGE: '1.0',
        ACTIVE_MODS: '928621',
        RCON_PORT: '27020',
        MAX_PLAYERS: '40',
      },
      ramMb: 12288,
      ip: '0.0.0.0',
      port: 7777,
      ports: { game: 7777, rcon: 27020 },
      serverDir: root,
      serverName: 'Test ARK Server',
    };

    const logs: string[] = [];
    await applyConfigFiles(root, egg.config_files, ctx, (l) => logs.push(l));

    const gusPath = path.join(root, 'ShooterGame/Saved/Config/WindowsServer/GameUserSettings.ini');
    const gamePath = path.join(root, 'ShooterGame/Saved/Config/WindowsServer/Game.ini');
    const gus = await fs.readFile(gusPath, 'utf8');
    const game = await fs.readFile(gamePath, 'utf8');

    // GameUserSettings.ini pruefen
    expect(gus).toContain('[SessionSettings]');
    expect(gus).toContain('SessionName=Test ARK Server');
    expect(gus).toContain('[ServerSettings]');
    expect(gus).toContain('ServerAdminPassword=SecretAdminPassword123');
    expect(gus).toContain('OverrideOfficialDifficulty=5.0');
    expect(gus).toContain('AlwaysAllowStructurePickup=True');
    expect(gus).toContain('[/Script/Engine.GameSession]');
    expect(gus).toContain('MaxPlayers=40');
    expect(gus).toContain('[MessageOfTheDay]');
    expect(gus).toContain('Duration=20');

    // Game.ini pruefen
    expect(game).toContain('[/Script/ShooterGame.ShooterGameMode]');
    expect(game).toContain('MatingIntervalMultiplier=1.0');
    expect(game).toContain('EggHatchSpeedMultiplier=1.0');
    expect(game).toContain('BabyMatureSpeedMultiplier=1.0');
    expect(game).toContain('bAutoUnlockAllEngrams=False');
    expect(game).toContain('PerLevelStatsMultiplier_Player[0]=1.0');
    expect(game).toContain('PerLevelStatsMultiplier_DinoTamed[7]=1.0');
    expect(game).toContain('PerLevelStatsMultiplier_DinoWild[8]=1.0');

    // Nutzer aendert Werte in beiden INI-Dateien
    await fs.writeFile(gusPath, gus.replace('OverrideOfficialDifficulty=5.0', 'OverrideOfficialDifficulty=8.0'), 'utf8');
    await fs.writeFile(
      gamePath,
      game
        .replace('MatingIntervalMultiplier=1.0', 'MatingIntervalMultiplier=0.25')
        .replace('PerLevelStatsMultiplier_Player[7]=1.0', 'PerLevelStatsMultiplier_Player[7]=5.0'),
      'utf8',
    );

    // Zweiter Start: defaults duerfen Nutzer-Aenderungen NICHT ueberschreiben oder duplizieren!
    ctx.variables.SESSION_NAME = 'Umbenannter ARK Server';
    logs.length = 0;
    await applyConfigFiles(root, egg.config_files, ctx, (l) => logs.push(l));

    const gus2 = await fs.readFile(gusPath, 'utf8');
    const game2 = await fs.readFile(gamePath, 'utf8');

    expect(gus2).toContain('SessionName=Umbenannter ARK Server');
    expect(gus2).toContain('OverrideOfficialDifficulty=8.0');
    expect(gus2.match(/OverrideOfficialDifficulty=/g)?.length).toBe(1);

    expect(game2).toContain('MatingIntervalMultiplier=0.25');
    expect(game2.match(/MatingIntervalMultiplier=/g)?.length).toBe(1);
    expect(game2).toContain('PerLevelStatsMultiplier_Player[7]=5.0');
    expect(game2.match(/PerLevelStatsMultiplier_Player\[7\]=/g)?.length).toBe(1);

    // Dritter Start ohne Aenderungen: komplett idempotent (nichts geaendert)
    logs.length = 0;
    await applyConfigFiles(root, egg.config_files, ctx, (l) => logs.push(l));
    expect(logs).toEqual([]);
  });

  it('hat fuer jeden einzelnen ARK-INI-Schluessel eine DE- und EN-Beschreibung im Konfig-Formular', async () => {
    const { getConfigDescription } = await import('../../web/src/lib/configDescriptions.js');
    const eggPath = path.resolve(import.meta.dirname, '../../eggs/ark-survival-ascended.json');
    const egg = JSON.parse(await fs.readFile(eggPath, 'utf8'));
    const missing: string[] = [];
    for (const [file, spec] of Object.entries(egg.config_files as Record<string, { find?: Record<string, unknown>; defaults?: Record<string, unknown> }>)) {
      for (const rawKey of [...Object.keys(spec.find ?? {}), ...Object.keys(spec.defaults ?? {})]) {
        const prop = rawKey.replace(/^\[[^\]]+\]\./, '').split('.').pop()!;
        if (!getConfigDescription(prop, 'de') || !getConfigDescription(prop, 'en')) {
          missing.push(`${path.basename(file)}:${prop}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
