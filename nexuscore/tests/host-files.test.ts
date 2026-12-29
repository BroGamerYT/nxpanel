import { EventEmitter } from 'node:events';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerHostFileRoutes } from '../src/http/routes/host-files.js';

/** Ein kaputter oder boeswilliger Zusatzrechner darf den Hauptrechner nicht umwerfen. */
function fakeNode(frame: string): EventEmitter {
  const ws = new EventEmitter() as EventEmitter & Record<string, unknown>;
  const close = (): void => void setImmediate(() => ws.emit('close'));
  Object.assign(ws, { OPEN: 1, readyState: 1, terminate: close, close, pause: () => {}, resume: () => {} });
  setTimeout(() => ws.emit('message', Buffer.from(frame), false), 20);
  return ws;
}

describe('Meldungen des Zusatzrechners', () => {
  for (const frame of ['kein json', 'null', '"text"', '{}']) {
    it(`Herunterladen mit der Meldung ${frame} endet mit einem Fehler`, async () => {
      const app = Fastify();
      registerHostFileRoutes(app, {
        registry: { audit: () => {} } as never,
        remote: { has: () => true, nodeIdOf: () => 'n1' } as never,
        ingress: { connect: async () => fakeNode(frame) } as never,
      });
      const res = await app.inject({ url: '/api/v1/admin/hosts/h/servers/s/download?path=x' });
      expect(res.statusCode).toBe(409);
      await app.close();
    });
  }
});
