import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { createCoreServer } from '../src/http/server.js';
import { MockDriver } from '../src/drivers/mock-driver.js';
import { EventBus } from '../src/protocol/events.js';
import { ServerRegistry } from '../src/store/registry.js';

/** Rohe Anfragen: fetch und inject wuerden die Adresse vorher zurechtschneiden. */
describe('Adresse und Router duerfen nicht auseinanderlaufen', () => {
  let server: FastifyInstance;
  let dir: string;
  let port: number;

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-bypass-'));
    server = await createCoreServer(new MockDriver(), new EventBus(), await ServerRegistry.open(dir));
    await server.listen({ port: 0, host: '127.0.0.1' });
    port = (server.server.address() as net.AddressInfo).port;
  });
  afterAll(async () => {
    await server.close();
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  const status = (method: string, url: string): Promise<number> =>
    new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1', () => socket.write(`${method} ${url} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`));
      let data = '';
      socket.on('data', (chunk) => (data += chunk));
      socket.on('error', reject);
      socket.on('end', () => resolve(Number(data.split(' ')[1])));
    });

  it.each([
    ['GET', '/api/v1/admin/users#/../../../../x'],
    ['GET', '/core/v1/servers#/../../../x'],
    ['GET', '/core/v1/servers#/../info'],
    ['POST', '/api/v1/admin/users#/../../auth/login'],
    ['GET', '/api/v1/servers/..%2f..%2f..%2f..%2fx'],
    ['GET', '/api/v1/servers/..%2f..%2f..%2f..%2fcore%2fv1%2finfo'],
    ['GET', '/api/v1/admin/users;/../../../../x'],
    ['GET', '/api/v1/admin/users%23/../../../../x'],
  ])('%s %s liefert ohne Anmeldung nichts', async (method, url) => {
    expect([400, 401, 403, 404]).toContain(await status(method, url));
  });

  it('oeffentliche Routen bleiben erreichbar', async () => {
    expect(await status('GET', '/core/v1/info')).toBe(200);
    expect(await status('GET', '/api/v1/auth/methods')).toBe(200);
  });
});
