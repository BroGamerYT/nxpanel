import crypto from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import { counter, partName, pathSegments, type PutOptions, type RemoteEntry, type StorageDriver } from './driver.js';

/**
 * Lokaler Pfad auf diesem Rechner. Auch fuer ein eingehaengtes NAS (SMB/NFS unter Linux, Laufwerk oder UNC-Pfad unter Windows):
 * Das Betriebssystem haengt es ein, der Core schreibt nur in den Ordner.
 */
export class LocalDriver implements StorageDriver {
  readonly kind = 'local_path' as const;

  constructor(private readonly root: string) {}

  private abs(remotePath: string): string {
    return path.join(this.root, ...pathSegments(remotePath));
  }

  async test(): Promise<{ ok: boolean; message: string }> {
    try {
      const probe = path.join(this.root, `.nexuscore-test-${crypto.randomBytes(4).toString('hex')}`);
      await fs.writeFile(probe, 'test', { flag: 'wx' });
      await fs.rm(probe, { force: true });
      return { ok: true, message: `Lokaler Pfad "${this.root}" ist zugänglich und beschreibbar` };
    } catch {
      return { ok: false, message: `Lokaler Pfad "${this.root}" existiert nicht oder ist nicht beschreibbar` };
    }
  }

  async put(remotePath: string, source: Readable, opts: PutOptions = {}): Promise<void> {
    const dest = this.abs(remotePath);
    const tmp = partName(dest);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    try {
      await pipeline(source, counter(opts.onProgress), createWriteStream(tmp, { flags: 'w' }), ...(opts.signal ? [{ signal: opts.signal }] : []));
      await fs.rename(tmp, dest);
    } catch (err) {
      await fs.rm(tmp, { force: true });
      throw err;
    }
  }

  async get(remotePath: string): Promise<Readable> {
    return createReadStream(this.abs(remotePath));
  }

  async list(dir: string): Promise<RemoteEntry[]> {
    const base = this.abs(dir);
    const names = await fs.readdir(base).catch(() => [] as string[]);
    const out: RemoteEntry[] = [];
    for (const name of names) {
      const st = await fs.stat(path.join(base, name)).catch(() => null);
      if (st?.isFile()) out.push({ name, bytes: st.size, modifiedAt: st.mtime.toISOString() });
    }
    return out;
  }

  async remove(remotePath: string): Promise<void> {
    await fs.rm(this.abs(remotePath), { force: true });
  }

  async exists(remotePath: string): Promise<boolean> {
    return fs.stat(this.abs(remotePath)).then((s) => s.isFile(), () => false);
  }

  async close(): Promise<void> {}
}
