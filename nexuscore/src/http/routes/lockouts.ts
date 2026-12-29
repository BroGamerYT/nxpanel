import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { LocalAccount } from '../../store/account.js';
import type { ServerRegistry } from '../../store/registry.js';
import type { PeerGuard } from '../peer-guard.js';

const unlockBody = z.object({ kind: z.enum(['login', 'connection']), address: z.string().min(1).max(100) });

/** Admin: wer hat Fehlversuche oder ist gesperrt, und Entsperren. Gesperrte Benutzerkonten stehen in der Benutzerverwaltung. */
export function registerLockoutRoutes(server: FastifyInstance, deps: { account: LocalAccount; guard: PeerGuard; registry: ServerRegistry }): void {
  const { account, guard, registry } = deps;

  server.get('/api/v1/admin/lockouts', async () => ({
    entries: [
      ...account.failureList().map((e) => ({ kind: 'login' as const, ...e })),
      // Die Grenze je Verbindung interessiert erst, wenn sie greift - sonst steht jeder Fehlversuch doppelt da
      ...guard.list().filter((e) => e.lockedSeconds > 0).map((e) => ({ kind: 'connection' as const, usernames: [], ...e })),
    ],
  }));

  server.post<{ Body: unknown }>('/api/v1/admin/lockouts/unlock', async (req, reply) => {
    const body = unlockBody.safeParse(req.body);
    if (!body.success) return reply.status(400).send({ error: 'Ungültige Anfrage', code: 'invalid_request' });
    const { kind, address } = body.data;
    const found = kind === 'login' ? account.clearFailures(address) : guard.clear(address);
    if (!found) return reply.status(404).send({ error: 'Diese Sperre gibt es nicht (mehr).', code: 'not_found' });
    registry.audit('auth.unlock', null, 'standalone', { origin: address, kind });
    return { ok: true };
  });
}
