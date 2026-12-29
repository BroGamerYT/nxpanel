import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { revokeOtherSessions } from '../../protocol/security.js';
import type { ServerRegistry } from '../../store/registry.js';
import { normalizeIp } from '../client-ip.js';
import { allowedDuringPanic, parseEntry, type Panic, type PanicConfig } from '../panic.js';

const body = z.object({
  blockExternal: z.boolean().default(false),
  logoutOthers: z.boolean().default(false),
  disconnectNodes: z.boolean().default(false),
  stopServers: z.boolean().default(false),
  allowLan: z.boolean().default(false),
  allow: z.array(z.string().max(60)).max(20).default([]),
});

export interface PanicDeps {
  panic: Panic;
  registry: ServerRegistry;
  /** Offene Verbindungen (Konsolen, SFTP) beenden. */
  cutConnections: () => void;
  dropNodes: () => void;
  stopServers: () => Promise<number>;
}

export function registerPanicRoutes(server: FastifyInstance, d: PanicDeps): void {
  const state = (req: FastifyRequest) => ({ active: d.panic.get(), yourAddress: normalizeIp(req.socket.remoteAddress ?? '') });

  const activate = async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = body.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: 'Ungültige Anfrage', code: 'invalid_request' });
    const { logoutOthers, stopServers, ...rest } = parsed.data;
    const bad = rest.allow.find((e) => !parseEntry(e));
    if (bad !== undefined) return reply.status(400).send({ error: `„${bad}“ ist keine Adresse und kein Netz.`, code: 'invalid_address' });
    if (!rest.blockExternal && !logoutOthers && !rest.disconnectNodes && !stopServers) {
      return reply.status(400).send({ error: 'Nichts ausgewählt.', code: 'nothing_selected' });
    }
    if (rest.blockExternal && !allowedDuringPanic(rest, req.socket.remoteAddress ?? '', req.headers)) {
      return reply.status(409).send({ error: 'Damit würdest du dich selbst aussperren. Trage deine Adresse als Ausnahme ein oder erlaube das Heimnetz.', code: 'would_lock_out' });
    }

    const config: PanicConfig = { since: new Date().toISOString(), ...rest };
    d.panic.set(rest.blockExternal || rest.disconnectNodes ? config : null);
    const header = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? /(?:^|;\s*)nxp_session=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    const loggedOut = logoutOthers ? revokeOtherSessions(header) : 0;
    if (rest.blockExternal || logoutOthers) d.cutConnections();
    if (rest.disconnectNodes) d.dropNodes();
    const stopped = stopServers ? await d.stopServers() : 0;
    d.registry.audit('security.panic_on', null, 'standalone', { ...rest, logoutOthers, stopServers, loggedOut, stopped });
    return { ...state(req), loggedOut, stopped };
  };

  const deactivate = async (req: FastifyRequest) => {
    d.panic.set(null);
    d.registry.audit('security.panic_off', null, 'standalone');
    return state(req);
  };

  // /core/v1 auch: ein Rechner im Knoten-Modus sperrt /api/v1
  for (const url of ['/api/v1/admin/panic', '/core/v1/panic']) {
    server.get(url, async (req) => state(req));
    server.post(url, activate);
    server.delete(url, deactivate);
  }
}
