import { PassThrough } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { WebSocket } from 'ws';
import { HostError, type RemoteHosts } from '../../hosts/remote.js';
import type { ServerRegistry } from '../../store/registry.js';
import { IngressError, type PlayerIngress } from '../../tunnel/ingress.js';

/**
 * Hauptrechner: Dateien, Backups und Einstellungen eines Servers auf einem Zusatzrechner. Ob das geht, entscheidet der
 * Zusatzrechner selbst (Freigabe „Verwaltung“). Alles hier ist Administratoren vorbehalten.
 */
interface Params { id: string; serverId: string; '*'?: string }
const BASE = '/api/v1/admin/hosts/:id/servers/:serverId';
interface NodeReply { status: number; size?: number; disposition?: string; message?: string; path?: string }

/** Die Meldung kommt vom anderen Rechner: nie ungeprueft lesen - ein Fehler hier wuerde den ganzen Core beenden. */
function nodeReply(data: Buffer): NodeReply | null {
  try {
    const v = JSON.parse(data.toString('utf8')) as NodeReply | null;
    return v && typeof v === 'object' && typeof v.status === 'number' ? v : null;
  } catch {
    return null;
  }
}

const fail = (reply: FastifyReply, status: number, message: string, code: string): FastifyReply => reply.status(status).send({ error: message, message, code });

export function registerHostFileRoutes(server: FastifyInstance, deps: { registry: ServerRegistry; remote: RemoteHosts; ingress?: PlayerIngress | undefined }): void {
  const { registry, remote, ingress } = deps;

  /** Die Knoten-ID, oder die Antwort ist schon geschrieben. */
  function nodeOf(params: Params, reply: FastifyReply): string | null {
    const nodeId = remote.has(params.id) ? remote.nodeIdOf(params.id) : null;
    if (!nodeId || !ingress) {
      fail(reply, 404, 'Dieser Rechner hat sich nicht selbst eingewählt', 'not_tunnel');
      return null;
    }
    return nodeId;
  }

  const forward = async (req: FastifyRequest<{ Params: Params }>, reply: FastifyReply): Promise<unknown> => {
    if (!nodeOf(req.params, reply)) return reply;
    const sub = req.params['*'] ?? '';
    const query = req.url.includes('?') ? `?${req.url.slice(req.url.indexOf('?') + 1)}` : '';
    try {
      const result = await remote.manage(req.params.id, req.params.serverId, req.method, `${sub}${query}`, req.body ?? undefined);
      if (req.method !== 'GET') registry.audit('host.server_manage', null, 'standalone', { hostId: req.params.id, serverId: req.params.serverId, action: `${req.method} ${sub}` });
      return result;
    } catch (err) {
      if (err instanceof HostError) return fail(reply, err.statusCode, err.message, err.code);
      throw err;
    }
  };
  server.route<{ Params: Params }>({ method: ['GET', 'PUT', 'POST', 'PATCH', 'DELETE'], url: `${BASE}/manage/*`, bodyLimit: 700_000, handler: forward });

  server.get<{ Params: Params; Querystring: { path?: string; backupId?: string } }>(`${BASE}/download`, async (req, reply) => {
    const nodeId = nodeOf(req.params, reply);
    if (!nodeId) return reply;
    const job = req.query.backupId ? { kind: 'backup', backupId: req.query.backupId } : { kind: 'file', path: req.query.path ?? '' };
    let ws: WebSocket;
    try {
      ws = await ingress!.connect(nodeId, '/core/v1/transfer', { serverId: req.params.serverId, ...job });
    } catch (err) {
      if (err instanceof IngressError) return fail(reply, 409, err.message, err.code);
      throw err;
    }
    const out = new PassThrough();
    // Abbrueche duerfen nie unbehandelt bleiben
    out.on('error', () => {});
    out.on('drain', () => ws.resume());
    out.on('close', () => ws.terminate());
    const head = await new Promise<{ status: number; size?: number; disposition?: string; message?: string }>((resolve) => {
      let size = -1;
      let got = 0;
      let started = false;
      ws.on('error', () => ws.terminate());
      ws.on('message', (data: Buffer, isBinary: boolean) => {
        if (!isBinary) {
          const info = nodeReply(data);
          if (!info || started) return ws.terminate();
          started = true;
          size = info.size ?? -1;
          resolve(info);
        } else {
          got += data.length;
          if (!out.write(data)) ws.pause();
        }
      });
      ws.on('close', () => {
        if (!started) resolve({ status: 502, message: 'Die Verbindung zum Zusatzrechner ist abgebrochen.' });
        // Zu wenig angekommen: die Antwort abbrechen statt eine halbe Datei als ganze auszuliefern
        if (size >= 0 && got !== size) out.destroy(new Error('Übertragung unvollständig'));
        else out.end();
      });
    });
    if (head.status !== 200) {
      out.destroy();
      return fail(reply, head.status === 404 ? 404 : 409, head.message ?? 'Herunterladen fehlgeschlagen', 'transfer_failed');
    }
    registry.audit('host.server_download', null, 'standalone', { hostId: req.params.id, serverId: req.params.serverId, ...job });
    reply.header('Content-Type', 'application/octet-stream');
    if (head.disposition) reply.header('Content-Disposition', head.disposition);
    if (head.size !== undefined && head.size >= 0) reply.header('Content-Length', head.size);
    return reply.send(out);
  });

  server.post<{ Params: Params; Querystring: { path?: string } }>(`${BASE}/upload`, async (req, reply) => {
    const nodeId = nodeOf(req.params, reply);
    if (!nodeId) return reply;
    const part = await req.file();
    if (!part) return fail(reply, 400, 'Keine Datei übertragen', 'no_file');
    let ws: WebSocket;
    try {
      ws = await ingress!.connect(nodeId, '/core/v1/transfer', { serverId: req.params.serverId, kind: 'upload', path: req.query.path ?? '', filename: part.filename });
    } catch (err) {
      part.file.resume();
      if (err instanceof IngressError) return fail(reply, 409, err.message, err.code);
      throw err;
    }
    const answer = new Promise<{ status: number; message?: string; path?: string }>((resolve) => {
      ws.on('error', () => ws.terminate());
      ws.on('message', (data: Buffer, isBinary: boolean) => {
        if (isBinary) return;
        const info = nodeReply(data);
        if (info) resolve(info);
        else ws.terminate();
      });
      ws.on('close', () => resolve({ status: 502, message: 'Die Verbindung zum Zusatzrechner ist abgebrochen.' }));
    });
    try {
      for await (const chunk of part.file as AsyncIterable<Buffer>) {
        // In kleinen Stuecken: der Knoten nimmt je Nachricht nur begrenzt an
        for (let i = 0; i < chunk.length && ws.readyState === ws.OPEN; i += 65_536) {
          await new Promise<void>((resolve) => ws.send(chunk.subarray(i, i + 65_536), { binary: true }, () => resolve()));
        }
      }
      if (part.file.truncated) ws.terminate();
      else if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ end: true }), { binary: false });
    } catch {
      ws.terminate();
    }
    if (part.file.truncated) return fail(reply, 413, 'Die Datei ist zu groß', 'too_large');
    const result = await answer;
    ws.close();
    if (result.status !== 200) return fail(reply, 409, result.message ?? 'Hochladen fehlgeschlagen', 'transfer_failed');
    registry.audit('host.server_upload', null, 'standalone', { hostId: req.params.id, serverId: req.params.serverId, path: result.path });
    return { ok: true, path: result.path };
  });
}
