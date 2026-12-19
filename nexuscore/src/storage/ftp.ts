import crypto from 'node:crypto';
import { PassThrough, Readable } from 'node:stream';
import * as ftp from 'basic-ftp';
import { counter, joinRemote, partName, StorageDriverError, type PutOptions, type RemoteEntry, type StorageDriver } from './driver.js';

export interface FtpOptions {
  host: string;
  port?: number | undefined;
  username: string;
  password: string;
  /** none = unverschluesselt, explicit = FTPS mit STARTTLS (Port 21), implicit = FTPS (Port 990). */
  secure?: 'none' | 'explicit' | 'implicit' | undefined;
  /** Ungueltige Zertifikate zulassen (NAS mit eigenem Zertifikat). */
  allowSelfSigned?: boolean | undefined;
  path?: string | undefined;
}

/** FTP und FTPS (basic-ftp). Eine Verbindung macht immer nur eins nach dem anderen. */
export class FtpDriver implements StorageDriver {
  readonly kind = 'ftp' as const;
  private client: ftp.Client | null = null;

  constructor(private readonly o: FtpOptions) {}

  private base(): string {
    return this.o.path ? '/' + joinRemote(this.o.path) : '/';
  }

  private full(remotePath: string): string {
    const rel = joinRemote(remotePath);
    const base = this.base();
    return rel ? `${base === '/' ? '' : base}/${rel}` : base;
  }

  private async c(): Promise<ftp.Client> {
    if (this.client) return this.client;
    const o = this.o;
    const client = new ftp.Client(30_000);
    try {
      await client.access({
        host: o.host,
        port: o.port ?? (o.secure === 'implicit' ? 990 : 21),
        user: o.username,
        password: o.password,
        secure: o.secure === 'implicit' ? 'implicit' : o.secure === 'explicit',
        secureOptions: { rejectUnauthorized: !o.allowSelfSigned },
      });
    } catch (err) {
      client.close();
      const message = err instanceof Error ? err.message : String(err);
      throw new StorageDriverError(/530|login|auth/i.test(message) ? 'Anmeldung abgelehnt (Benutzer oder Passwort falsch)' : `Keine Verbindung: ${message}`, 'unreachable');
    }
    this.client = client;
    return client;
  }

  async test(): Promise<{ ok: boolean; message: string }> {
    try {
      const c = await this.c();
      const base = this.base();
      await c.ensureDir(base);
      await c.cd('/');
      const probe = `${base === '/' ? '' : base}/.nexuscore-test-${crypto.randomBytes(4).toString('hex')}`;
      await c.uploadFrom(Readable.from([Buffer.from('test')]), probe).catch(() => {
        throw new StorageDriverError(`In den Ordner "${base}" kann nicht geschrieben werden`, 'not_writable');
      });
      await c.remove(probe).catch(() => undefined);
      const how = this.o.secure === 'none' || !this.o.secure ? 'unverschlüsselt!' : 'verschlüsselt';
      return { ok: true, message: `FTP erreichbar (${this.o.username}@${this.o.host}, ${how})` };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  async put(remotePath: string, source: Readable, opts: PutOptions = {}): Promise<void> {
    const c = await this.c();
    const dest = this.full(remotePath);
    const tmp = partName(dest);
    await c.ensureDir(dest.slice(0, dest.lastIndexOf('/')) || '/');
    await c.cd('/');
    const counted = source.pipe(counter(opts.onProgress));
    source.once('error', (e) => counted.destroy(e));
    const abort = (): void => c.close();
    opts.signal?.addEventListener('abort', abort, { once: true });
    try {
      await c.uploadFrom(counted, tmp);
      await c.remove(dest).catch(() => undefined);
      await c.rename(tmp, dest);
    } catch (err) {
      await c.remove(tmp).catch(() => undefined);
      throw err;
    } finally {
      opts.signal?.removeEventListener('abort', abort);
    }
  }

  async get(remotePath: string): Promise<Readable> {
    const c = await this.c();
    const out = new PassThrough();
    c.downloadTo(out, this.full(remotePath)).then(
      () => out.end(),
      (e: Error) => out.destroy(e),
    );
    return out;
  }

  async list(dir: string): Promise<RemoteEntry[]> {
    const c = await this.c();
    const items = await c.list(this.full(dir)).catch(() => [] as ftp.FileInfo[]);
    return items.filter((i) => i.isFile).map((i) => ({ name: i.name, bytes: i.size, modifiedAt: i.modifiedAt ? i.modifiedAt.toISOString() : null }));
  }

  async remove(remotePath: string): Promise<void> {
    const c = await this.c();
    await c.remove(this.full(remotePath)).catch((e: Error & { code?: number }) => {
      if (e.code !== 550) throw e; // 550 = nicht vorhanden
    });
  }

  async exists(remotePath: string): Promise<boolean> {
    const c = await this.c();
    return c.size(this.full(remotePath)).then(() => true, () => false);
  }

  async close(): Promise<void> {
    this.client?.close();
    this.client = null;
  }
}
