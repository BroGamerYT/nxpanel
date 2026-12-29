import type { HostDriver } from '../drivers/interface.js';
import { getServerMeta } from '../http/routes/settings.js';
import { logger } from '../logger.js';
import type { EventBus } from '../protocol/events.js';
import type { ServerRegistry } from '../store/registry.js';
import { publicPorts } from '../tunnel/public-ports.js';
import { findGateway, isPrivateIpv4, UpnpError, type Gateway, type Protocol } from './upnp.js';

/**
 * Ports am Router automatisch freigeben, solange ein Server laeuft (je Server einzuschalten, Standard: aus).
 *
 * Nur Spielports (siehe publicPorts), immer mit derselben Nummer aussen und innen. Freigaben, die der Core nicht selbst
 * angelegt hat, werden weder ueberschrieben noch entfernt. Sie laufen nach LEASE_S ab und werden vorher erneuert: faellt der
 * Rechner aus, schliesst der Router die Ports von selbst.
 */

export const LEASE_S = 3600;
const RENEW_MS = 20 * 60_000;
const START_MS = 15_000;
const OWNED = 'router.ports';
const LABEL = 'NexusCore';

export const ROUTER_STATES = ['open', 'taken', 'no_router', 'refused', 'no_public_ip'] as const;
export type RouterState = (typeof ROUTER_STATES)[number];
export const isRouterState = (v: unknown): v is RouterState => ROUTER_STATES.includes(v as RouterState);

/** Stand je Server fuer die Anzeige. */
export const routerStates = new Map<string, RouterState>();

const TEXT: Record<RouterState, string> = {
  open: 'Ports am Router freigegeben.',
  taken: 'Am Router ist der Port schon für ein anderes Gerät oder von Hand vergeben - der Core ändert daran nichts.',
  no_router: 'Kein Router gefunden, der Freigaben annimmt (UPnP ist dort aus oder nicht erreichbar).',
  refused: 'Der Router lehnt die Freigabe ab. FRITZ!Box: beim Gerät „Selbstständige Portfreigaben“ erlauben.',
  no_public_ip: 'Ports freigegeben, aber der Anschluss hat keine eigene öffentliche IPv4-Adresse - Spieler kommen so nicht herein.',
};

interface Owned { serverId: string; port: number; protocol: Protocol }
const same = (a: Owned, b: Owned): boolean => a.port === b.port && a.protocol === b.protocol;

export class RouterPorts {
  private off: (() => void) | null = null;
  private timer: NodeJS.Timeout | null = null;
  private soon: NodeJS.Timeout | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly o: { registry: ServerRegistry; driver: HostDriver; bus: EventBus; find?: () => Promise<Gateway | null> }) {}

  start(): void {
    if (this.off) return;
    this.off = this.o.bus.on((e) => {
      if (e.type === 'state' && ['running', 'offline', 'error'].includes(e.state.status)) this.changed();
    });
    this.timer = setInterval(() => void this.sync(), RENEW_MS);
    this.timer.unref();
    this.changed(START_MS);
  }

  stop(): void {
    this.off?.();
    this.off = null;
    if (this.timer) clearInterval(this.timer);
    if (this.soon) clearTimeout(this.soon);
    this.timer = this.soon = null;
  }

  /** Etwas hat sich geaendert (Server an/aus, Schalter, Ports): bald abgleichen. */
  changed(delayMs = 1_000): void {
    if (!this.off || this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = null;
      void this.sync();
    }, delayMs);
    this.soon.unref();
  }

  sync(): Promise<void> {
    this.queue = this.queue.then(() => this.run()).catch((err: unknown) => logger.warn({ err }, 'Portfreigabe am Router fehlgeschlagen'));
    return this.queue;
  }

  private async run(): Promise<void> {
    const { registry, driver } = this.o;
    const running = new Set((await driver.listServers()).filter((s) => s.status === 'running').map((s) => s.id));
    const wanted = new Map<string, Owned[]>();
    for (const c of registry.list()) {
      if (!running.has(c.id) || !getServerMeta(registry, c.id).routerPorts) continue;
      const ports = publicPorts(c.ports).filter((p) => p.port >= 1024).map((p) => ({ serverId: c.id, ...p }));
      if (ports.length) wanted.set(c.id, ports);
    }
    for (const id of routerStates.keys()) if (!wanted.has(id)) routerStates.delete(id);
    let owned = registry.getSetting<Owned[]>(OWNED) ?? [];
    if (!wanted.size && !owned.length) return;

    const gateway = await (this.o.find ?? findGateway)();
    if (!gateway) {
      for (const id of wanted.keys()) this.report(id, 'no_router');
      return;
    }
    const save = (next: Owned[]): void => {
      owned = next;
      registry.setSetting(OWNED, next);
    };

    const all = [...wanted.values()].flat();
    for (const old of owned.filter((x) => !all.some((w) => same(w, x)))) {
      try {
        const now = await gateway.get(old.port, old.protocol);
        if (now && now.client === gateway.localAddress && now.description.startsWith(LABEL)) await gateway.remove(old.port, old.protocol);
        save(owned.filter((x) => x !== old));
        registry.audit('router.port_close', old.serverId, 'core', { port: old.port, protocol: old.protocol });
      } catch (err) {
        // Bleibt vorgemerkt: beim naechsten Abgleich noch einmal, spaetestens laeuft die Freigabe ab
        logger.warn({ err, port: old.port }, 'Freigabe am Router nicht entfernt');
      }
    }

    const external = wanted.size ? await gateway.externalAddress().catch(() => null) : null;
    for (const [id, ports] of wanted) {
      let state: RouterState = external && isPrivateIpv4(external) ? 'no_public_ip' : 'open';
      for (const p of ports) {
        const result = await this.open(gateway, p);
        if (result === 'added' && !owned.some((x) => same(x, p))) {
          save([...owned, p]);
          registry.audit('router.port_open', id, 'core', { port: p.port, protocol: p.protocol });
        }
        if (result === 'taken' || result === 'refused') state = result;
      }
      this.report(id, state);
    }
  }

  private async open(gateway: Gateway, p: Owned): Promise<'added' | 'present' | 'taken' | 'refused'> {
    try {
      const now = await gateway.get(p.port, p.protocol);
      if (now && now.client !== gateway.localAddress) return 'taken';
      // Von Hand angelegt und passend: so lassen
      if (now && !now.description.startsWith(LABEL)) return now.port === p.port ? 'present' : 'taken';
      try {
        await gateway.add(p.port, p.protocol, LABEL, LEASE_S);
      } catch (err) {
        if (!(err instanceof UpnpError) || err.code !== 725) throw err;
        // Dieser Router kennt nur Freigaben ohne Ablauf
        await gateway.add(p.port, p.protocol, LABEL, 0);
      }
      return 'added';
    } catch (err) {
      logger.warn({ err, port: p.port }, 'Router nimmt die Freigabe nicht an');
      return err instanceof UpnpError && err.code === 718 ? 'taken' : 'refused';
    }
  }

  private report(serverId: string, state: RouterState): void {
    if (routerStates.get(serverId) === state) return;
    routerStates.set(serverId, state);
    this.o.bus.emit({ type: 'console', serverId, line: `[Router] ${TEXT[state]}`, stream: state === 'open' ? 'stdout' : 'stderr', ts: new Date().toISOString() });
  }
}
