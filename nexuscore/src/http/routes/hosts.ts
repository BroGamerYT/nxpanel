import { registerHostFileRoutes } from './host-files.js';
import os from 'node:os';
import { CORE_VERSION } from '../../version.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { IngressError, type PlayerIngress } from '../../tunnel/ingress.js';
import { publicHostOf } from '../../network.js';
import { z } from 'zod';
import type { HostDriver } from '../../drivers/interface.js';
import { getSystemMetrics } from '../../system/monitor.js';
import type { ServerRegistry } from '../../store/registry.js';
import { HostError, type RemoteHosts } from '../../hosts/remote.js';

/**
 * Hosts (Admin). Dieser Rechner ist immer der Host "local". Andere Cores lassen sich koppeln (Adresse + Token): dann
 * zeigt dieser Core ihren Status und ihre Server und kann dort Server anlegen, starten, stoppen und beenden - mehr nicht.
 * Ohne Kopplung ist jeder Core eigenstaendig.
 */

const LOCAL_ID = 'local';

const createBody = z.object({
  name: z.string().trim().min(1).max(64),
  address: z.string().trim().min(1).max(300),
  token: z.string().min(1).max(512),
  pin: z.string().trim().max(32).optional(),
});
const patchBody = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  address: z.string().trim().min(1).max(300).optional(),
  token: z.string().min(1).max(512).optional(),
});
const tunnelBody = z.object({ name: z.string().trim().min(1).max(64), nodeId: z.string().trim().min(1).max(64) });
const powerBody = z.object({ action: z.enum(['start', 'stop', 'kill']) });
const serverBody = z.object({
  name: z.string().trim().min(1).max(64),
  eggId: z.string().trim().min(1).max(100),
  ramMb: z.number().int().min(64).max(1_048_576).optional(),
  cpuPercent: z.number().int().min(1).max(10_000).optional(),
  diskMb: z.number().int().min(64).max(1_048_576).optional(),
  variables: z.record(z.string(), z.string()).optional(),
  imageKey: z.string().trim().max(100).optional(),
});

export function registerHostRoutes(server: FastifyInstance, deps: { registry: ServerRegistry; driver: HostDriver; dataDir: string; remote: RemoteHosts; ingress?: PlayerIngress | undefined; connectionStillValid: (req: FastifyRequest) => boolean }): void {
  const { registry, driver, dataDir, remote, ingress, connectionStillValid } = deps;
  registerHostFileRoutes(server, { registry, remote, ingress });
  const fail = (reply: FastifyReply, status: number, message: string, code: string): FastifyReply => reply.status(status).send({ error: message, message, code });
  const guarded = async <T>(reply: FastifyReply, run: () => T | Promise<T>): Promise<T | FastifyReply> => {
    try {
      return await run();
    } catch (err) {
      if (err instanceof HostError) return fail(reply, err.statusCode, err.message, err.code);
      throw err;
    }
  };
  const isLocal = (id: string): boolean => id === LOCAL_ID;
  const notFound = (reply: FastifyReply): FastifyReply => fail(reply, 404, 'Host nicht gefunden', 'not_found');
  const localOnly = (reply: FastifyReply): FastifyReply => fail(reply, 400, 'Das ist dieser Rechner - dafür gelten die normalen Server-Routen.', 'local_host');

  async function hostRow() {
    const m = await getSystemMetrics(dataDir);
    return {
      id: LOCAL_ID,
      name: os.hostname(),
      type: 'local' as const,
      address: `Dieser Rechner (${driver.name})`,
      runtime: driver.name,
      status: 'online' as const,
      certFingerprint: null,
      offer: null,
      lastSeenAt: new Date().toISOString(),
      ramTotalMb: m.totalMemoryMb,
      ramUsedMb: m.usedMemoryMb,
      diskTotalMb: Math.round(m.diskTotalGb * 1024),
      diskUsedMb: Math.round((m.diskTotalGb - m.diskFreeGb) * 1024),
      cpuPercent: m.cpuUsagePercent,
      servers: registry.list().length,
    };
  }

  server.get('/api/v1/admin/hosts', async () => ({ hosts: [await hostRow(), ...remote.list()] }));

  server.post<{ Body: unknown }>('/api/v1/admin/hosts', async (req, reply) => {
    const body = createBody.safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, body.error.issues[0]?.message ?? 'Ungültige Anfrage', 'invalid_request');
    return guarded(reply, async () => {
      const host = await remote.create(body.data);
      registry.audit('host.create', null, 'standalone', { name: host.name, address: host.address });
      return { host };
    });
  });

  // Knoten, die sich selbst per Tunnel verbunden haben
  server.get('/api/v1/admin/hosts/tunnel-nodes', async () => ({ nodes: remote.tunnelNodes() }));

  server.post<{ Body: unknown }>('/api/v1/admin/hosts/tunnel', async (req, reply) => {
    const body = tunnelBody.safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, body.error.issues[0]?.message ?? 'Ungültige Anfrage', 'invalid_request');
    return guarded(reply, async () => {
      const host = await remote.createTunnel(body.data);
      registry.audit('host.create', null, 'standalone', { name: host.name, address: host.address });
      return { host };
    });
  });

  server.patch<{ Params: { id: string }; Body: unknown }>('/api/v1/admin/hosts/:id', async (req, reply) => {
    if (isLocal(req.params.id)) return fail(reply, 400, 'Der lokale Host kann nicht geändert werden', 'local_host');
    const body = patchBody.safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, body.error.issues[0]?.message ?? 'Ungültige Anfrage', 'invalid_request');
    return guarded(reply, async () => {
      const host = await remote.update(req.params.id, body.data);
      registry.audit('host.update', null, 'standalone', { hostId: host.id, ...(body.data.name !== undefined ? { name: body.data.name } : {}), ...(body.data.token !== undefined ? { token: 'geändert' } : {}) });
      return { host };
    });
  });

  server.delete<{ Params: { id: string } }>('/api/v1/admin/hosts/:id', async (req, reply) => {
    if (isLocal(req.params.id)) return fail(reply, 400, 'Der lokale Host kann nicht entfernt werden', 'local_host');
    return guarded(reply, () => {
      const nodeId = remote.has(req.params.id) ? remote.nodeIdOf(req.params.id) : null;
      remote.delete(req.params.id);
      if (nodeId) ingress?.removeNode(nodeId);
      registry.audit('host.delete', null, 'standalone', { hostId: req.params.id });
      return { ok: true };
    });
  });

  server.post<{ Params: { id: string } }>('/api/v1/admin/hosts/:id/check', async (req, reply) => {
    if (isLocal(req.params.id)) return { host: await hostRow() };
    return guarded(reply, async () => ({ host: await remote.refresh(req.params.id) }));
  });

  server.post<{ Params: { id: string }; Body: unknown }>('/api/v1/admin/hosts/:id/update', async (req, reply) => {
    if (isLocal(req.params.id)) return localOnly(reply);
    const force = (req.body as { force?: unknown } | null)?.force === true;
    return guarded(reply, async () => {
      const started = await remote.updateCore(req.params.id, CORE_VERSION, force);
      registry.audit('host.update', null, 'standalone', { host: req.params.id, version: started.version, force });
      return { ok: true, version: started.version };
    });
  });

  server.get<{ Params: { id: string } }>('/api/v1/admin/hosts/:id/update', async (req, reply) => {
    if (isLocal(req.params.id)) return localOnly(reply);
    return guarded(reply, () => remote.updateStatus(req.params.id));
  });

  server.get<{ Params: { id: string } }>('/api/v1/admin/hosts/:id/servers', async (req, reply) => {
    if (isLocal(req.params.id)) {
      const states = new Map((await driver.listServers().catch(() => [])).map((s) => [s.id, s.status]));
      return { servers: registry.list().map((c) => ({ id: c.id, name: c.name, game: c.game, status: states.get(c.id) ?? 'offline' })) };
    }
    return guarded(reply, async () => {
      const servers = await remote.servers(req.params.id);
      const nodeId = remote.nodeIdOf(req.params.id);
      if (!nodeId || !ingress) return { servers };
      // Freigaben fuer Spieler: unter welchem Port des Hauptrechners ein Server erreichbar ist
      return {
        publicHost: publicHostOf(registry),
        servers: servers.map((s) => {
          const found = ingress.find(nodeId, s.id)?.ports ?? [];
          return { ...s, public: [...new Set(found.map((x) => x.public))], publicUdp: found.some((x) => x.protocol === 'udp') };
        }),
      };
    });
  });

  // ---- Auf einem gekoppelten Core: Server anlegen, starten, stoppen, beenden

  server.post<{ Params: { id: string }; Body: unknown }>('/api/v1/admin/hosts/:id/servers', async (req, reply) => {
    if (isLocal(req.params.id)) return localOnly(reply);
    if (!remote.has(req.params.id)) return notFound(reply);
    const body = serverBody.safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, body.error.issues[0]?.message ?? 'Ungültige Anfrage', 'invalid_request');
    return guarded(reply, async () => {
      const res = await remote.createServer(req.params.id, body.data);
      registry.audit('host.server_create', null, 'standalone', { hostId: req.params.id, name: body.data.name, eggId: body.data.eggId });
      reply.status(201);
      return { ok: true, ...res };
    });
  });

  // Live-Konsole eines Servers auf einem Tunnel-Knoten (WebSocket): Ausgabe als {type:'log'|'status'}, Eingabe {type:'command', data}
  server.get<{ Params: { id: string; serverId: string } }>('/api/v1/admin/hosts/:id/servers/:serverId/console', { websocket: true }, (socket, req) => {
    const { id, serverId } = req.params;
    const bye = (code: number, message: string): void => {
      socket.send(JSON.stringify({ type: 'error', message }));
      socket.close(code, message.slice(0, 100));
    };
    if (isLocal(id) || !remote.has(id)) return bye(1008, 'Host nicht gefunden');
    let rest = '';
    let close: () => void;
    try {
      close = remote.openConsole(id, serverId, {
        onData: (data, ack) => {
          // Sitzung lebt lange: gesperrt, abgemeldet oder per Not-Aus ausgeloggt beendet die Konsole sofort,
          // nicht erst beim naechsten Ereignis (wie bei der lokalen Konsole in live.ts).
          if (!connectionStillValid(req)) {
            bye(1008, 'Sitzung beendet');
            return close();
          }
          rest += data.toString('utf8');
          const lines = rest.split('\n');
          rest = lines.pop() ?? '';
          if (rest.length > 65_536) rest = '';
          for (const l of lines) if (l.trim()) socket.send(l.replace(/^\{"t":/, '{"type":'));
          ack();
        },
        onClose: (reason) => {
          if (socket.readyState === socket.OPEN) {
            socket.send(JSON.stringify({ type: 'closed', reason }));
            socket.close(1000, reason);
          }
        },
      });
    } catch (err) {
      return bye(1011, err instanceof Error ? err.message : 'Fehler');
    }
    // Auch ohne Ausgabe vom Server regelmaessig pruefen, ob die Sitzung noch gilt (z. B. still gesperrter Server).
    const check = setInterval(() => {
      if (!connectionStillValid(req)) {
        bye(1008, 'Sitzung beendet');
        close();
      }
    }, 5000);
    socket.on('message', (raw) => {
      if (!connectionStillValid(req)) {
        bye(1008, 'Sitzung beendet');
        return close();
      }
      let msg: { type?: unknown; data?: unknown };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (msg.type !== 'command' || typeof msg.data !== 'string' || !msg.data.trim() || msg.data.length > 1000) return;
      const command = msg.data.trim();
      remote.command(id, serverId, command).then(
        () => registry.audit('host.server_command', null, 'standalone', { hostId: id, serverId, command: command.slice(0, 200) }),
        (err: unknown) => socket.send(JSON.stringify({ type: 'error', message: err instanceof Error ? err.message : 'Befehl fehlgeschlagen' })),
      );
    });
    socket.on('close', () => {
      clearInterval(check);
      close();
    });
  });

  server.delete<{ Params: { id: string; serverId: string } }>('/api/v1/admin/hosts/:id/servers/:serverId', async (req, reply) => {
    if (isLocal(req.params.id)) return localOnly(reply);
    if (!remote.has(req.params.id)) return notFound(reply);
    return guarded(reply, async () => {
      await remote.deleteServer(req.params.id, req.params.serverId);
      const gone = remote.nodeIdOf(req.params.id);
      if (gone) ingress?.disable(gone, req.params.serverId);
      registry.audit('host.server_delete', null, 'standalone', { hostId: req.params.id, serverId: req.params.serverId });
      return { ok: true };
    });
  });

  // Fuer Spieler freigeben: der Hauptrechner oeffnet Ports und reicht den Verkehr durch den Tunnel
  server.post<{ Params: { id: string; serverId: string }; Body: unknown }>('/api/v1/admin/hosts/:id/servers/:serverId/forward', async (req, reply) => {
    if (isLocal(req.params.id)) return localOnly(reply);
    if (!remote.has(req.params.id)) return notFound(reply);
    const body = z.object({ enabled: z.boolean(), udp: z.boolean().default(false) }).safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, 'enabled: true oder false', 'invalid_request');
    return guarded(reply, async () => {
      const nodeId = remote.nodeIdOf(req.params.id);
      if (!nodeId || !ingress) return fail(reply, 400, 'Das geht nur mit Rechnern, die sich selbst eingewählt haben.', 'not_tunnel');
      if (!body.data.enabled) {
        ingress.disable(nodeId, req.params.serverId);
        return { ok: true, public: [] };
      }
      const server = (await remote.servers(req.params.id)).find((s) => s.id === req.params.serverId);
      if (!server) return fail(reply, 404, 'Server nicht gefunden', 'not_found');
      if (!server.ports?.length) return fail(reply, 409, 'Der Core auf dem anderen Rechner ist zu alt dafür - erst aktualisieren.', 'node_outdated');
      try {
        const forward = await ingress.enable(nodeId, server.id, server.ports, body.data.udp);
        return { ok: true, publicHost: publicHostOf(registry), public: [...new Set(forward.ports.map((x) => x.public))], udp: forward.ports.some((x) => x.protocol === 'udp') };
      } catch (err) {
        if (err instanceof IngressError) return fail(reply, 409, err.message, err.code);
        throw err;
      }
    });
  });

  server.post<{ Params: { id: string; serverId: string }; Body: unknown }>('/api/v1/admin/hosts/:id/servers/:serverId/power', async (req, reply) => {
    if (isLocal(req.params.id)) return localOnly(reply);
    if (!remote.has(req.params.id)) return notFound(reply);
    const body = powerBody.safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, 'Aktion: start, stop oder kill', 'invalid_request');
    return guarded(reply, async () => {
      await remote.power(req.params.id, req.params.serverId, body.data.action);
      registry.audit('host.server_power', null, 'standalone', { hostId: req.params.id, serverId: req.params.serverId, action: body.data.action });
      return { ok: true };
    });
  });
}
