import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { createCoreServer } from '../src/http/server.js';
import { MockDriver } from '../src/drivers/mock-driver.js';
import { EventBus } from '../src/protocol/events.js';
import { ServerRegistry } from '../src/store/registry.js';

describe('Anmeldesperren ansehen und aufheben', () => {
  let server: FastifyInstance;
  let dir: string;
  let auth: { authorization: string };
  const login = (password: string, ip: string, name = 'admin') =>
    server.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-forwarded-for': ip }, payload: { login: name, password } });

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-lock-'));
    server = await createCoreServer(new MockDriver(), new EventBus(), await ServerRegistry.open(dir));
    auth = { authorization: `Bearer ${(await login('nur-fuer-tests-0815', '203.0.113.1')).json().accessToken}` };
  });
  afterAll(async () => {
    await server.close();
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it('zeigt die gesperrte Adresse mit Konto, entsperrt sie, und merkt sich keine unbekannten Namen', async () => {
    for (let i = 0; i < 5; i++) await login('falsch', '203.0.113.9');
    await login('falsch', '203.0.113.10', 'vertippt-geheim');
    expect((await login('nur-fuer-tests-0815', '203.0.113.9')).statusCode).toBe(429);

    const list = await server.inject({ method: 'GET', url: '/api/v1/admin/lockouts', headers: auth });
    expect(list.statusCode).toBe(200);
    expect(list.body).not.toContain('vertippt-geheim');
    const entry = list.json().entries[0];
    expect(entry).toMatchObject({ kind: 'login', address: '203.0.113.9', usernames: ['admin'], attempts: 5 });
    expect(entry.lockedSeconds).toBeGreaterThan(0);

    const unlock = () => server.inject({ method: 'POST', url: '/api/v1/admin/lockouts/unlock', headers: auth, payload: { kind: 'login', address: '203.0.113.9' } });
    expect((await unlock()).statusCode).toBe(200);
    expect((await unlock()).statusCode).toBe(404);
    expect((await login('nur-fuer-tests-0815', '203.0.113.9')).statusCode).toBe(200);
  });

  it('ist ohne Anmeldung nicht erreichbar', async () => {
    expect((await server.inject({ method: 'GET', url: '/api/v1/admin/lockouts' })).statusCode).toBe(401);
  });
});
