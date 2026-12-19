import crypto from 'node:crypto';
import type { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { counter, joinRemote, StorageDriverError, type PutOptions, type RemoteEntry, type StorageDriver } from './driver.js';

export interface S3Options {
  /** Leer = AWS. Sonst die Adresse des S3-kompatiblen Dienstes (Backblaze, MinIO, Hetzner, Wasabi, Synology C2 ...). */
  endpoint?: string | undefined;
  region?: string | undefined;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  prefix?: string | undefined;
  forcePathStyle?: boolean | undefined;
}

/** S3 und alles, was dasselbe spricht. Grosse Dateien gehen als Multipart-Upload (je 64 MB) - 10-GB-Archive sind kein Problem. */
export class S3Driver implements StorageDriver {
  readonly kind = 's3' as const;
  private readonly client: S3Client;

  constructor(private readonly o: S3Options) {
    this.client = new S3Client({
      region: o.region ?? 'us-east-1',
      ...(o.endpoint ? { endpoint: o.endpoint } : {}),
      forcePathStyle: o.forcePathStyle ?? Boolean(o.endpoint),
      credentials: { accessKeyId: o.accessKeyId, secretAccessKey: o.secretAccessKey },
      maxAttempts: 4,
    });
  }

  private key(remotePath: string): string {
    return joinRemote(this.o.prefix ?? '', remotePath);
  }

  async test(): Promise<{ ok: boolean; message: string }> {
    const where = this.o.endpoint ?? 'AWS S3';
    try {
      const probe = this.key(`.nexuscore-test-${crypto.randomBytes(4).toString('hex')}`);
      await this.client.send(new PutObjectCommand({ Bucket: this.o.bucket, Key: probe, Body: 'test' }));
      await this.client.send(new DeleteObjectCommand({ Bucket: this.o.bucket, Key: probe })).catch(() => undefined);
      return { ok: true, message: `S3 erreichbar (${where}, Bucket ${this.o.bucket}) und beschreibbar` };
    } catch (err) {
      const e = err as { name?: string; message?: string; $metadata?: { httpStatusCode?: number } };
      const status = e.$metadata?.httpStatusCode;
      const why =
        e.name === 'NoSuchBucket'
          ? `Den Bucket "${this.o.bucket}" gibt es nicht`
          : status === 403 || e.name === 'InvalidAccessKeyId' || e.name === 'SignatureDoesNotMatch'
            ? 'Zugriff abgelehnt (Schlüssel falsch oder keine Schreibrechte)'
            : `Keine Verbindung: ${e.message ?? e.name ?? 'unbekannter Fehler'}`;
      return { ok: false, message: why };
    }
  }

  async put(remotePath: string, source: Readable, opts: PutOptions = {}): Promise<void> {
    // Bei S3 erscheint das Objekt erst, wenn der Multipart-Upload abgeschlossen ist - ein Zwischennamen braucht es nicht
    const counted = source.pipe(counter(opts.onProgress));
    const upload = new Upload({
      client: this.client,
      params: { Bucket: this.o.bucket, Key: this.key(remotePath), Body: counted },
      queueSize: 4,
      partSize: 64 * 1024 * 1024,
      leavePartsOnError: false,
    });
    source.once('error', (e) => counted.destroy(e));
    const abort = (): void => void upload.abort().catch(() => undefined);
    opts.signal?.addEventListener('abort', abort, { once: true });
    try {
      await upload.done();
    } finally {
      opts.signal?.removeEventListener('abort', abort);
    }
  }

  async get(remotePath: string): Promise<Readable> {
    const r = await this.client.send(new GetObjectCommand({ Bucket: this.o.bucket, Key: this.key(remotePath) })).catch((e: { name?: string }) => {
      throw new StorageDriverError(e.name === 'NoSuchKey' ? 'Datei nicht auf dem Ziel gefunden' : 'Datei konnte nicht gelesen werden', 'not_found');
    });
    return r.Body as Readable;
  }

  async list(dir: string): Promise<RemoteEntry[]> {
    const prefix = this.key(dir);
    const out: RemoteEntry[] = [];
    let token: string | undefined;
    do {
      const r = await this.client.send(new ListObjectsV2Command({ Bucket: this.o.bucket, Prefix: prefix ? `${prefix}/` : '', Delimiter: '/', ContinuationToken: token }));
      for (const c of r.Contents ?? []) {
        const name = (c.Key ?? '').slice(prefix ? prefix.length + 1 : 0);
        if (name && !name.includes('/')) out.push({ name, bytes: c.Size ?? 0, modifiedAt: c.LastModified ? c.LastModified.toISOString() : null });
      }
      token = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (token);
    return out;
  }

  async remove(remotePath: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.o.bucket, Key: this.key(remotePath) }));
  }

  async exists(remotePath: string): Promise<boolean> {
    return this.client.send(new HeadObjectCommand({ Bucket: this.o.bucket, Key: this.key(remotePath) })).then(() => true, () => false);
  }

  async close(): Promise<void> {
    this.client.destroy();
  }
}
