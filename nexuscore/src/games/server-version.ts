import type { ServerInstanceConfig } from '../types.js';

/** Was die Kopfzeile und die Serverliste zur Version anzeigen. */
export interface ServerVersion {
  gameVersion: string | null;
  serverType: string | null;
  modpackName: string | null;
  modpackVersion: string | null;
}

const TYPES: Record<string, string> = {
  PAPER: 'Paper', PURPUR: 'Purpur', FABRIC: 'Fabric', FORGE: 'Forge', NEOFORGE: 'NeoForge', VANILLA: 'Vanilla',
  FOLIA: 'Folia', QUILT: 'Quilt', MOHIST: 'Mohist', ARCLIGHT: 'Arclight', SPIGOT: 'Spigot',
};

const title = (slug: string): string | null =>
  slug.split(/[-_]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ') || null;

/** "LATEST" ist keine Version, sondern ein Wunsch. */
const fixed = (value: string | undefined): string | null => (value && !/^(latest|snapshot)$/i.test(value.trim()) ? value.trim() : null);

/**
 * Zuerst zaehlt, was wirklich installiert wurde; erst danach die Variablen.
 * Bei SteamCMD ist das die Build-Nummer - eine Versionsnummer nennt Steam nicht.
 */
export function serverVersion(c: ServerInstanceConfig): ServerVersion {
  const vars: Record<string, string> = { ...(c.env ?? {}), ...(c.install?.variables ?? {}) };
  const kind = c.install?.kind;
  const installed = c.install?.version;
  const gameVersion = installed
    ? kind === 'steamcmd' ? `Build ${installed}` : installed
    : fixed(vars.VERSION) ?? fixed(vars.GAME_VERSION) ?? fixed(vars.MINECRAFT_VERSION);

  const type = (vars.TYPE ?? '').toUpperCase();
  if (type === 'AUTO_CURSEFORGE' || vars.CF_SLUG) {
    return { gameVersion, serverType: 'CurseForge', modpackName: title(vars.CF_SLUG ?? ''), modpackVersion: vars.CF_FILE_ID?.trim() || null };
  }
  if (type === 'MODRINTH' || vars.MODRINTH_MODPACK) {
    const slug = (vars.MODRINTH_MODPACK ?? '').split('/').pop()!.replace(/\.mrpack$/i, '');
    return { gameVersion, serverType: 'Modrinth', modpackName: title(slug), modpackVersion: vars.MODRINTH_VERSION?.trim() || null };
  }
  if (type === 'FTBA' || vars.FTB_MODPACK_ID) {
    return { gameVersion, serverType: 'FTB', modpackName: vars.FTB_MODPACK_ID ? `FTB Pack #${vars.FTB_MODPACK_ID}` : null, modpackVersion: vars.FTB_MODPACK_VERSION_ID?.trim() || null };
  }
  const serverType = type ? TYPES[type] ?? vars.TYPE! : kind === 'minecraft-paper' ? 'Paper' : kind === 'minecraft-vanilla' ? 'Vanilla' : null;
  return { gameVersion, serverType, modpackName: null, modpackVersion: null };
}
