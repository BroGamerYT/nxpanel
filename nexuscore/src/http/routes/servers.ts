import { publicPorts } from '../../tunnel/public-ports.js';
import type { FastifyInstance } from 'fastify';
import type { HostDriver } from '../../drivers/interface.js';
import type { ServerRegistry } from '../../store/registry.js';
import type { ServerInstanceConfig, ServerState } from '../../types.js';
import { serverConfigSchema } from './schema.js';
import { PathOutsideRootError, resolveInstancePaths, serverRootFor } from '../../protocol/paths.js';
import { loadEggs } from '../../eggs/loader.js';
import { joinCodeOf } from '../../games/join-code.js';
import { routerStates } from '../../system/router-ports.js';
import { getServerMeta } from './settings.js';

/**
 * Serververwaltung: Liste und Registrierung.
 *
 * Die Registrierung schreibt in die Registry des Cores - ein Neustart des
 * Daemons verliert die Instanzen dadurch nicht. Der Treiber bekommt dieselbe
 * Konfiguration und haelt den Laufzeitzustand.
 */
export function registerServerRoutes(
  server: FastifyInstance,
  driver: HostDriver,
  registry: ServerRegistry,
): void {
  server.get('/core/v1/servers', async () => {
    const states = await driver.listServers();
    const eggs = await loadEggs();
    // Name und Spiel kommen aus der Registry: der Master zeigt sie an, ohne /api/v1 zu brauchen
    // (im Knoten-Modus gesperrt). Der Status der dem Treiber bekannten Server bleibt unveraendert.
    const describe = (base: { id: string; status: string; startedAt?: string }, c: ServerInstanceConfig | undefined) => {
      const eggName = c?.game ? (eggs.find((e) => e.id === c.game)?.name ?? c.game) : undefined;
      const joinCode = c ? joinCodeOf(registry, c, eggs, base as ServerState) : undefined;
      return { ...base, ...(joinCode !== undefined ? { joinCode } : {}), ...(c && getServerMeta(registry, c.id).routerPorts ? { router: routerStates.get(c.id) ?? 'waiting' } : {}), ...(c ? { name: c.name } : {}), ...(eggName ? { eggName } : {}), ...(c ? { ports: publicPorts(c.ports) } : {}) };
    };
    const known = new Set(states.map((s) => s.id));
    // Ein Server in der Installation ist beim Treiber noch nicht angemeldet, steht aber in der Registry
    const pending = registry
      .list()
      .filter((c) => !known.has(c.id))
      .map((c) => describe({ id: c.id, status: c.install?.state === 'installing' ? 'installing' : c.install?.state === 'failed' ? 'install_failed' : 'offline' }, c));
    return { servers: [...states.map((s) => describe(s, registry.get(s.id))), ...pending] };
  });

  server.post<{ Body: unknown }>('/core/v1/servers', async (req, reply) => {
    const parsed = serverConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Ungueltige Server-Konfiguration',
        message: parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
          .join('; '),
      });
    }

    const config = parsed.data as ServerInstanceConfig;

    // Block A3: Programm und Arbeitsverzeichnis muessen im Server-Verzeichnis
    // liegen. Beim Docker-Treiber sind beide Angaben Image und Pfad IM
    // Container - dort gibt es auf dem Host nichts zu pruefen.
    if (driver.name !== 'docker') {
      try {
        const paths = await resolveInstancePaths(serverRootFor(registry.dir), config);
        config.executable = paths.executable;
        config.workingDir = paths.workingDir;
      } catch (err) {
        if (err instanceof PathOutsideRootError) {
          return reply.status(400).send({ error: 'Ungueltiger Pfad', message: err.message });
        }
        throw err;
      }
    }

    if (registry.get(config.id)) {
      return reply.status(409).send({
        error: 'Server existiert bereits',
        message: `Server "${config.id}" existiert bereits.`,
      });
    }

    // Erst persistent speichern, dann in den Treiber aufnehmen. Schlaegt der
    // Treiber fehl, wird der Registry-Eintrag wieder zurueckgenommen.
    try {
      await registry.add(config);
    } catch (err) {
      return reply.status(409).send({ error: (err as Error).message });
    }

    try {
      const state = await driver.registerServer(config);
      registry.audit('server.create', config.id, 'panel', { name: config.name, game: config.game });
      return reply.status(201).send({ status: 'created', state });
    } catch (err) {
      await registry.remove(config.id);
      return reply.status(400).send({ error: (err as Error).message });
    }
  });
}
