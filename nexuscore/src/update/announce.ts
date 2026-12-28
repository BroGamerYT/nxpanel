import type { ServerRegistry } from '../store/registry.js';
import type { CoreUpdater } from './core-update.js';

/**
 * Sucht auch ohne offene Oberflaeche nach Updates und meldet jede neue Version
 * genau einmal: als Protokolleintrag, aus dem die Glocke (mit Browser-Push)
 * und Discord ihre Meldung machen.
 */

const KEY = 'update.announced';

export async function announceUpdate(updater: Pick<CoreUpdater, 'status'>, registry: ServerRegistry): Promise<boolean> {
  const st = await updater.status();
  if (!st.updateAvailable || !st.latest) return false;
  if (registry.getSetting<string>(KEY) === st.latest.version) return false;
  registry.setSetting(KEY, st.latest.version);
  registry.audit('core.update_available', null, 'standalone', { to: st.latest.version });
  return true;
}

/** Gibt die Funktion zum Beenden zurueck. */
export function watchForUpdates(updater: Pick<CoreUpdater, 'status'>, registry: ServerRegistry, intervalMs = 10 * 60_000, firstMs = 60_000): () => void {
  const check = (): void => void announceUpdate(updater, registry).catch(() => undefined);
  const first = setTimeout(check, firstMs);
  const timer = setInterval(check, intervalMs);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
