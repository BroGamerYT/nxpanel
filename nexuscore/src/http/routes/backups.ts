import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { BackupError, type BackupManager } from '../../backups/manager.js';
import type { ServerInstanceConfig } from '../../types.js';

/** Backups eines Servers - dieselben Routen und Antworten wie im Panel (Tab "Backups"). */

export interface BackupRouteDeps {
  find: (idOrShortId: string) => ServerInstanceConfig | undefined;
  backups: BackupManager;
}

const createBody = z.object({
  name: z.string().max(200).optional(),
  ignoredFiles: z.array(z.string().max(100)).max(50).optional().default([]),
  /** Externe Speicherziele fuer dieses eine Backup (ohne Angabe: die Einstellung des Servers). */
  targetIds: z.array(z.string().max(100)).max(20).optional(),
  keepLocal: z.boolean().optional(),
});
const destinationBody = z.object({ targetIds: z.array(z.string().max(100)).max(20), keepLocal: z.boolean() });
const copyBody = z.object({ targetId: z.string().min(1).max(100) });
const patchBody = z.object({ locked: z.boolean() });
const scheduleBody = z.object({
  enabled: z.boolean(),
  intervalHours: z.number().int().min(1).max(720).default(24),
  retention: z.number().int().min(1).max(100).default(5),
  verify: z.boolean().default(true),
});

function fail(reply: FastifyReply, status: number, message: string, code: string): FastifyReply {
  return reply.status(status).send({ error: message, message, code });
}

export function registerBackupRoutes(server: FastifyInstance, deps: BackupRouteDeps): void {
  const { find, backups } = deps;
  const base = '/api/v1/servers/:id';

  /** Fuehrt eine Aktion aus und uebersetzt BackupError in eine saubere Antwort. */
  async function guarded<T>(id: string, reply: FastifyReply, run: (serverId: string) => Promise<T> | T): Promise<T | FastifyReply> {
    const c = find(id);
    if (!c) return fail(reply, 404, 'Server nicht gefunden', 'not_found');
    try {
      return await run(c.id);
    } catch (err) {
      if (err instanceof BackupError) return fail(reply, err.statusCode, err.message, err.code);
      throw err;
    }
  }

  server.get<{ Params: { id: string } }>(`${base}/backups`, async (req, reply) =>
    guarded(req.params.id, reply, (id) => ({ backups: backups.list(id) })),
  );

  server.post<{ Params: { id: string }; Body: unknown }>(`${base}/backups`, async (req, reply) => {
    const body = createBody.safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, body.error.issues[0]?.message ?? 'Ungültige Anfrage', 'invalid_request');
    return guarded(req.params.id, reply, async (id) => {
      const { backup } = await backups.create(id, { name: body.data.name, ignoredFiles: body.data.ignoredFiles, targetIds: body.data.targetIds, keepLocal: body.data.keepLocal });
      return { ok: true, backup: { ...backup, nas_stored: false, local: true, copies: [] } };
    });
  });

  server.post<{ Params: { id: string; backupId: string } }>(`${base}/backups/:backupId/restore`, async (req, reply) =>
    guarded(req.params.id, reply, async (id) => {
      await backups.restore(id, req.params.backupId);
      return { ok: true };
    }),
  );

  server.delete<{ Params: { id: string; backupId: string } }>(`${base}/backups/:backupId`, async (req, reply) =>
    guarded(req.params.id, reply, async (id) => {
      await backups.remove(id, req.params.backupId);
      return { ok: true };
    }),
  );

  server.patch<{ Params: { id: string; backupId: string }; Body: unknown }>(`${base}/backups/:backupId`, async (req, reply) => {
    const body = patchBody.safeParse(req.body);
    if (!body.success) return fail(reply, 400, 'locked (true oder false) fehlt', 'invalid_request');
    return guarded(req.params.id, reply, (id) => ({ ok: true, backup: backups.setLock(id, req.params.backupId, body.data.locked) }));
  });

  server.post<{ Params: { id: string; backupId: string } }>(`${base}/backups/:backupId/verify`, async (req, reply) =>
    guarded(req.params.id, reply, async (id) => ({ ok: true, result: await backups.verify(id, req.params.backupId) })),
  );

  server.get<{ Params: { id: string; backupId: string } }>(`${base}/backups/:backupId/download`, async (req, reply) => {
    const c = find(req.params.id);
    if (!c) return fail(reply, 404, 'Server nicht gefunden', 'not_found');
    const row = backups.list(c.id).find((b) => b.id === req.params.backupId);
    if (!row || row.status !== 'completed') return fail(reply, 404, 'Backup nicht gefunden', 'not_found');
    const file = backups.filePath(c.id, row.id);
    if (!existsSync(file)) return fail(reply, 404, 'Die Backup-Datei fehlt auf der Festplatte (liegt sie nur auf einem externen Speicher, erst wiederherstellen oder zurückholen)', 'file_not_found');
    const st = await stat(file);
    reply.header('Content-Disposition', `attachment; filename="${encodeURIComponent(row.filename)}"`);
    reply.header('Content-Type', 'application/gzip');
    reply.header('Content-Length', st.size);
    return reply.send(createReadStream(file));
  });

  // Externe Speicher: Kopie auf ein Ziel anstossen, einzelne Kopie loeschen, Ziele des Servers lesen und setzen
  server.post<{ Params: { id: string; backupId: string }; Body: unknown }>(`${base}/backups/:backupId/copy`, async (req, reply) => {
    const body = copyBody.safeParse(req.body ?? {});
    if (!body.success) return fail(reply, 400, 'targetId fehlt', 'invalid_request');
    return guarded(req.params.id, reply, async (id) => {
      const { done } = await backups.copyTo(id, req.params.backupId, body.data.targetId);
      void done;
      reply.status(202);
      return { ok: true, message: 'Die Kopie läuft im Hintergrund' };
    });
  });

  // Alter Name aus dem Panel: kopiert auf das erste eingerichtete Ziel des Servers
  server.post<{ Params: { id: string; backupId: string } }>(`${base}/backups/:backupId/sync-nas`, async (req, reply) =>
    guarded(req.params.id, reply, async (id) => {
      const first = backups.getDestination(id).targetIds[0];
      if (!first) throw new BackupError('Es ist kein externer Speicher für diesen Server eingerichtet', 400, 'not_supported');
      const { done } = await backups.copyTo(id, req.params.backupId, first);
      void done;
      reply.status(202);
      return { ok: true, message: 'Die Kopie läuft im Hintergrund' };
    }),
  );

  server.delete<{ Params: { id: string; backupId: string; targetId: string } }>(`${base}/backups/:backupId/copies/:targetId`, async (req, reply) =>
    guarded(req.params.id, reply, async (id) => {
      await backups.removeCopy(id, req.params.backupId, req.params.targetId);
      return { ok: true };
    }),
  );

  server.get<{ Params: { id: string } }>(`${base}/backup-destination`, async (req, reply) =>
    guarded(req.params.id, reply, (id) => ({ destination: backups.getDestination(id) })),
  );

  server.put<{ Params: { id: string }; Body: unknown }>(`${base}/backup-destination`, async (req, reply) => {
    const body = destinationBody.safeParse(req.body);
    if (!body.success) return fail(reply, 400, body.error.issues[0]?.message ?? 'Ungültige Anfrage', 'invalid_request');
    return guarded(req.params.id, reply, (id) => ({ ok: true, destination: backups.putDestination(id, body.data) }));
  });

  server.get<{ Params: { id: string } }>(`${base}/backup-schedule`, async (req, reply) =>
    guarded(req.params.id, reply, (id) => ({ schedule: backups.getSchedule(id) })),
  );

  server.put<{ Params: { id: string }; Body: unknown }>(`${base}/backup-schedule`, async (req, reply) => {
    const body = scheduleBody.safeParse(req.body);
    if (!body.success) return fail(reply, 400, body.error.issues[0]?.message ?? 'Ungültige Anfrage', 'invalid_request');
    return guarded(req.params.id, reply, (id) => ({ ok: true, schedule: backups.putSchedule(id, body.data) }));
  });
}
