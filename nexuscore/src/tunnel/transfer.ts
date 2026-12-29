import http from 'node:http';
import { WebSocket } from 'ws';
import { keepAlive } from './relay.js';

/**
 * Knoten-Seite der Datei-Uebertragung: eine eigene Verbindung zum Hauptrechner, am anderen Ende die vorhandene Route des
 * eigenen Cores (Herunterladen, Backup herunterladen, Hochladen). So gelten dieselben Pruefungen wie in der Oberflaeche.
 */
export interface TransferJob {
  ticket: string;
  direction: 'download' | 'upload';
  /** Route des eigenen Cores, schon geprueft. */
  url: string;
  filename?: string;
}
export interface LocalCore { host: string; port: number; headers: Record<string, string> }

const BACKLOG = 1024 * 1024;

export async function transfer(master: { url: string; token: string }, local: LocalCore, job: TransferJob): Promise<void> {
  const ws = new WebSocket(master.url, { headers: { authorization: `Bearer ${master.token}`, 'x-relay-ticket': job.ticket }, handshakeTimeout: 8000, maxPayload: 2 * 1024 * 1024, perMessageDeflate: false });
  keepAlive(ws);
  ws.on('error', () => ws.terminate());
  await new Promise<void>((resolve, reject) => {
    const failed = (): void => reject(new Error('Der Hauptrechner hat die Übertragung abgewiesen.'));
    ws.once('close', failed);
    ws.once('open', () => {
      ws.off('close', failed);
      if (job.direction === 'download') download(ws, local, job);
      else upload(ws, local, job);
      resolve();
    });
  });
}

const info = (ws: WebSocket, value: unknown): void => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(value), { binary: false });
};

function download(ws: WebSocket, local: LocalCore, job: TransferJob): void {
  const req = http.get({ agent: false, host: local.host, port: local.port, path: job.url, headers: local.headers }, (res) => {
    if (res.statusCode !== 200) {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => {
        let message = `Fehler ${res.statusCode}`;
        try {
          message = (JSON.parse(Buffer.concat(parts).toString('utf8')) as { message?: string }).message ?? message;
        } catch {
          /* keine JSON-Antwort */
        }
        info(ws, { status: res.statusCode, message });
        ws.close();
      });
      return;
    }
    info(ws, { status: 200, size: Number(res.headers['content-length'] ?? -1), disposition: res.headers['content-disposition'] ?? '' });
    res.on('data', (chunk: Buffer) => {
      ws.send(chunk, { binary: true }, () => {
        if (ws.bufferedAmount < BACKLOG) res.resume();
      });
      if (ws.bufferedAmount >= BACKLOG) res.pause();
    });
    res.on('end', () => ws.close());
    res.on('error', () => ws.terminate());
  });
  req.on('error', () => ws.terminate());
  ws.on('close', () => req.destroy());
}

function upload(ws: WebSocket, local: LocalCore, job: TransferJob): void {
  const boundary = `nx-${job.ticket}`;
  let complete = false;
  const req = http.request(
    { agent: false, host: local.host, port: local.port, path: job.url, method: 'POST', headers: { ...local.headers, 'content-type': `multipart/form-data; boundary=${boundary}` } },
    (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => {
        ws.resume();
        let body: { message?: string; path?: string } = {};
        try {
          body = JSON.parse(Buffer.concat(parts).toString('utf8')) as typeof body;
        } catch {
          /* keine JSON-Antwort */
        }
        info(ws, { status: res.statusCode, ...(body.message ? { message: body.message } : {}), ...(body.path ? { path: body.path } : {}) });
        ws.close();
      });
    },
  );
  req.on('error', () => ws.terminate());
  req.write(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${job.filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`);
  ws.on('message', (data: Buffer, isBinary: boolean) => {
    if (complete) return;
    if (!isBinary) {
      // Erst die ausdrueckliche Schlussmeldung macht die Datei gueltig: ein Abbruch hinterlaesst nichts
      complete = true;
      // War die Leitung gerade gebremst, kommt nach dem Ende kein 'drain' mehr - sie bliebe fuer immer angehalten
      ws.resume();
      req.end(`\r\n--${boundary}--\r\n`);
    } else if (!req.write(data) && !ws.isPaused) {
      ws.pause();
      req.once('drain', () => ws.resume());
    }
  });
  ws.on('close', () => {
    if (!complete) req.destroy();
  });
}
