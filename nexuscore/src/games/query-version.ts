import type { HostDriver } from '../drivers/interface.js';
import { logger } from '../logger.js';
import type { ServerRegistry } from '../store/registry.js';
import type { ServerInstanceConfig } from '../types.js';
import { a2sVersion } from './a2s.js';
import { serverListPing } from './minecraft.js';

/**
 * Den laufenden Server selbst nach seiner Version fragen: Minecraft ueber die Serverliste, sonst die Steam-Abfrage (A2S)
 * auf seinen UDP-Ports. Die letzte Antwort bleibt gespeichert, damit sie auch bei gestopptem Server stehen bleibt.
 */
const setting = (serverId: string): string => `version.query.${serverId}`;

export function queriedVersion(registry: ServerRegistry, c: ServerInstanceConfig): string | null {
  const known = registry.getSetting<{ game: string; value: string }>(setting(c.id));
  return known && known.game === c.game ? known.value : null;
}

/** Abfrage-Port zuerst, dann die uebrigen UDP-Ports - hoechstens vier. */
function udpPorts(c: ServerInstanceConfig): number[] {
  const udp = c.ports.filter((p) => p.protocol === 'udp');
  const named = udp.filter((p) => /query/i.test(p.name));
  const fromEnv = Number(c.env?.['QUERY_PORT'] ?? c.install?.variables?.['QUERY_PORT']);
  const all = [...(Number.isInteger(fromEnv) && fromEnv > 0 && fromEnv < 65536 ? [fromEnv] : []), ...named.map((p) => p.hostPort), ...udp.map((p) => p.hostPort)];
  return [...new Set(all)].slice(0, 4);
}

async function ask(c: ServerInstanceConfig): Promise<string | null> {
  if (/minecraft/i.test(c.game ?? '') || c.install?.kind?.startsWith('minecraft')) {
    const port = c.ports.find((p) => p.protocol === 'tcp')?.hostPort;
    if (port) {
      const name = await serverListPing('127.0.0.1', port).then((r) => r.version, () => null);
      // Paper antwortet "Paper 1.21.4" - der Typ steht schon daneben
      if (name) return /\d+\.\d+(\.\d+)?/.exec(name)?.[0] ?? null;
    }
  }
  for (const port of udpPorts(c)) {
    const version = await a2sVersion('127.0.0.1', port);
    if (version) return version;
  }
  return null;
}

export async function queryVersions(driver: Pick<HostDriver, 'listServers'>, registry: ServerRegistry): Promise<void> {
  const running = new Set((await driver.listServers()).filter((s) => s.status === 'running').map((s) => s.id));
  await Promise.all(
    registry.list().filter((c) => running.has(c.id)).map(async (c) => {
      const value = await ask(c);
      if (value && value !== queriedVersion(registry, c)) registry.setSetting(setting(c.id), { game: c.game, value });
    }),
  );
}

export function watchQueryVersions(driver: Pick<HostDriver, 'listServers'>, registry: ServerRegistry, everyMs = 60_000): () => void {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    queryVersions(driver, registry)
      .catch((err: unknown) => logger.warn({ err }, 'Versionsabfrage fehlgeschlagen'))
      .finally(() => (busy = false));
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
