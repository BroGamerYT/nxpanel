import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { PEER_MAX_FAILURES, registerPeerGuard } from '../src/http/peer-guard.js';

describe('Grenze gegen Passwort-Raten je Gegenstelle', () => {
  it('erfundene Besucheradressen helfen nicht; nach dem Zeitfenster geht es wieder', async () => {
    let time = 0;
    const server = Fastify();
    registerPeerGuard(server, () => time);
    server.post('/api/v1/auth/login', async (_req, reply) => reply.status(401).send({}));
    server.get('/api/v1/servers', async () => ({}));
    const login = (i: number) => server.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-forwarded-for': `203.0.113.${i}` } });

    for (let i = 0; i < PEER_MAX_FAILURES; i++) expect((await login(i)).statusCode).toBe(401);
    expect((await login(99)).statusCode).toBe(429);
    expect((await server.inject({ method: 'GET', url: '/api/v1/servers' })).statusCode).toBe(200);
    time += 16 * 60_000;
    expect((await login(100)).statusCode).toBe(401);
    await server.close();
  });
});
