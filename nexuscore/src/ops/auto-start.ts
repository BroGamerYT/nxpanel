import type { HostDriver } from '../drivers/interface.js';
import { getServerMeta } from '../http/routes/settings.js';
import { logger } from '../logger.js';
import type { EventBus } from '../protocol/events.js';
import type { ServerRegistry } from '../store/registry.js';

/**
 * Autostart: Server, die vor einem Neustart des Rechners (oder des Cores) liefen, wieder starten - wenn es fuer den Server
 * eingeschaltet ist.
 *
 * Dafuer merkt sich der Core je Server, ob er laufen soll: ja, sobald er laeuft; nein, sobald ihn jemand stoppt. Endet ein
 * Spiel von selbst sauber (z. B. "stop" in der Konsole), gilt das erst nach OFF_GRACE_MS: faehrt der Rechner herunter, endet
 * das Spiel oft kurz vor dem Core, und das ist kein Stopp. Ein Absturz aendert nichts.
 */

export const START_DELAY_MS = 10_000;
export const PAUSE_MS = 5_000;
export const RETRY_MS = 30_000;
export const OFF_GRACE_MS = 60_000;
const ATTEMPTS = 3;

export const wantedKey = (id: string): string => `server.${id}.wanted`;

export interface AutoStartOptions {
  registry: ServerRegistry;
  bus: EventBus;
  driver: HostDriver;
  start: (serverId: string) => Promise<unknown>;
  times?: { delay: number; pause: number; retry: number; grace: number };
}

export class AutoStart {
  private off: (() => void) | null = null;
  private stopped = false;
  private readonly timers = new Set<NodeJS.Timeout>();
  private readonly ending = new Map<string, NodeJS.Timeout>();
  /** In diesem Lauf des Cores schon laufend gesehen - "offline" direkt nach dem Hochfahren ist kein Ende. */
  private readonly seen = new Set<string>();
  private readonly times: NonNullable<AutoStartOptions['times']>;

  constructor(private readonly o: AutoStartOptions) {
    this.times = o.times ?? { delay: START_DELAY_MS, pause: PAUSE_MS, retry: RETRY_MS, grace: OFF_GRACE_MS };
  }

  start(): void {
    if (this.off) return;
    const { bus, driver } = this.o;
    // Stopps kommen auf mehreren Wegen (Oberflaeche, Hauptrechner, Zeitplan, Not-Aus) - alle enden beim Treiber.
    // Das Beenden des Cores nutzt driver.shutdown() und zaehlt damit nicht als Stopp.
    const { startServer, stopServer, killServer } = driver;
    const wrap = (run: HostDriver['stopServer']): HostDriver['stopServer'] => async (id) => {
      this.want(id, false);
      return run.call(driver, id);
    };
    // Schon beim Start merken: die Zustandsabfrage sieht ihn erst Sekunden spaeter, ein Neustart dazwischen wuerde ihn vergessen
    driver.startServer = async (id) => {
      const before = this.o.registry.getSetting<boolean>(wantedKey(id)) ?? false;
      this.want(id, true);
      try {
        return await startServer.call(driver, id);
      } catch (err) {
        if (!before) this.want(id, false);
        throw err;
      }
    };
    driver.stopServer = wrap(stopServer);
    driver.killServer = wrap(killServer);
    const offBus = bus.on((e) => {
      if (e.type !== 'state') return;
      clearTimeout(this.ending.get(e.serverId));
      this.ending.delete(e.serverId);
      if (e.state.status === 'running') {
        this.seen.add(e.serverId);
        this.want(e.serverId, true);
      } else if (e.state.status === 'offline' && this.seen.has(e.serverId)) {
        const timer = setTimeout(() => {
          this.ending.delete(e.serverId);
          this.want(e.serverId, false);
        }, this.times.grace);
        timer.unref();
        this.ending.set(e.serverId, timer);
      }
    });
    this.off = () => {
      offBus();
      driver.startServer = startServer;
      driver.stopServer = stopServer;
      driver.killServer = killServer;
    };
    void this.startAll().catch((err: unknown) => logger.warn({ err }, 'Autostart fehlgeschlagen'));
  }

  stop(): void {
    this.stopped = true;
    this.off?.();
    this.off = null;
    for (const t of [...this.timers, ...this.ending.values()]) clearTimeout(t);
    this.timers.clear();
    this.ending.clear();
  }

  private want(id: string, on: boolean): void {
    const { registry } = this.o;
    if (!registry.get(id) || (registry.getSetting<boolean>(wantedKey(id)) ?? false) === on) return;
    registry.setSetting(wantedKey(id), on);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        resolve();
      }, ms);
      timer.unref();
      this.timers.add(timer);
    });
  }

  /** Noch gewollt und wirklich aus? Bei jedem Versuch neu geprueft: inzwischen kann jemand gestartet, gestoppt oder geloescht haben. */
  private async due(id: string): Promise<boolean> {
    const { registry, driver } = this.o;
    const c = registry.get(id);
    if (this.stopped || !c || (c.install && c.install.state !== 'done')) return false;
    // Lief in diesem Lauf des Cores schon: was danach passiert, geht den Autostart nichts mehr an
    if (this.seen.has(id)) return false;
    if (!getServerMeta(registry, id).autoStart || !registry.getSetting<boolean>(wantedKey(id))) return false;
    const state = (await driver.listServers()).find((s) => s.id === id);
    return !state || state.status === 'offline' || state.status === 'error';
  }

  private async startAll(): Promise<void> {
    const { registry } = this.o;
    await this.wait(this.times.delay);
    let open = registry.list().map((c) => c.id);
    for (let attempt = 1; attempt <= ATTEMPTS && open.length; attempt++) {
      if (attempt > 1) await this.wait(this.times.retry);
      const failed: string[] = [];
      for (const id of open) {
        if (!(await this.due(id))) continue;
        try {
          await this.o.start(id);
          registry.audit('server.auto_start', id, 'core', { attempt });
        } catch (err) {
          failed.push(id);
          logger.warn({ err, serverId: id, attempt }, 'Autostart eines Servers fehlgeschlagen');
          if (attempt === ATTEMPTS) registry.audit('server.auto_start_failed', id, 'core', { error: err instanceof Error ? err.message : String(err) });
        }
        // Nacheinander, damit nicht alle Spiele gleichzeitig laden
        await this.wait(this.times.pause);
      }
      open = failed;
    }
  }
}
