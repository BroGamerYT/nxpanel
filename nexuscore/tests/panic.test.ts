import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { createCoreServer } from '../src/http/server.js';
import { allowedDuringPanic, parseEntry } from '../src/http/panic.js';
import { MockDriver } from '../src/drivers/mock-driver.js';
import { EventBus } from '../src/protocol/events.js';
import { ServerRegistry } from '../src/store/registry.js';

const EXTERNAL = '203.0.113.50';
const cfg = { allowLan: false, allow: ['198.51.100.0/24'] };

describe('Not-Aus: wer darf noch hinein', () => {
  it.each([
    ['127.0.0.1', {}, true],
    ['::ffff:127.0.0.1', {}, true],
    [EXTERNAL, {}, false],
    ['192.168.1.5', {}, false],
    ['198.51.100.7', {}, true],
    // Proxy auf demselben Rechner: es zaehlt der Besucher, nicht der Proxy
    ['127.0.0.1', { 'x-forwarded-for': EXTERNAL }, false],
    ['127.0.0.1', { 'x-forwarded-for': '198.51.100.7' }, true],
    ['127.0.0.1', { 'x-forwarded-for': `127.0.0.1, ${EXTERNAL}` }, false],
    // erfundene Kopfzeilen
    ['127.0.0.1', { 'x-forwarded-for': '127.0.0.1' }, false],
    ['127.0.0.1', { 'x-forwarded-for': '198.51.100.7', 'x-real-ip': EXTERNAL }, false],
    ['127.0.0.1', { forwarded: 'for=198.51.100.7' }, false],
    [EXTERNAL, { 'x-forwarded-for': '198.51.100.7' }, false],
    ['192.168.1.5', { 'x-forwarded-for': '198.51.100.7' }, false],
  ] as const)('%s %j -> %s', (peer, headers, expected) => {
    expect(allowedDuringPanic(cfg, peer, headers)).toBe(expected);
  });

  it('Heimnetz nur mit Haken, und kein Netz "alles"', () => {
    expect(allowedDuringPanic({ allowLan: true, allow: [] }, '192.168.1.5', {})).toBe(true);
    expect(parseEntry('0.0.0.0/0')).toBeNull();
    expect(parseEntry('beispiel')).toBeNull();
  });
});

describe('Not-Aus ueber die API', () => {
  let server: FastifyInstance;
  let dir: string;
  const login = async () => ({ authorization: `Bearer ${(await server.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { login: 'admin', password: 'nur-fuer-tests-0815' } })).json().accessToken}` });

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-panic-'));
    server = await createCoreServer(new MockDriver(), new EventBus(), await ServerRegistry.open(dir));
  });
  afterAll(async () => {
    await server.close();
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it('sperrt von aussen, meldet andere ab, laesst den Rechner selbst hinein und endet wieder', async () => {
    const other = await login();
    const me = await login();
    const info = (ip: string) => server.inject({ method: 'GET', url: '/core/v1/info', remoteAddress: ip });
    const me1 = (headers: Record<string, string>) => server.inject({ method: 'GET', url: '/api/v1/admin/panic', headers });

    expect((await server.inject({ method: 'POST', url: '/api/v1/admin/panic', headers: me, payload: {} })).statusCode).toBe(400);
    expect((await server.inject({ method: 'POST', url: '/api/v1/admin/panic', headers: me, payload: { blockExternal: true }, remoteAddress: EXTERNAL })).statusCode).toBe(409);
    const on = await server.inject({ method: 'POST', url: '/api/v1/admin/panic', headers: me, payload: { blockExternal: true, logoutOthers: true, stopServers: true } });
    expect(on.statusCode).toBe(200);
    expect(on.json().loggedOut).toBeGreaterThan(0);

    expect((await info(EXTERNAL)).statusCode).toBe(403);
    expect((await info('127.0.0.1')).statusCode).toBe(200);
    // ein erfundener Tunnel-Kopf oeffnet nichts
    expect((await server.inject({ method: 'GET', url: '/core/v1/info', remoteAddress: EXTERNAL, headers: { 'x-nx-tunnel': 'erfunden' } })).statusCode).toBe(403);
    expect((await me1(other)).statusCode).toBe(401);
    expect((await me1(me)).statusCode).toBe(200);

    expect((await server.inject({ method: 'DELETE', url: '/api/v1/admin/panic', headers: me })).statusCode).toBe(200);
    expect((await info(EXTERNAL)).statusCode).toBe(200);
  });

  it('ist ohne Anmeldung nicht schaltbar', async () => {
    expect((await server.inject({ method: 'DELETE', url: '/core/v1/panic' })).statusCode).toBe(401);
    expect((await server.inject({ method: 'POST', url: '/api/v1/admin/panic', payload: { blockExternal: true } })).statusCode).toBe(401);
  });
});
