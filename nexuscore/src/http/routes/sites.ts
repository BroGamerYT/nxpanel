import path from 'node:path';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { extractArchive } from '../../files/archive.js';
import { deletePath, resolveEntry } from '../../files/files.js';
import { SiteError, type Sites } from '../../sites/sites.js';
import type { ServerRegistry } from '../../store/registry.js';
import { fail, pathBody, sendFileError } from './files.js';

/** Verwaltung der Webseiten - nur Administratoren (Standard fuer alles, was nicht in der Rechtetabelle steht). */

const domains = z.array(z.string().trim().max(260)).max(10);
const createBody = z.object({ name: z.string().trim().min(1).max(64), domains: domains.default([]) });
const patchBody = z.object({ name: z.string().trim().min(1).max(64).optional(), domains: domains.optional(), enabled: z.boolean().optional() });
const serverBody = z.object({ port: z.number().int().min(1).max(65535), public: z.boolean() });
const uploadQuery = z.object({
  dir: z.string().max(500).default(''),
  uploadId: z.string(),
  offset: z.coerce.number().int().min(0),
  total: z.coerce.number().int().min(0),
});

export function registerSiteRoutes(server: FastifyInstance, deps: { registry: ServerRegistry; sites: Sites; corePort: number }): void {
  const { registry, sites, corePort } = deps;
  const base = '/api/v1/admin/sites';
  const invalid = (reply: FastifyReply, message: string | undefined) => fail(reply, 400, message ?? 'Ungültige Anfrage', 'invalid_request');
  const failed = (reply: FastifyReply, err: unknown): FastifyReply => (err instanceof SiteError ? fail(reply, err.statusCode, err.message, err.code) : sendFileError(reply, err));
  const guarded = async <T>(reply: FastifyReply, run: () => T | Promise<T>): Promise<T | FastifyReply> => {
    try {
      return await run();
    } catch (err) {
      return failed(reply, err);
    }
  };

  server.get(base, async () => ({ sites: sites.list(), server: sites.status() }));

  server.put<{ Body: unknown }>(`${base}/server`, async (req, reply) => {
    const body = serverBody.safeParse(req.body);
    if (!body.success) return invalid(reply, body.error.issues[0]?.message);
    if (body.data.port === corePort) return invalid(reply, 'Dieser Port gehört schon der Oberfläche.');
    return guarded(reply, async () => {
      await sites.setServer(body.data);
      registry.audit('site.server', null, 'standalone', body.data);
      return { server: sites.status() };
    });
  });

  server.post<{ Body: unknown }>(base, async (req, reply) => {
    const body = createBody.safeParse(req.body);
    if (!body.success) return invalid(reply, body.error.issues[0]?.message);
    return guarded(reply, async () => {
      const site = await sites.create(body.data);
      registry.audit('site.create', null, 'standalone', { id: site.id, name: site.name, domains: site.domains });
      reply.status(201);
      return { site };
    });
  });

  server.patch<{ Params: { id: string }; Body: unknown }>(`${base}/:id`, async (req, reply) => {
    const body = patchBody.safeParse(req.body);
    if (!body.success) return invalid(reply, body.error.issues[0]?.message);
    return guarded(reply, async () => {
      const site = await sites.update(req.params.id, body.data);
      registry.audit('site.update', null, 'standalone', { id: site.id, ...body.data });
      return { site };
    });
  });

  server.delete<{ Params: { id: string } }>(`${base}/:id`, async (req, reply) =>
    guarded(reply, async () => {
      await sites.remove(req.params.id);
      registry.audit('site.delete', null, 'standalone', { id: req.params.id });
      return { ok: true };
    }),
  );

  server.get<{ Params: { id: string } }>(`${base}/:id/files`, async (req, reply) => guarded(reply, async () => ({ files: await sites.files(req.params.id) })));

  server.post<{ Params: { id: string }; Querystring: unknown }>(`${base}/:id/upload`, async (req, reply) => {
    const query = uploadQuery.safeParse(req.query);
    if (!query.success) return invalid(reply, query.error.issues[0]?.message);
    let part;
    try {
      part = await req.file();
    } catch (err) {
      return sendFileError(reply, err);
    }
    if (!part) return fail(reply, 400, 'Keine Datei übertragen', 'no_file');
    try {
      const result = await sites.upload(req.params.id, { ...query.data, filename: part.filename }, part.file);
      if (result.done) registry.audit('site.upload', null, 'standalone', { id: req.params.id, file: part.filename, bytes: result.received });
      return { ok: true, ...result };
    } catch (err) {
      part.file.resume();
      return failed(reply, err);
    }
  });

  server.post<{ Params: { id: string }; Body: unknown }>(`${base}/:id/extract`, async (req, reply) => {
    const body = pathBody.safeParse(req.body);
    if (!body.success) return invalid(reply, body.error.issues[0]?.message);
    return guarded(reply, async () => {
      const dir = sites.dirOf(sites.get(req.params.id));
      const archive = await resolveEntry(dir, body.data.path);
      const result = await extractArchive(archive, path.dirname(archive));
      registry.audit('site.extract', null, 'standalone', { id: req.params.id, path: body.data.path, files: result.filesCount });
      return { ok: true, ...result };
    });
  });

  server.delete<{ Params: { id: string }; Body: unknown }>(`${base}/:id/files`, async (req, reply) => {
    const body = pathBody.safeParse(req.body);
    if (!body.success) return invalid(reply, body.error.issues[0]?.message);
    return guarded(reply, async () => {
      await deletePath(sites.dirOf(sites.get(req.params.id)), body.data.path);
      registry.audit('site.file_delete', null, 'standalone', { id: req.params.id, path: body.data.path });
      return { ok: true };
    });
  });
}
