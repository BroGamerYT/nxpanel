import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Telemetry } from '../../telemetry/client.js';
import { summaryMarkdown, type Receiver } from '../../telemetry/receiver.js';
import type { ServerRegistry } from '../../store/registry.js';

/** Admin: Telemetrie ein-/ausschalten, sehen was gesendet wird, und (nur beim Empfaenger) die Auswertung. */
export function registerTelemetryRoutes(server: FastifyInstance, deps: { telemetry: Telemetry; receiver: Receiver | null; url: string; registry: ServerRegistry }): void {
  const { telemetry, receiver, url, registry } = deps;
  const view = async () => {
    const s = telemetry.state();
    return { enabled: s.enabled, asked: Boolean(s.answeredAt), url, lastSent: s.lastSent ?? null, preview: await telemetry.preview(), received: receiver ? receiver.summary() : null };
  };

  server.get('/api/v1/admin/telemetry', view);

  server.put<{ Body: unknown }>('/api/v1/admin/telemetry', async (req, reply) => {
    const body = z.object({ enabled: z.boolean() }).safeParse(req.body);
    if (!body.success) return reply.status(400).send({ error: 'Ungültige Anfrage', code: 'invalid_request' });
    telemetry.setEnabled(body.data.enabled);
    registry.audit('telemetry.change', null, 'standalone', { enabled: body.data.enabled });
    return view();
  });

  server.get('/api/v1/admin/telemetry/export', async (_req, reply) => {
    if (!receiver) return reply.status(404).send({ error: 'Dieser Rechner empfängt keine Telemetrie.', code: 'not_found' });
    return { markdown: summaryMarkdown(receiver.summary(), new Date().toISOString().slice(0, 10)) };
  });
}
