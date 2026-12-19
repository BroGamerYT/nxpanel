import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import ssh2 from 'ssh2';
import { counter, joinRemote, partName, StorageDriverError, type PutOptions, type RemoteEntry, type StorageDriver } from './driver.js';

export interface SftpOptions {
  host: string;
  port?: number | undefined;
  username: string;
  password?: string | undefined;
  privateKey?: string | undefined;
  passphrase?: string | undefined;
  /** Basisordner auf dem Server (Standard: Heimordner des Benutzers). */
  path?: string | undefined;
  /** Gemerkter Host-Schluessel; weicht der gesehene ab, wird nicht angemeldet. */
  pinnedFingerprint?: string | undefined;
  /** Wird beim ersten erfolgreichen Anmelden mit dem gesehenen Schluessel aufgerufen (zum Merken). */
  onFingerprint?: ((fingerprint: string) => void) | undefined;
}

type Sftp = ssh2.SFTPWrapper;

/** SFTP ueber SSH (NAS, Storage Box, jeder Linux-Rechner). */
export class SftpDriver implements StorageDriver {
  readonly kind = 'sftp' as const;
  private client: ssh2.Client | null = null;
  private sftp: Sftp | null = null;
  seenFingerprint: string | undefined;

  constructor(private readonly o: SftpOptions) {}

  private base(): string {
    return this.o.path ? this.o.path.replace(/\/+$/, '') : '.';
  }

  private full(remotePath: string): string {
    const rel = joinRemote(remotePath);
    const base = this.base();
    return rel ? `${base}/${rel}` : base;
  }

  async connect(): Promise<void> {
    if (this.sftp) return;
    const o = this.o;
    const client = new ssh2.Client();
    await new Promise<void>((resolve, reject) => {
      client
        .on('ready', () => resolve())
        .on('error', (err: Error & { level?: string }) =>
          reject(
            new StorageDriverError(
              err.level === 'client-authentication' ? 'Anmeldung abgelehnt (Benutzer oder Passwort/Schlüssel falsch)' : `Keine Verbindung: ${err.message}`,
              err.level === 'client-authentication' ? 'auth_failed' : 'unreachable',
            ),
          ),
        )
        .connect({
          host: o.host,
          port: o.port ?? 22,
          username: o.username,
          ...(o.password ? { password: o.password } : {}),
          ...(o.privateKey ? { privateKey: o.privateKey, ...(o.passphrase ? { passphrase: o.passphrase } : {}) } : {}),
          readyTimeout: 15_000,
          keepaliveInterval: 15_000,
          hostVerifier: (key: Buffer) => {
            this.seenFingerprint = `SHA256:${crypto.createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`;
            if (o.pinnedFingerprint && o.pinnedFingerprint !== this.seenFingerprint) {
              reject(
                new StorageDriverError(
                  `Der Host-Schlüssel hat sich geändert (erwartet ${o.pinnedFingerprint}, jetzt ${this.seenFingerprint}) - nicht anmelden. Ziel neu anlegen, wenn der Wechsel gewollt ist.`,
                  'host_key_changed',
                ),
              );
              return false;
            }
            return true;
          },
        });
    });
    this.client = client;
    this.sftp = await new Promise<Sftp>((resolve, reject) => client.sftp((err, s) => (err ? reject(new StorageDriverError(`SFTP nicht verfügbar: ${err.message}`, 'no_sftp')) : resolve(s))));
    if (this.seenFingerprint && !o.pinnedFingerprint) o.onFingerprint?.(this.seenFingerprint);
  }

  private async s(): Promise<Sftp> {
    await this.connect();
    return this.sftp as Sftp;
  }

  private call<T>(fn: (cb: (err: Error | null | undefined, v?: T) => void) => void): Promise<T> {
    return new Promise((resolve, reject) => fn((err, v) => (err ? reject(err) : resolve(v as T))));
  }

  private async mkdirs(sftp: Sftp, dir: string): Promise<void> {
    const parts = dir.split('/');
    let cur = dir.startsWith('/') ? '/' : '';
    for (const part of parts) {
      if (!part || part === '.') continue;
      cur = cur === '' ? part : cur === '/' ? `/${part}` : `${cur}/${part}`;
      const exists = await this.call<ssh2.Stats>((cb) => sftp.stat(cur, cb)).then(() => true, () => false);
      if (!exists) await this.call<void>((cb) => sftp.mkdir(cur, (e) => cb(e))).catch(async (e: Error) => {
        // Zwischenzeitlich von jemand anderem angelegt?
        const now = await this.call<ssh2.Stats>((cb) => sftp.stat(cur, cb)).then(() => true, () => false);
        if (!now) throw e;
      });
    }
  }

  async test(): Promise<{ ok: boolean; message: string }> {
    try {
      const sftp = await this.s();
      const base = this.base();
      await this.mkdirs(sftp, base).catch(() => undefined); // fehlender Zielordner wird angelegt
      await this.call((cb) => sftp.readdir(base, cb)).catch(() => {
        throw new StorageDriverError(`Der Ordner "${base}" ist nicht lesbar`, 'not_readable');
      });
      const probe = `${base}/.nexuscore-test-${crypto.randomBytes(4).toString('hex')}`;
      await this.call<void>((cb) => sftp.writeFile(probe, 'test', (e) => cb(e))).catch(() => {
        throw new StorageDriverError(`In den Ordner "${base}" kann nicht geschrieben werden`, 'not_writable');
      });
      await this.call<void>((cb) => sftp.unlink(probe, (e) => cb(e))).catch(() => undefined);
      return { ok: true, message: `SFTP erreichbar (${this.o.username}@${this.o.host}), Host-Schlüssel ${this.seenFingerprint ?? ''}`.trim() };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  async put(remotePath: string, source: Readable, opts: PutOptions = {}): Promise<void> {
    const sftp = await this.s();
    const dest = this.full(remotePath);
    const tmp = partName(dest);
    await this.mkdirs(sftp, dest.slice(0, dest.lastIndexOf('/')));
    try {
      await pipeline(source, counter(opts.onProgress), sftp.createWriteStream(tmp), ...(opts.signal ? [{ signal: opts.signal }] : []));
      await this.call<void>((cb) => sftp.unlink(dest, (e) => cb(e))).catch(() => undefined);
      await this.call<void>((cb) => sftp.rename(tmp, dest, (e) => cb(e)));
    } catch (err) {
      await this.call<void>((cb) => sftp.unlink(tmp, (e) => cb(e))).catch(() => undefined);
      throw err;
    }
  }

  async get(remotePath: string): Promise<Readable> {
    const sftp = await this.s();
    return sftp.createReadStream(this.full(remotePath));
  }

  async list(dir: string): Promise<RemoteEntry[]> {
    const sftp = await this.s();
    const items = await this.call<ssh2.FileEntryWithStats[]>((cb) => sftp.readdir(this.full(dir), cb)).catch(() => [] as ssh2.FileEntryWithStats[]);
    return items.filter((i) => i.attrs.isFile()).map((i) => ({ name: i.filename, bytes: i.attrs.size, modifiedAt: new Date(i.attrs.mtime * 1000).toISOString() }));
  }

  async remove(remotePath: string): Promise<void> {
    const sftp = await this.s();
    await this.call<void>((cb) => sftp.unlink(this.full(remotePath), (e) => cb(e))).catch((e: Error & { code?: number }) => {
      if (e.code !== 2) throw e; // 2 = nicht vorhanden
    });
  }

  async exists(remotePath: string): Promise<boolean> {
    const sftp = await this.s();
    return this.call<ssh2.Stats>((cb) => sftp.stat(this.full(remotePath), cb)).then((st) => st.isFile(), () => false);
  }

  async close(): Promise<void> {
    this.client?.end();
    this.client = null;
    this.sftp = null;
  }
}
