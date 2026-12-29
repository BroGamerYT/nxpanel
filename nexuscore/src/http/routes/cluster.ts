import { isIP } from 'node:net';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AccessError, type NodeAccess } from '../../tunnel/access.js';
import type { TunnelHub } from '../../tunnel/hub.js';
import type { PlayerIngress } from '../../tunnel/ingress.js';
import type { ClusterMembership } from '../../tunnel/membership.js';
import type { NodeLimits } from '../../tunnel/limits.js';
import { removeTunnelHost, tunnelHostIds } from '../../hosts/remote.js';
import type { ServerRegistry } from '../../store/registry.js';
import { isPrivateIp, normalizeIp } from '../client-ip.js';

/**
 * Cluster: Einladen, Knoten verwalten (Master, nur Administratoren), beitreten und verlassen (Knoten, nur
 * Administratoren) und die zwei oeffentlichen Aufrufe eines Knotens (`/core/v1/join`, `/core/v1/leave`).
 */

const inviteBody = z.object({ name: z.string().trim().max(64).optional() });
const joinBody = z.object({ code: z.string().min(1).max(64), name: z.string().max(64).optional(), coreVersion: z.string().max(40).optional() });
const limitsBody = z.object({
  eggs: z.union([z.literal('*'), z.array(z.string().min(1).max(100)).max(500)]),
  maxRamMb: z.number().int().min(0).max(1_048_576),
  maxCpuPercent: z.number().int().min(0).max(102_400),
  maxDiskMb: z.number().int().min(0).max(1_073_741_824).optional(),
  allowManage: z.boolean().optional(),
  allowUpdate: z.boolean().optional(),
  allowRouter: z.boolean().optional(),
});
const membershipBody = z.object({
  limits: limitsBody.optional(),
  address: z.string().trim().min(1).max(300),
  code: z.string().trim().min(1).max(64),
  /** Ausdrueckliche Bestaetigung: der Master kann auf diesem Rechner Programme starten. */
  acceptTrust: z.literal(true),
});

/**
 * Herkunft fuer die Zaehlung der Fehlversuche. Anders als `clientIp` zaehlt hinter einem Proxy der LETZTE Eintrag
 * (den der Proxy selbst angehaengt hat): alles davor kann der Aufrufer frei erfinden.
 */
export function rateOrigin(req: FastifyRequest): string {
  return originKey(rawOrigin(req));
}

/** IPv6 zaehlt je /64: ein einzelner Anschluss hat so ein ganzes Netz und koennte sonst beliebig oft neu anfangen. */
export function originKey(ip: string): string {
  const plain = normalizeIp(ip).toLowerCase().split('%')[0]!;
  if (isIP(plain) !== 6) return plain.slice(0, 64);
  const [head = '', tail] = plain.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g || '0', 16).toString(16)).join(':')}::/64`;
}

function rawOrigin(req: FastifyRequest): string {
  const peer = req.socket?.remoteAddress ?? '';
  const xff = req.headers['x-forwarded-for'];
  if (isPrivateIp(peer) && typeof xff === 'string') {
    const last = xff.split(',').pop()?.trim();
    if (last) return last;
  }
  return peer;
}

export function registerClusterRoutes(server: FastifyInstance, deps: { registry: ServerRegistry; membership: ClusterMembership; limits: NodeLimits; canEnforce: () => boolean; master?: { access: NodeAccess; hub: TunnelHub; ingress?: PlayerIngress | undefined } | undefined }): void {
  const { registry, membership, limits, canEnforce, master } = deps;
  const fail = (reply: FastifyReply, status: number, message: string, code: string): FastifyReply => reply.status(status).send({ error: message, message, code });
  const guarded = async <T>(reply: FastifyReply, run: () => T | Promise<T>): Promise<T | FastifyReply> => {
    try {
      return await run();
    } catch (err) {
      if (err instanceof AccessError) return fail(reply, err.statusCode, err.message, err.code);
      throw err;
    }
  };
  const noMaster = (reply: FastifyReply): FastifyReply => fail(reply, 409, 'Dieser Core nimmt keine Knoten an (Knoten-Modus).', 'not_master');

  // ------------------------------------------------------------------ Knoten-Seite

  // Zweimal registriert: `/api/v1` ist im Knoten-Modus gesperrt, dort geht es ueber `/core/v1` (Administrator-Token).
  // Beides steht NICHT in der Tunnel-Allowlist - der Master kann die Mitgliedschaft nicht steuern.
  for (const path of ['/api/v1/admin/cluster/membership', '/core/v1/cluster/membership']) {
    server.get(path, async () => ({ membership: membership.status() }));
    server.post<{ Body: unknown }>(path, async (req, reply) => {
      const body = membershipBody.safeParse(req.body ?? {});
      if (!body.success) return fail(reply, 400, 'Adresse, Code und die Bestätigung sind nötig.', 'invalid_request');
      return guarded(reply, async () => ({ membership: await membership.join({ address: body.data.address, code: body.data.code, limits: body.data.limits }) }));
    });
    server.delete(path, async (_req, reply) => guarded(reply, () => membership.leave()));
  }

  // Was dieser Rechner hergibt. Wie oben doppelt registriert und nicht ueber den Tunnel erreichbar.
  const view = () => ({ limits: limits.get(), usage: limits.usage(), canEnforce: canEnforce() });
  for (const path of ['/api/v1/admin/cluster/limits', '/core/v1/cluster/limits']) {
    server.get(path, async () => view());
    server.put<{ Body: unknown }>(path, async (req, reply) => {
      const body = limitsBody.safeParse(req.body ?? {});
      if (!body.success) return fail(reply, 400, 'Spiele, Arbeitsspeicher und CPU angeben.', 'invalid_request');
      limits.set(body.data);
      return view();
    });
  }

  // Eigene Server fuer den Hauptrechner freigeben: ebenfalls nur hier am Rechner, nie ueber den Tunnel
  for (const path of ['/api/v1/admin/cluster/shared', '/core/v1/cluster/shared']) {
    server.get(path, async () => ({ servers: limits.shareList() }));
    server.put<{ Params: { serverId: string }; Body: unknown }>(`${path}/:serverId`, async (req, reply) => {
      const shared = (req.body as { shared?: unknown } | null)?.shared;
      if (typeof shared !== 'boolean') return fail(reply, 400, 'shared: true oder false', 'invalid_request');
      if (!limits.share(req.params.serverId, shared)) return fail(reply, 404, 'Diesen Server gibt es nicht, oder er stammt vom Hauptrechner.', 'not_found');
      return { servers: limits.shareList() };
    });
  }

  // ------------------------------------------------------------------ Master-Seite

  server.get('/api/v1/admin/cluster/nodes', async (_req, reply) => {
    if (!master) return noMaster(reply);
    const online = new Map(master.hub.list().map((n) => [n.nodeId, n]));
    const linked = tunnelHostIds(registry);
    return {
      nodes: master.access.list().map((n) => {
        const o = online.get(n.nodeId);
        return { ...n, online: o !== undefined, coreVersion: o?.coreVersion ?? null, connectedAt: o?.connectedAt ?? null, rttMs: o?.rttMs ?? null, linked: linked.has(n.nodeId) };
      }),
      invites: master.access.listInvites(),
    };
  });
  server.post<{ Body: unknown }>('/api/v1/admin/cluster/invites', async (req, reply) => {
    if (!master) return noMaster(reply);
    const body = inviteBody.safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, 'Ungültiger Name.', 'invalid_request');
    return guarded(reply, () => ({ invite: master.access.createInvite(body.data.name ?? '') }));
  });
  server.delete<{ Params: { id: string } }>('/api/v1/admin/cluster/invites/:id', async (req, reply) => {
    if (!master) return noMaster(reply);
    if (!master.access.revokeInvite(req.params.id)) return fail(reply, 404, 'Einladung nicht gefunden', 'not_found');
    return { ok: true };
  });
  server.delete<{ Params: { nodeId: string } }>('/api/v1/admin/cluster/nodes/:nodeId', async (req, reply) => {
    if (!master) return noMaster(reply);
    if (!master.access.revoke(req.params.nodeId)) return fail(reply, 404, 'Knoten nicht gefunden', 'not_found');
    master.hub.disconnect(req.params.nodeId);
    removeTunnelHost(registry, req.params.nodeId);
    master.ingress?.removeNode(req.params.nodeId);
    return { ok: true };
  });

  // ------------------------------------------------------------------ Aufrufe der Knoten (ohne Anmeldung)

  if (!master) return;
  server.post<{ Body: unknown }>('/core/v1/join', { bodyLimit: 2048 }, async (req, reply) => {
    const body = joinBody.safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, 'Ungültige Anfrage.', 'invalid_request');
    const result = master.access.redeem(body.data.code, rateOrigin(req), body.data.name);
    if (result.ok) return { nodeId: result.nodeId, token: result.token, name: result.name };
    if (result.reason === 'blocked') {
      reply.header('retry-after', String(result.retryAfterSeconds));
      return fail(reply, 429, 'Zu viele Fehlversuche.', 'too_many_attempts');
    }
    if (result.reason === 'full') return fail(reply, 409, 'Der Cluster ist voll.', 'cluster_full');
    return fail(reply, 400, 'Der Code ist falsch, abgelaufen oder schon benutzt.', 'invalid_code');
  });
  server.post('/core/v1/leave', async (req, reply) => {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '';
    const nodeId = master.access.authenticate(token);
    if (!nodeId) return fail(reply, 401, 'Zugang abgelehnt', 'unauthorized');
    master.access.revoke(nodeId, 'node');
    master.hub.disconnect(nodeId);
    removeTunnelHost(registry, nodeId);
    master.ingress?.removeNode(nodeId);
    return { ok: true };
  });
}
