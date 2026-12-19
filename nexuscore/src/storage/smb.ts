import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import smb2 from '@awo00/smb2';
import { counter, joinRemote, partName, pathSegments, StorageDriverError, type PutOptions, type RemoteEntry, type StorageDriver } from './driver.js';

export interface SmbOptions {
  host: string;
  port?: number | undefined;
  /** Name der Freigabe (z. B. "backups"). */
  share: string;
  domain?: string | undefined;
  username: string;
  password: string;
  path?: string | undefined;
}

type SmbSession = Awaited<ReturnType<InstanceType<typeof smb2.Client>['authenticate']>>;
type Tree = Awaited<ReturnType<SmbSession['connectTree']>>;

/**
 * SMB direkt, ohne das NAS einzuhaengen (reine JS-Bibliothek, SMB 2). Aeltere und strenge Geraete (SMB-Signierung oder
 * -Verschluesselung erzwungen) lehnen sie ab: Dann die Freigabe im Betriebssystem einhaengen und den "lokalen Pfad" nehmen.
 */
export class SmbDriver implements StorageDriver {
  readonly kind = 'smb' as const;
  private client: InstanceType<typeof smb2.Client> | null = null;
  private tree: Tree | null = null;

  constructor(private readonly o: SmbOptions) {}

  private full(remotePath: string): string {
    return joinRemote(this.o.path ?? '', remotePath).replace(/\//g, '\\');
  }

  private async t(): Promise<Tree> {
    if (this.tree) return this.tree;
    const o = this.o;
    const client = new smb2.Client(o.host, { port: o.port ?? 445, connectTimeout: 15_000, requestTimeout: 60_000 });
    client.on('error', () => undefined);
    try {
      const session = await client.authenticate({ domain: o.domain ?? '', username: o.username, password: o.password });
      this.tree = await session.connectTree(o.share);
      this.client = client;
      return this.tree;
    } catch (err) {
      await client.close().catch(() => undefined);
      const message = err instanceof Error ? err.message : String(err);
      throw new StorageDriverError(/logon|auth|denied|STATUS_/i.test(message) ? `Anmeldung oder Freigabe abgelehnt (${message})` : `Keine Verbindung: ${message}`, 'unreachable');
    }
  }

  private async mkdirs(tree: Tree, dir: string): Promise<void> {
    let cur = '';
    for (const part of pathSegments(dir.replace(/\\/g, '/'))) {
      cur = cur ? `${cur}\\${part}` : part;
      if (!(await tree.exists(cur))) await tree.createDirectory(cur);
    }
  }

  async test(): Promise<{ ok: boolean; message: string }> {
    try {
      const tree = await this.t();
      const base = this.full('');
      if (base) await this.mkdirs(tree, base);
      await tree.readDirectory(base || undefined);
      const probe = base ? `${base}\\.nexuscore-test-${crypto.randomBytes(4).toString('hex')}` : `.nexuscore-test-${crypto.randomBytes(4).toString('hex')}`;
      await tree.createFile(probe, 'test').catch(() => {
        throw new StorageDriverError(`In die Freigabe "${this.o.share}" kann nicht geschrieben werden`, 'not_writable');
      });
      await tree.removeFile(probe).catch(() => undefined);
      return { ok: true, message: `SMB erreichbar (\\\\${this.o.host}\\${this.o.share})` };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  async put(remotePath: string, source: Readable, opts: PutOptions = {}): Promise<void> {
    const tree = await this.t();
    const dest = this.full(remotePath);
    const tmp = partName(dest);
    await this.mkdirs(tree, dest.slice(0, Math.max(0, dest.lastIndexOf('\\'))));
    try {
      const out = await tree.createFileWriteStream(tmp);
      await pipeline(source, counter(opts.onProgress), out, ...(opts.signal ? [{ signal: opts.signal }] : []));
      if (await tree.exists(dest)) await tree.removeFile(dest);
      await tree.renameFile(tmp, dest);
    } catch (err) {
      await tree.removeFile(tmp).catch(() => undefined);
      throw err;
    }
  }

  async get(remotePath: string): Promise<Readable> {
    const tree = await this.t();
    return tree.createFileReadStream(this.full(remotePath));
  }

  async list(dir: string): Promise<RemoteEntry[]> {
    const tree = await this.t();
    const entries = await tree.readDirectory(this.full(dir) || undefined).catch(() => []);
    return entries
      .filter((e) => e.type === 'File')
      .map((e) => ({ name: e.filename, bytes: Number(e.fileSize), modifiedAt: e.lastWriteTime ? new Date(e.lastWriteTime).toISOString() : null }));
  }

  async remove(remotePath: string): Promise<void> {
    const tree = await this.t();
    const p = this.full(remotePath);
    if (await tree.exists(p)) await tree.removeFile(p);
  }

  async exists(remotePath: string): Promise<boolean> {
    const tree = await this.t();
    return tree.exists(this.full(remotePath));
  }

  async close(): Promise<void> {
    await this.tree?.disconnect().catch(() => undefined);
    await this.client?.close().catch(() => undefined);
    this.tree = null;
    this.client = null;
  }
}
