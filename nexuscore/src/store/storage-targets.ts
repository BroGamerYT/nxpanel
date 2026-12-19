import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { z } from 'zod';
import type { StorageDriver, TargetKind } from '../storage/driver.js';
import { FtpDriver } from '../storage/ftp.js';
import { LocalDriver } from '../storage/local.js';
import { S3Driver } from '../storage/s3.js';
import { SftpDriver } from '../storage/sftp.js';
import { SmbDriver } from '../storage/smb.js';
import type { ServerRegistry } from './registry.js';
import type { SecretStore } from './secrets.js';

/**
 * Speicherziele fuer Backups (S3, SFTP / Storage Box, lokaler Pfad) - dieselben Routen und Antworten wie im Panel.
 *
 * Zugangsdaten (Passwoerter, Schluessel) liegen verschluesselt im Geheimnis-Speicher, nie in der Liste und nie in einer Antwort
 * (die Antwort nennt nur, WELCHE Felder gesetzt sind). Der Verbindungstest ist echt: lokaler Pfad (schreibbar?) und SFTP
 * (anmelden, Ordner lesen, Host-Schluessel beim ersten Mal merken und danach pruefen). Bei S3 prueft der Test nur die Angaben,
 * es gibt noch keine echte Anfrage. Dass Backups auf ein Ziel hochgeladen werden, ist noch nicht gebaut (im Panel auch nicht).
 *
 * Der Test fragt im Auftrag eines Benutzers einen frei waehlbaren Rechner an: Nicht-Administratoren duerfen dabei keine Adressen
 * im eigenen Netz erreichen (Schutz davor, den Core als Sprungbrett ins Heimnetz zu benutzen).
 */

export type { TargetKind };

export class StorageTargetError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
    readonly code = 'storage_target_error',
  ) {
    super(message);
    this.name = 'StorageTargetError';
  }
}

interface Rec {
  id: string;
  serverId: string | null;
  name: string;
  kind: TargetKind;
  config: Record<string, unknown>;
  isDefault: boolean;
  hostKeyFingerprint?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TargetView {
  id: string;
  server_id: string | null;
  name: string;
  kind: TargetKind;
  /** Nur die nicht geheimen Angaben. */
  config: Record<string, unknown>;
  /** Welche geheimen Felder gesetzt sind (nie ihre Werte). */
  secrets: string[];
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

const SETTING = 'storage.targets';
const SECRET_FIELDS: Record<TargetKind, readonly string[]> = { s3: ['secretAccessKey'], sftp: ['password', 'privateKey', 'passphrase'], ftp: ['password'], smb: ['password'], local_path: [] };

const str = (max: number) => z.string().trim().min(1).max(max);
const hostName = z.string().trim().min(1).max(253).regex(/^[A-Za-z0-9.:_-]+$/, 'Ungültiger Rechnername');

const SCHEMAS = {
  local_path: z.object({ path: str(500) }).strict(),
  s3: z
    .object({
      endpoint: z.string().trim().url().max(300).optional(),
      region: str(40).optional(),
      bucket: z.string().trim().min(3).max(63).regex(/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/, 'Ungültiger Bucket-Name'),
      accessKeyId: str(128),
      secretAccessKey: str(256),
      prefix: z.string().trim().max(200).optional(),
      forcePathStyle: z.boolean().optional(),
    })
    .strict(),
  sftp: z
    .object({
      host: hostName,
      port: z.number().int().min(1).max(65535).optional(),
      username: str(100),
      password: str(512).optional(),
      privateKey: str(8000).optional(),
      passphrase: str(512).optional(),
      path: z.string().trim().max(500).optional(),
    })
    .strict(),
  ftp: z
    .object({
      host: hostName,
      port: z.number().int().min(1).max(65535).optional(),
      username: str(100),
      password: str(512),
      secure: z.enum(['none', 'explicit', 'implicit']).optional(),
      allowSelfSigned: z.boolean().optional(),
      path: z.string().trim().max(500).optional(),
    })
    .strict(),
  smb: z
    .object({
      host: hostName,
      port: z.number().int().min(1).max(65535).optional(),
      share: str(80).regex(/^[^\\/:*?"<>|]+$/, 'Ungültiger Freigabename'),
      domain: z.string().trim().max(100).optional(),
      username: str(100),
      password: str(512),
      path: z.string().trim().max(500).optional(),
    })
    .strict(),
} as const;

/** Prueft die Angaben eines Ziels und trennt Geheimes von Nicht-Geheimem. */
export function parseTargetConfig(kind: TargetKind, raw: Record<string, unknown>): { plain: Record<string, unknown>; secrets: Record<string, string> } {
  const parsed = SCHEMAS[kind].safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new StorageTargetError(`${issue?.path.join('.') || 'Angaben'}: ${issue?.message ?? 'ungültig'}`);
  }
  const data = parsed.data as Record<string, unknown>;
  if (kind === 'local_path' && !path.isAbsolute(String(data.path))) throw new StorageTargetError('path: der Pfad muss vollständig sein (absolut)');
  if (kind === 's3' && data.endpoint && new URL(String(data.endpoint)).protocol !== 'https:') throw new StorageTargetError('endpoint: nur https');
  if (kind === 'sftp' && !data.password && !data.privateKey) throw new StorageTargetError('Passwort oder privater Schlüssel fehlt');
  const plain: Record<string, unknown> = {};
  const secrets: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) {
    if (SECRET_FIELDS[kind].includes(k)) secrets[k] = String(v);
    else plain[k] = v;
  }
  return { plain, secrets };
}

/** Liegt die Adresse im eigenen Netz (Loopback, privat, Link-Local)? */
export function isPrivateAddress(address: string): boolean {
  const v6 = address.toLowerCase();
  if (net.isIPv6(v6)) {
    if (v6 === '::1' || v6 === '::') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6);
  }
  const p = address.split('.').map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isInteger(x))) return true; // unklar = nicht erlaubt
  const [a, b] = p as [number, number, number, number];
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

export async function assertPublicHost(host: string, resolve: typeof dns.lookup = dns.lookup): Promise<void> {
  const addresses = net.isIP(host) ? [{ address: host }] : await (resolve as typeof dns.lookup)(host, { all: true }).catch(() => []);
  if (addresses.length === 0) throw new StorageTargetError('Der Rechner ist nicht erreichbar (Name unbekannt)', 400, 'host_unreachable');
  if (addresses.some((a) => isPrivateAddress(a.address))) {
    throw new StorageTargetError('Adressen im eigenen Netz darf nur ein Administrator testen.', 403, 'forbidden');
  }
}

export class StorageTargets {
  constructor(
    private readonly registry: ServerRegistry,
    private readonly secrets: SecretStore,
  ) {}

  private all(): Rec[] {
    const list = this.registry.getSetting<Rec[]>(SETTING);
    return Array.isArray(list) ? list : [];
  }

  private save(list: Rec[]): void {
    this.registry.setSetting(SETTING, list);
  }

  private view(r: Rec): TargetView {
    return {
      id: r.id,
      server_id: r.serverId,
      name: r.name,
      kind: r.kind,
      config: r.config,
      secrets: SECRET_FIELDS[r.kind].filter((f) => this.secrets.has(`storage.${r.id}.${f.toLowerCase()}`)),
      is_default: r.isDefault,
      created_at: r.createdAt,
      updated_at: r.updatedAt,
    };
  }

  /** Eines Servers (mit den globalen) oder nur die globalen (serverId = null). */
  list(serverId: string | null): TargetView[] {
    return this.all()
      .filter((r) => (serverId ? r.serverId === serverId || r.serverId === null : r.serverId === null))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name))
      .map((r) => this.view(r));
  }

  get(id: string): Rec | undefined {
    return this.all().find((r) => r.id === id);
  }

  /** Anzeigename eines Ziels (null: gibt es nicht) - so sieht der Backup-Manager die Ziele. */
  name(id: string): string | null {
    return this.get(id)?.name ?? null;
  }

  create(input: { serverId: string | null; name: string; kind: TargetKind; config: Record<string, unknown>; isDefault?: boolean | undefined }): TargetView {
    const { plain, secrets } = parseTargetConfig(input.kind, input.config);
    const all = this.all();
    const name = input.name.trim();
    if (all.some((r) => r.serverId === input.serverId && r.name.toLowerCase() === name.toLowerCase())) {
      throw new StorageTargetError(`Ein Speicherziel "${name}" gibt es hier schon`, 409, 'conflict');
    }
    const now = new Date().toISOString();
    const rec: Rec = { id: crypto.randomUUID(), serverId: input.serverId, name, kind: input.kind, config: plain, isDefault: Boolean(input.isDefault), createdAt: now, updatedAt: now };
    for (const [field, value] of Object.entries(secrets)) this.secrets.set(`storage.${rec.id}.${field.toLowerCase()}`, value);
    // Hoechstens ein Standard je Bereich
    const next = all.map((r) => (rec.isDefault && r.serverId === rec.serverId ? { ...r, isDefault: false } : r));
    this.save([...next, rec]);
    return this.view(rec);
  }

  /** @param scope der Server, dessen Ziel geloescht wird; null = ein globales */
  delete(id: string, scope: string | null): boolean {
    const all = this.all();
    const rec = all.find((r) => r.id === id && r.serverId === scope);
    if (!rec) return false;
    for (const f of SECRET_FIELDS[rec.kind]) this.secrets.delete(`storage.${rec.id}.${f.toLowerCase()}`);
    this.save(all.filter((r) => r.id !== id));
    return true;
  }

  /** Alle Ziele eines geloeschten Servers entfernen. */
  deleteForServer(serverId: string): number {
    const ids = this.all().filter((r) => r.serverId === serverId).map((r) => r.id);
    for (const id of ids) this.delete(id, serverId);
    return ids.length;
  }

  /** Oeffnet den Treiber eines Ziels (Zugangsdaten aus dem Geheimnis-Speicher). Der Aufrufer ruft danach `close()`. */
  open(id: string): StorageDriver {
    const rec = this.get(id);
    if (!rec) throw new StorageTargetError('Speicherziel nicht gefunden', 404, 'not_found');
    const secret = (field: string): string | undefined => this.secrets.get(`storage.${rec.id}.${field.toLowerCase()}`) ?? undefined;
    const c = rec.config;
    const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
    const text = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
    switch (rec.kind) {
      case 'local_path':
        return new LocalDriver(String(c.path));
      case 'sftp': {
        const password = secret('password');
        const privateKey = secret('privateKey');
        if (!password && !privateKey) throw new StorageTargetError('Die Zugangsdaten sind nicht lesbar - bitte das Ziel neu anlegen', 400, 'secret_missing');
        return new SftpDriver({
          host: String(c.host),
          port: num(c.port),
          username: String(c.username),
          password,
          privateKey,
          passphrase: secret('passphrase'),
          path: text(c.path),
          pinnedFingerprint: rec.hostKeyFingerprint,
          onFingerprint: (fp) => this.save(this.all().map((r): Rec => (r.id === rec.id && !r.hostKeyFingerprint ? { ...r, hostKeyFingerprint: fp } : r))),
        });
      }
      case 'ftp': {
        const password = secret('password');
        if (!password) throw new StorageTargetError('Das Passwort ist nicht lesbar - bitte das Ziel neu anlegen', 400, 'secret_missing');
        return new FtpDriver({
          host: String(c.host),
          port: num(c.port),
          username: String(c.username),
          password,
          secure: (text(c.secure) as 'none' | 'explicit' | 'implicit' | undefined) ?? 'explicit',
          allowSelfSigned: c.allowSelfSigned === true,
          path: text(c.path),
        });
      }
      case 'smb': {
        const password = secret('password');
        if (!password) throw new StorageTargetError('Das Passwort ist nicht lesbar - bitte das Ziel neu anlegen', 400, 'secret_missing');
        return new SmbDriver({ host: String(c.host), port: num(c.port), share: String(c.share), domain: text(c.domain), username: String(c.username), password, path: text(c.path) });
      }
      case 's3': {
        const secretAccessKey = secret('secretAccessKey');
        if (!secretAccessKey) throw new StorageTargetError('Der geheime Schlüssel ist nicht lesbar - bitte das Ziel neu anlegen', 400, 'secret_missing');
        return new S3Driver({
          endpoint: text(c.endpoint),
          region: text(c.region),
          bucket: String(c.bucket),
          accessKeyId: String(c.accessKeyId),
          secretAccessKey,
          prefix: text(c.prefix),
          forcePathStyle: typeof c.forcePathStyle === 'boolean' ? c.forcePathStyle : undefined,
        });
      }
    }
  }

  async test(id: string, opts: { allowPrivate: boolean; resolve?: typeof dns.lookup }): Promise<{ ok: boolean; message: string }> {
    const rec = this.get(id);
    if (!rec) throw new StorageTargetError('Speicherziel nicht gefunden', 404, 'not_found');
    const host = typeof rec.config.host === 'string' ? rec.config.host : rec.config.endpoint ? new URL(String(rec.config.endpoint)).hostname : null;
    if (host && !opts.allowPrivate) await assertPublicHost(host, opts.resolve);
    let driver: StorageDriver;
    try {
      driver = this.open(id);
    } catch (err) {
      if (err instanceof StorageTargetError) return { ok: false, message: err.message };
      throw err;
    }
    try {
      return await driver.test();
    } finally {
      await driver.close().catch(() => undefined);
    }
  }
}
