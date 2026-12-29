import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { createCoreServer } from '../src/http/server.js';
import { MockDriver } from '../src/drivers/mock-driver.js';
import { EventBus } from '../src/protocol/events.js';
import { ServerRegistry } from '../src/store/registry.js';

describe('Akzentfarbe je Benutzer', () => {
  let server: FastifyInstance;
  let dir: string;
  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-accent-'));
    server = await createCoreServer(new MockDriver(), new EventBus(), await ServerRegistry.open(dir));
  });
  afterAll(async () => {
    await server.close();
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it('speichert nur bekannte Farben und braucht eine Anmeldung', async () => {
    const res = await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { login: 'admin', password: 'nur-fuer-tests-0815' } });
    const headers = { authorization: `Bearer ${res.json().accessToken}` };
    const get = async () => (await server.inject({ method: 'GET', url: '/api/v1/auth/preferences', headers })).json().accent;
    const put = (accent: unknown) => server.inject({ method: 'PUT', url: '/api/v1/auth/preferences', headers, payload: { accent } });
    expect(await get()).toBeNull();
    expect((await put('blue')).statusCode).toBe(200);
    expect(await get()).toBe('blue');
    expect((await put('url(x)')).statusCode).toBe(400);
    expect((await server.inject({ method: 'GET', url: '/api/v1/auth/preferences' })).statusCode).toBe(401);
  });
});
