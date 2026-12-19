import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import ssh2 from 'ssh2';
import { generateHostKey } from '../../src/sftp/server.js';

/**
 * Ein kleiner, echter SFTP-Server fuer Tests: Dateien liegen in einem Ordner (`root`). Genug fuer Hochladen, Lesen, Auflisten,
 * Umbenennen und Loeschen - so laufen die Treiber-Tests gegen ein echtes Protokoll statt gegen Attrappen.
 */
const { STATUS_CODE: S, flagsToString } = ssh2.utils.sftp;

export interface Box {
  port: number;
  root: string;
  close: () => Promise<void>;
}

export function startSftpBox(opts: { root: string; user: string; password: string; port?: number }): Promise<Box> {
  const hostKey = generateHostKey();
  const real = (p: string): string => path.join(opts.root, path.posix.normalize('/' + p.replace(/\\/g, '/')));
  const box = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
    client.on('authentication', (ctx) => (ctx.method === 'password' && ctx.username === opts.user && ctx.password === opts.password ? ctx.accept() : ctx.reject(['password'])));
    client.on('ready', () =>
      client.on('session', (accept) =>
        accept().on('sftp', (acceptSftp) => {
          const sftp = acceptSftp();
          const handles = new Map<string, { fd?: number; dir?: string[]; path: string }>();
          let next = 0;
          const newHandle = (h: { fd?: number; dir?: string[]; path: string }): Buffer => {
            const id = Buffer.from(String(++next));
            handles.set(id.toString(), h);
            return id;
          };
          const errStatus = (id: number, e: NodeJS.ErrnoException): void => sftp.status(id, e.code === 'ENOENT' ? S.NO_SUCH_FILE : e.code === 'EACCES' ? S.PERMISSION_DENIED : S.FAILURE);
          const attrsOf = (st: fsSync.Stats) => ({ mode: st.mode, uid: 0, gid: 0, size: st.size, atime: Math.floor(st.atimeMs / 1000), mtime: Math.floor(st.mtimeMs / 1000) });

          sftp.on('REALPATH', (id: number, p: string) => sftp.name(id, [{ filename: path.posix.normalize('/' + p), longname: p, attrs: {} as never }]));
          const stat = (id: number, p: string): void => {
            fs.stat(real(p)).then((st) => sftp.attrs(id, attrsOf(st)), (e) => errStatus(id, e));
          };
          sftp.on('STAT', stat);
          sftp.on('LSTAT', stat);
          sftp.on('MKDIR', (id: number, p: string) => fs.mkdir(real(p)).then(() => sftp.status(id, S.OK), (e) => errStatus(id, e)));
          sftp.on('OPEN', (id: number, p: string, flags: number) => {
            const f = flagsToString(flags) ?? 'r';
            fsSync.open(real(p), f, (e, fd) => (e ? errStatus(id, e) : sftp.handle(id, newHandle({ fd, path: real(p) }))));
          });
          sftp.on('READ', (id: number, h: Buffer, offset: number, length: number) => {
            const entry = handles.get(h.toString());
            if (entry?.fd === undefined) return sftp.status(id, S.FAILURE);
            const buf = Buffer.alloc(length);
            fsSync.read(entry.fd, buf, 0, length, offset, (e, n) => (e ? errStatus(id, e) : n === 0 ? sftp.status(id, S.EOF) : sftp.data(id, buf.subarray(0, n))));
          });
          sftp.on('WRITE', (id: number, h: Buffer, offset: number, data: Buffer) => {
            const entry = handles.get(h.toString());
            if (entry?.fd === undefined) return sftp.status(id, S.FAILURE);
            fsSync.write(entry.fd, data, 0, data.length, offset, (e) => (e ? errStatus(id, e) : sftp.status(id, S.OK)));
          });
          sftp.on('FSTAT', (id: number, h: Buffer) => {
            const entry = handles.get(h.toString());
            if (entry?.fd === undefined) return sftp.status(id, S.FAILURE);
            fsSync.fstat(entry.fd, (e, st) => (e ? errStatus(id, e) : sftp.attrs(id, attrsOf(st))));
          });
          sftp.on('CLOSE', (id: number, h: Buffer) => {
            const entry = handles.get(h.toString());
            handles.delete(h.toString());
            if (entry?.fd !== undefined) fsSync.close(entry.fd, () => sftp.status(id, S.OK));
            else sftp.status(id, S.OK);
          });
          sftp.on('REMOVE', (id: number, p: string) => fs.unlink(real(p)).then(() => sftp.status(id, S.OK), (e) => errStatus(id, e)));
          sftp.on('RENAME', (id: number, a: string, b: string) => fs.rename(real(a), real(b)).then(() => sftp.status(id, S.OK), (e) => errStatus(id, e)));
          sftp.on('OPENDIR', (id: number, p: string) => {
            fs.readdir(real(p)).then(
              (names) => sftp.handle(id, newHandle({ dir: names, path: real(p) })),
              (e) => errStatus(id, e),
            );
          });
          sftp.on('READDIR', async (id: number, h: Buffer) => {
            const entry = handles.get(h.toString());
            if (!entry?.dir || entry.dir.length === 0) return sftp.status(id, S.EOF);
            const names = entry.dir.splice(0, entry.dir.length);
            const list = [];
            for (const name of names) {
              const st = await fs.stat(path.join(entry.path, name));
              list.push({ filename: name, longname: name, attrs: attrsOf(st) });
            }
            sftp.name(id, list);
          });
        }),
      ),
    );
    client.on('error', () => {});
  });
  return new Promise((resolve) =>
    box.listen(opts.port ?? 0, '127.0.0.1', () => {
      const addr = box.address() as { port: number };
      resolve({ port: addr.port, root: opts.root, close: () => new Promise<void>((r) => box.close(() => r())) });
    }),
  );
}
