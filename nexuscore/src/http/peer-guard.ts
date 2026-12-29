import type { FastifyInstance } from 'fastify';
import { normalizeIp } from './client-ip.js';

/**
 * Zweite Grenze gegen Passwort-Raten, gezaehlt nach der echten TCP-Gegenstelle. Die erste Grenze (5 Versuche je
 * Besucheradresse) stuetzt sich auf Proxy-Kopfzeilen, die ein Rechner im eigenen Netz frei erfinden kann.
 * Die Zahl ist hoeher, weil sich hinter einem Reverse-Proxy alle Besucher diese Gegenstelle teilen.
 */
export const PEER_MAX_FAILURES = 30;
const WINDOW_MS = 15 * 60_000;
const GUARDED = ['/api/v1/auth/login', '/api/v1/auth/passkeys/login-verify', '/api/v1/auth/password'];

export interface PeerGuard {
  list(): { address: string; attempts: number; lastAt: string; lockedSeconds: number }[];
  clear(address: string): boolean;
}

export function registerPeerGuard(server: FastifyInstance, now: () => number = Date.now): PeerGuard {
  const failures = new Map<string, number[]>();
  // Nach der getroffenen Route, nicht nach der Schreibweise der Adresse (log%69n ist dieselbe Route)
  const guarded = (method: string, url: string | undefined): boolean => method === 'POST' && GUARDED.includes(url ?? '');
  const recent = (peer: string): number[] => {
    const list = (failures.get(peer) ?? []).filter((t) => now() - t < WINDOW_MS);
    if (list.length) failures.set(peer, list);
    else failures.delete(peer);
    return list;
  };

  server.addHook('onRequest', async (req, reply) => {
    if (!guarded(req.method, req.routeOptions?.url)) return;
    const list = recent(normalizeIp(req.socket?.remoteAddress ?? ''));
    if (list.length < PEER_MAX_FAILURES) return;
    const wait = Math.ceil((list[0]! + WINDOW_MS - now()) / 1000);
    reply.header('retry-after', String(wait));
    return reply.status(429).send({ error: `Zu viele Fehlversuche. Bitte in ${Math.ceil(wait / 60)} Minuten erneut versuchen.`, code: 'too_many_attempts' });
  });
  const asksForCode = new WeakSet<object>();
  server.addHook('onSend', async (req, _reply, payload) => {
    if (typeof payload === 'string' && payload.includes('"totp_required"')) asksForCode.add(req);
    return payload;
  });
  server.addHook('onResponse', async (req, reply) => {
    if (asksForCode.has(req) || reply.statusCode !== 401 || !guarded(req.method, req.routeOptions?.url)) return;
    const peer = normalizeIp(req.socket?.remoteAddress ?? '');
    failures.set(peer, [...recent(peer), now()]);
  });

  return {
    clear: (address) => failures.delete(address),
    list: () =>
      [...failures.keys()].flatMap((address) => {
        const list = recent(address);
        if (!list.length) return [];
        const lockedSeconds = list.length < PEER_MAX_FAILURES ? 0 : Math.ceil((list[0]! + WINDOW_MS - now()) / 1000);
        return [{ address, attempts: list.length, lastAt: new Date(list.at(-1)!).toISOString(), lockedSeconds }];
      }),
  };
}
