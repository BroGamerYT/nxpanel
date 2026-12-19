import { Transform, type Readable } from 'node:stream';

/**
 * Externe Speicher fuer Backups: Jedes Protokoll ist ein eigener Treiber hinter derselben Schnittstelle.
 * Der Core kennt keine festen Ziele - was angeschlossen ist, steht nur in der eigenen Datenbank (Angaben) und im
 * Geheimnis-Speicher (Passwoerter, Schluessel), nie im Repository.
 */

export type TargetKind = 'local_path' | 'sftp' | 'ftp' | 'smb' | 's3';

export const TARGET_KINDS: readonly TargetKind[] = ['local_path', 'sftp', 'ftp', 'smb', 's3'];

export interface RemoteEntry {
  name: string;
  bytes: number;
  modifiedAt: string | null;
}

export interface PutOptions {
  /** Erwartete Groesse in Bytes (S3 braucht sie nicht, andere nutzen sie fuer die Pruefung). */
  size?: number | undefined;
  /** Wird mit der Anzahl bisher uebertragener Bytes aufgerufen. */
  onProgress?: ((transferred: number) => void) | undefined;
  signal?: AbortSignal | undefined;
}

export interface StorageDriver {
  readonly kind: TargetKind;
  /** Verbindung pruefen (anmelden, Ordner lesen, eine kleine Probedatei schreiben und loeschen). */
  test(): Promise<{ ok: boolean; message: string }>;
  /** Datei hochladen; erst unter einem Zwischennamen, dann umbenennen - ein halber Upload sieht nie wie ein fertiges Backup aus. */
  put(remotePath: string, source: Readable, opts?: PutOptions): Promise<void>;
  /** Datei als Strom lesen. Der Treiber bleibt offen, bis `close()` aufgerufen wird. */
  get(remotePath: string): Promise<Readable>;
  list(dir: string): Promise<RemoteEntry[]>;
  /** Datei loeschen; eine nicht vorhandene Datei ist kein Fehler. */
  remove(remotePath: string): Promise<void>;
  exists(remotePath: string): Promise<boolean>;
  close(): Promise<void>;
}

export class StorageDriverError extends Error {
  constructor(
    message: string,
    readonly code = 'storage_error',
  ) {
    super(message);
    this.name = 'StorageDriverError';
  }
}

/** Zerlegt einen Pfad in saubere Teile; `..`, leere Teile und Steuerzeichen sind verboten. */
export function pathSegments(p: string): string[] {
  const parts = p.split(/[\\/]+/).filter((s) => s !== '' && s !== '.');
  for (const s of parts) {
    // eslint-disable-next-line no-control-regex
    if (s === '..' || /[\u0000-\u001f]/.test(s)) throw new StorageDriverError(`Ungültiger Pfad: ${p}`, 'invalid_path');
  }
  return parts;
}

/** Ordner + Datei zu einem Pfad mit `/` (so verstehen ihn SFTP, FTP, SMB und S3). */
export function joinRemote(...parts: string[]): string {
  return parts.flatMap(pathSegments).join('/');
}

/** Durchlauf-Zaehler: meldet, wie viele Bytes bisher durchgingen (ohne den Strom in den Fliess-Modus zu zwingen). */
export function counter(onProgress?: (n: number) => void): Transform {
  let n = 0;
  return new Transform({
    transform(chunk: Buffer, _enc, cb) {
      n += chunk.length;
      onProgress?.(n);
      cb(null, chunk);
    },
  });
}

/** Zwischenname fuer einen Upload. */
export function partName(finalName: string): string {
  return `${finalName}.nxpart`;
}
