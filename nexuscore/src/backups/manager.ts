import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { tarBinary as platformTarBinary } from '../platform/index.js';
import { resolveInstanceDir } from '../files/instance-dir.js';
import { logger } from '../logger.js';
import { pipeline } from 'node:stream/promises';
import { counter, type StorageDriver } from '../storage/driver.js';
import type { BackupCopyRow, BackupRow, BackupVerification, ServerRegistry } from '../store/registry.js';
import type { ServerInstanceConfig } from '../types.js';

/**
 * Backups (Block B4): der Ordner eines Servers wird als `.tar.gz` gepackt,
 * mit SHA-256 versehen und auf Wunsch geprueft. Gepackt wird mit dem `tar`
 * des Systems (Windows 10+ bringt eines mit) - keine neue Abhaengigkeit.
 *
 * Das Panel nimmt `.tar.zst`; gzip koennen alle `tar`-Programme, zstd nicht
 * jedes. Fuer spaetere Deltas (Konzept 5.1) bleibt das Format austauschbar:
 * die Endung steht pro Backup in `filename`.
 */

export class BackupError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
    readonly code = 'backup_error',
  ) {
    super(message);
    this.name = 'BackupError';
  }
}

export interface BackupSchedule {
  enabled: boolean;
  intervalHours: number;
  retention: number;
  verify: boolean;
  lastAutoBackupAt: string | null;
}

interface StoredSchedule extends BackupSchedule {
  /** Ab wann gerechnet wird, solange es noch kein automatisches Backup gab. */
  anchorAt?: string;
}

export const DEFAULT_SCHEDULE: BackupSchedule = { enabled: false, intervalHours: 24, retention: 5, verify: true, lastAutoBackupAt: null };

/** Externe Speicher, wie der Backup-Manager sie sieht (die Verwaltung der Ziele liegt in `StorageTargets`). */
export interface ExternalStorage {
  /** Oeffnet den Treiber eines Ziels; wirft, wenn es das Ziel nicht (mehr) gibt. Der Aufrufer schliesst ihn. */
  open(targetId: string): StorageDriver;
  /** Anzeigename des Ziels oder null, wenn es nicht existiert. */
  name(targetId: string): string | null;
}

/** Wohin ein Backup ausser auf die lokale Platte noch soll. */
export interface BackupDestination {
  /** Externe Speicherziele (Kennungen), auf die jedes neue Backup kopiert wird. */
  targetIds: string[];
  /** Lokale Kopie behalten. Aus = nur extern (die lokale Datei wird geloescht, sobald alle Ziele sie haben). */
  keepLocal: boolean;
}

export const DEFAULT_DESTINATION: BackupDestination = { targetIds: [], keepLocal: true };

export interface CopyView {
  target_id: string;
  target_name: string | null;
  status: BackupCopyRow['status'];
  bytes: number;
  error: string | null;
  completed_at: string | null;
}

export interface BackupDeps {
  registry: ServerRegistry;
  /** Externe Speicher (SFTP, FTP, SMB, S3, lokaler Pfad). Ohne: nur lokale Backups. */
  storage?: ExternalStorage;
  /** Steht der Server? Nur dann darf wiederhergestellt werden. */
  isStopped: (serverId: string) => Promise<boolean>;
  /** Anzeigename des Spiels fuer Dateinamen und die Pruefung der Spieldateien. */
  gameName: (instance: ServerInstanceConfig) => Promise<string>;
  /** Ablageort; Standard `<Datenverzeichnis>/backups`. */
  root?: string;
  now?: () => Date;
}

export interface ActiveBackupTask {
  id: string;
  type: 'backup';
  serverId: string;
  serverName: string;
  shortId: string;
  title: string;
  subtitle: string;
  step: string;
  progressPercent: number;
  bytesWritten: number;
  totalBytes: number;
  startedAt: string;
}

interface Progress {
  phase: string;
  percent: number;
  bytes: number;
  total: number;
  startedAt: string;
  name: string;
  serverId: string;
}

export function sanitizeFileName(name: string): string {
  return name
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function generateBackupName(serverName: string, game: string, date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`;
  return `${sanitizeFileName(serverName) || 'Server'}_${sanitizeFileName(game) || 'Game'}_${stamp}`;
}

/** Wo die Spieldaten eines Spiels liegen muessen, damit ein Backup als brauchbar gilt. */
export function criticalFilesFor(game: string): string[] {
  const g = game.toLowerCase();
  if (g.includes('minecraft') || g.includes('paper')) return ['level.dat', 'server.properties'];
  if (g.includes('ark')) return ['GameUserSettings.ini', 'SavedArks'];
  if (g.includes('palworld')) return ['PalWorldSettings.ini', 'Level.sav'];
  if (g.includes('enshrouded')) return ['enshrouded_server.json', 'savegame'];
  if (g.includes('rust')) return ['server.cfg', '.sav'];
  if (g.includes('valheim')) return ['.db', '.fwl'];
  if (g.includes('counter-strike') || g.includes('cs2')) return ['server.cfg'];
  if (g.includes('teamspeak')) return ['sqlitedb'];
  return [];
}

/** Wie das tar des Systems das Archiv entpacken soll: gzip oder zstd (Panel-Backups). */
export function compression(archive: string): string[] {
  return /\.zst$/i.test(archive) ? ['--zstd'] : ['-z'];
}

/** Das tar des Systems; unter Windows das mitgelieferte, damit nicht ein fremdes aus dem PATH greift. */
function tarBinary(): string {
  return platformTarBinary();
}

interface TarResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runTar(args: string[], cwd: string): Promise<TarResult> {
  return new Promise((resolve, reject) => {
    const proc = spawn(tarBinary(), args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d: Buffer) => {
      stdout += d.toString();
      // Ein Spielserver kann Millionen Dateien haben - die Liste nicht unbegrenzt im Speicher halten
      if (stdout.length > 64 * 1024 * 1024) proc.kill();
    });
    proc.stderr.on('data', (d: Buffer) => {
      if (stderr.length < 16_000) stderr += d.toString();
    });
    proc.on('error', (err) => reject(new BackupError(`tar ist nicht verfügbar: ${err.message}`)));
    proc.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function sha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = createReadStream(file);
    stream.on('data', (d) => hash.update(d));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function dirBytes(dir: string, limit = 200_000): Promise<number> {
  let total = 0;
  let seen = 0;
  const stack = [dir];
  while (stack.length && seen < limit) {
    const current = stack.pop()!;
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (++seen > limit) break;
      const full = path.join(current, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile()) total += (await fs.stat(full).catch(() => null))?.size ?? 0;
    }
  }
  return total;
}

const ALWAYS_EXCLUDED = ['.panel', '*.log.gz', 'session.lock'];
const FILE_CHANGED = /file changed as we read it|changed as we read/i;

export class BackupManager {
  readonly root: string;
  private readonly now: () => Date;
  private readonly progress = new Map<string, Progress>();
  private readonly busy = new Set<string>(); // server ids
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(private readonly deps: BackupDeps) {
    this.root = deps.root ?? path.join(deps.registry.dir, 'backups');
    this.now = deps.now ?? (() => new Date());
  }

  // ------------------------------------------------------------ Pfade

  /** Neue Backups sind .tar.gz; aus dem Panel uebernommene bleiben .tar.zst (die Endung steht in `filename`). */
  private archiveName(id: string): string {
    return /\.tar\.zst$/i.test(this.deps.registry.getBackup(id)?.filename ?? '') ? `${id}.tar.zst` : `${id}.tar.gz`;
  }

  private serverDir(serverId: string): string {
    return path.join(this.root, serverId);
  }

  filePath(serverId: string, backupId: string): string {
    return path.join(this.serverDir(serverId), this.archiveName(backupId));
  }

  private async sourceDir(instance: ServerInstanceConfig): Promise<string> {
    const dir = await resolveInstanceDir(this.deps.registry, instance);
    if (!dir) throw new BackupError('Dieser Server liegt nicht im Server-Verzeichnis des Cores - Backups sind dafür gesperrt.', 403, 'forbidden');
    return dir;
  }

  private need(serverId: string): ServerInstanceConfig {
    const c = this.deps.registry.get(serverId);
    if (!c) throw new BackupError('Server nicht gefunden', 404, 'not_found');
    return c;
  }

  private owned(serverId: string, backupId: string): BackupRow {
    const row = this.deps.registry.getBackup(backupId);
    if (!row || row.server_id !== serverId) throw new BackupError('Backup nicht gefunden', 404, 'not_found');
    return row;
  }

  // ------------------------------------------------------------ Lesen

  list(serverId: string): Array<BackupRow & { nas_stored: boolean; local: boolean; copies: CopyView[] }> {
    const copies = this.deps.registry.copiesOfServer(serverId);
    return this.deps.registry.listBackups(serverId).map((b) => {
      const mine = copies.filter((c) => c.backup_id === b.id).map((c) => this.copyView(c));
      // `nas_stored` bleibt fuer die bestehende Oberflaeche: mindestens eine fertige Kopie ausserhalb
      return { ...b, nas_stored: mine.some((c) => c.status === 'stored'), local: existsSync(this.filePath(serverId, b.id)), copies: mine };
    });
  }

  private copyView(c: BackupCopyRow): CopyView {
    return { target_id: c.target_id, target_name: this.deps.storage?.name(c.target_id) ?? null, status: c.status, bytes: c.bytes, error: c.error, completed_at: c.completed_at };
  }

  // ------------------------------------------------------------ Ziele (extern)

  getDestination(serverId: string): BackupDestination {
    const stored = this.deps.registry.getSetting<Partial<BackupDestination>>(`server.${serverId}.backup_destination`);
    const known = (stored?.targetIds ?? []).filter((id) => this.deps.storage?.name(id) != null);
    return { targetIds: known, keepLocal: stored?.keepLocal ?? true };
  }

  putDestination(serverId: string, input: BackupDestination): BackupDestination {
    this.need(serverId);
    const ids = [...new Set(input.targetIds)];
    for (const id of ids) if (this.deps.storage?.name(id) == null) throw new BackupError('Speicherziel nicht gefunden', 404, 'not_found');
    if (!input.keepLocal && ids.length === 0) throw new BackupError('Ohne lokale Kopie braucht es mindestens ein externes Speicherziel', 400, 'invalid_request');
    this.deps.registry.setSetting(`server.${serverId}.backup_destination`, { targetIds: ids, keepLocal: input.keepLocal });
    this.deps.registry.audit('backup.destination_update', serverId, 'standalone', { targets: ids.length, keepLocal: input.keepLocal });
    return this.getDestination(serverId);
  }

  /** Pfad der Datei auf einem Ziel, relativ zu dessen Basisordner. */
  private remotePathFor(row: BackupRow): string {
    const c = this.deps.registry.get(row.server_id);
    return `${sanitizeFileName(c?.name ?? '') || 'Server'}_${row.server_id.slice(0, 8)}/${row.filename}`;
  }

  /** Laedt das lokale Archiv eines Backups auf ein Ziel hoch und kontrolliert die Groesse dort. Wirft nie. */
  private async uploadCopy(row: BackupRow, targetId: string, state: Progress | null): Promise<BackupCopyRow> {
    const { registry, storage } = this.deps;
    const label = storage?.name(targetId) ?? targetId;
    const remote = this.remotePathFor(row);
    const base: BackupCopyRow = { backup_id: row.id, target_id: targetId, server_id: row.server_id, remote_path: remote, bytes: 0, status: 'uploading', error: null, started_at: this.now().toISOString(), completed_at: null };
    registry.saveCopy(base);
    let driver: StorageDriver | null = null;
    let source: ReturnType<typeof createReadStream> | null = null;
    try {
      if (!storage || storage.name(targetId) == null) throw new BackupError('Das Speicherziel gibt es nicht mehr', 404, 'not_found');
      const file = this.filePath(row.server_id, row.id);
      if (!existsSync(file)) throw new BackupError('Die lokale Backup-Datei fehlt');
      const size = (await fs.stat(file)).size;
      if (state) {
        state.phase = `Lade auf „${label}“ hoch`;
        state.percent = 92;
        state.bytes = 0;
        state.total = size;
      }
      driver = storage.open(targetId);
      source = createReadStream(file);
      await driver.put(remote, source, {
        size,
        onProgress: (n) => {
          if (!state) return;
          state.bytes = n;
          state.percent = 92 + (n / Math.max(size, 1)) * 7;
        },
      });
      const dir = remote.slice(0, remote.lastIndexOf('/'));
      const hit = (await driver.list(dir)).find((e) => e.name === path.posix.basename(remote));
      if (!hit || hit.bytes !== size) throw new BackupError(`Kontrolle auf dem Ziel fehlgeschlagen (erwartet ${size} Bytes, dort ${hit ? hit.bytes : 'keine Datei'})`);
      const done: BackupCopyRow = { ...base, bytes: size, status: 'stored', completed_at: this.now().toISOString() };
      registry.saveCopy(done);
      registry.audit('backup.copy', row.server_id, 'core', { backupId: row.id, target: label, bytes: size });
      return done;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn({ err, backupId: row.id, targetId }, 'Kopie auf externen Speicher fehlgeschlagen');
      const failed: BackupCopyRow = { ...base, status: 'failed', error: message, completed_at: this.now().toISOString() };
      registry.saveCopy(failed);
      registry.audit('backup.copy_failed', row.server_id, 'core', { backupId: row.id, target: label, error: message });
      return failed;
    } finally {
      source?.destroy();
      await driver?.close().catch(() => undefined);
    }
  }

  /** Nachtraeglich ein vorhandenes Backup auf ein Ziel kopieren (laeuft im Hintergrund). */
  async copyTo(serverId: string, backupId: string, targetId: string): Promise<{ done: Promise<BackupCopyRow> }> {
    const row = this.owned(serverId, backupId);
    if (row.status !== 'completed') throw new BackupError('Nur abgeschlossene Backups können kopiert werden');
    if (this.deps.storage?.name(targetId) == null) throw new BackupError('Speicherziel nicht gefunden', 404, 'not_found');
    if (!existsSync(this.filePath(serverId, backupId))) throw new BackupError('Die lokale Backup-Datei fehlt - es gibt nichts zu kopieren', 409, 'file_not_found');
    if (this.deps.registry.copiesOf(backupId).some((c) => c.target_id === targetId && c.status === 'uploading')) {
      throw new BackupError('Dieses Backup wird gerade auf dieses Ziel kopiert', 409, 'busy');
    }
    const key = `${backupId}:${targetId}`;
    const state: Progress = { phase: 'Starte Kopie', percent: 0, bytes: 0, total: row.bytes, startedAt: this.now().toISOString(), name: row.name, serverId };
    this.progress.set(key, state);
    const done = this.uploadCopy(row, targetId, state).finally(() => setTimeout(() => this.progress.delete(key), 3000).unref());
    return { done };
  }

  /** Wie viele fertige Kopien auf einem Ziel liegen und wie viele davon die einzigen ihres Backups sind. */
  targetUsage(targetId: string): { copies: number; only: number } {
    const stored = this.deps.registry.copiesOnTarget(targetId).filter((c) => c.status === 'stored');
    const only = stored.filter((c) => !existsSync(this.filePath(c.server_id, c.backup_id)) && !this.deps.registry.copiesOf(c.backup_id).some((o) => o.target_id !== targetId && o.status === 'stored'));
    return { copies: stored.length, only: only.length };
  }

  /** Das Ziel wird getrennt: seine Kopien werden vergessen (die Dateien dort bleiben liegen). */
  forgetTarget(targetId: string): number {
    const rows = this.deps.registry.copiesOnTarget(targetId);
    for (const c of rows) this.deps.registry.deleteCopy(c.backup_id, c.target_id);
    return rows.length;
  }

  /** Nur die Kopie auf einem Ziel loeschen (das Backup selbst bleibt). Die letzte Kopie ueberhaupt bleibt geschuetzt. */
  async removeCopy(serverId: string, backupId: string, targetId: string): Promise<void> {
    const row = this.owned(serverId, backupId);
    const copies = this.deps.registry.copiesOf(backupId);
    const copy = copies.find((c) => c.target_id === targetId);
    if (!copy) throw new BackupError('Diese Kopie gibt es nicht', 404, 'not_found');
    if (copy.status === 'uploading') throw new BackupError('Die Kopie wird gerade hochgeladen', 409, 'busy');
    const local = existsSync(this.filePath(serverId, backupId));
    const otherStored = copies.some((c) => c.target_id !== targetId && c.status === 'stored');
    if (copy.status === 'stored' && !local && !otherStored) {
      throw new BackupError('Das ist die einzige Kopie dieses Backups - sie wird nicht einzeln gelöscht. Das ganze Backup löschen, wenn es weg soll.', 409, 'last_copy');
    }
    if (copy.status === 'stored') await this.deleteRemote(copy);
    this.deps.registry.deleteCopy(backupId, targetId);
    this.deps.registry.audit('backup.copy_delete', serverId, 'standalone', { backupId, name: row.name, target: this.deps.storage?.name(targetId) ?? targetId });
  }

  /** Loescht die Datei einer Kopie auf dem Ziel; ein Ziel, das nicht antwortet, wird gemeldet, aber blockiert nichts. */
  private async deleteRemote(copy: BackupCopyRow): Promise<boolean> {
    const { storage } = this.deps;
    if (!storage || storage.name(copy.target_id) == null) return false;
    let driver: StorageDriver | null = null;
    try {
      driver = storage.open(copy.target_id);
      await driver.remove(copy.remote_path);
      return true;
    } catch (err) {
      logger.warn({ err, backupId: copy.backup_id, targetId: copy.target_id }, 'Kopie auf dem Ziel konnte nicht geloescht werden');
      return false;
    } finally {
      await driver?.close().catch(() => undefined);
    }
  }

  /** Holt ein Archiv von einem Ziel zurueck auf die lokale Platte und prueft die Pruefsumme. */
  private async fetchLocal(row: BackupRow, state: Progress | null): Promise<void> {
    const { storage, registry } = this.deps;
    const archive = this.filePath(row.server_id, row.id);
    const candidates = registry.copiesOf(row.id).filter((c) => c.status === 'stored' && storage?.name(c.target_id) != null);
    if (!storage || candidates.length === 0) throw new BackupError('Die Backup-Datei fehlt auf der Festplatte und es gibt keine Kopie auf einem externen Speicher');
    await fs.mkdir(path.dirname(archive), { recursive: true });
    const part = `${archive}.part`;
    let lastError = '';
    for (const copy of candidates) {
      let driver: StorageDriver | null = null;
      try {
        const label = storage.name(copy.target_id) ?? copy.target_id;
        if (state) {
          state.phase = `Lade von „${label}“ herunter`;
          state.percent = 5;
          state.total = copy.bytes;
          state.bytes = 0;
        }
        driver = storage.open(copy.target_id);
        const source = await driver.get(copy.remote_path);
        await pipeline(
          source,
          counter((n) => {
            if (!state) return;
            state.bytes = n;
            state.percent = 5 + (n / Math.max(copy.bytes, 1)) * 40;
          }),
          createWriteStream(part),
        );
        if (row.checksum && (await sha256(part)) !== row.checksum) throw new BackupError('Die Datei vom Ziel hat eine andere Prüfsumme als das Backup - sie ist beschädigt');
        await fs.rename(part, archive);
        return;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        await fs.rm(part, { force: true }).catch(() => undefined);
      } finally {
        await driver?.close().catch(() => undefined);
      }
    }
    throw new BackupError(`Herunterladen vom externen Speicher fehlgeschlagen: ${lastError}`);
  }

  /** Laufende Backups als Aufgaben fuer die Oberflaeche (Fortschrittsanzeige). */
  activeTasks(serverId?: string): ActiveBackupTask[] {
    const out: ActiveBackupTask[] = [];
    for (const [id, p] of this.progress) {
      if (serverId && p.serverId !== serverId) continue;
      const c = this.deps.registry.get(p.serverId);
      out.push({
        id: `backup-${id}`,
        type: 'backup',
        serverId: p.serverId,
        serverName: c?.name ?? p.serverId,
        shortId: p.serverId.slice(0, 8),
        title: 'Backup',
        subtitle: p.name,
        step: p.phase,
        progressPercent: Math.round(p.percent),
        bytesWritten: p.bytes,
        totalBytes: p.total,
        startedAt: p.startedAt,
      });
    }
    return out;
  }

  isBusy(serverId: string): boolean {
    return this.busy.has(serverId);
  }

  // ------------------------------------------------------------ Anlegen

  /**
   * Startet ein Backup im Hintergrund. `done` endet, wenn es fertig oder fehlgeschlagen ist
   * (wirft nie) - der Zeitplan wartet darauf, die Oberflaeche fragt nur den Zustand ab.
   */
  async create(
    serverId: string,
    options: { name?: string | undefined; ignoredFiles?: string[] | undefined; actor?: 'standalone' | 'core'; auto?: boolean; targetIds?: string[] | undefined; keepLocal?: boolean | undefined } = {},
  ): Promise<{ backup: BackupRow; done: Promise<BackupRow> }> {
    const c = this.need(serverId);
    const src = await this.sourceDir(c);
    if (this.busy.has(serverId)) throw new BackupError('Für diesen Server läuft bereits ein Backup oder eine Wiederherstellung', 409, 'busy');

    const game = await this.deps.gameName(c);
    const generated = generateBackupName(c.name, game, this.now());
    const name = options.name?.trim() || generated;
    const clean = sanitizeFileName(name);
    const id = crypto.randomUUID();
    const ignored = (options.ignoredFiles ?? []).map((s) => s.trim()).filter(Boolean);
    const row: BackupRow = {
      id,
      server_id: serverId,
      name,
      filename: `${clean || generated}.tar.gz`,
      bytes: 0,
      checksum: null,
      locked: false,
      status: 'running',
      error: null,
      ignored_files: ignored.length ? ignored : null,
      verification_status: 'unverified',
      verified_at: null,
      verification_details: null,
      created_at: this.now().toISOString(),
      completed_at: null,
    };
    this.deps.registry.saveBackup(row);
    this.busy.add(serverId);
    const policy = this.getDestination(serverId);
    const plan: BackupDestination = {
      targetIds: options.targetIds ? options.targetIds.filter((t) => this.deps.storage?.name(t) != null) : policy.targetIds,
      keepLocal: options.keepLocal ?? policy.keepLocal,
    };
    if (options.targetIds && plan.targetIds.length !== new Set(options.targetIds).size) throw new BackupError('Speicherziel nicht gefunden', 404, 'not_found');
    if (!plan.keepLocal && plan.targetIds.length === 0) plan.keepLocal = true;
    const done = this.runCreate(row, c, src, ignored, options.actor ?? 'standalone', plan);
    return { backup: row, done };
  }

  private async runCreate(row: BackupRow, c: ServerInstanceConfig, src: string, ignored: string[], actor: 'standalone' | 'core', plan: BackupDestination): Promise<BackupRow> {
    const { registry } = this.deps;
    const target = this.filePath(row.server_id, row.id);
    const part = `${target}.part`;
    const state: Progress = { phase: 'Packe Dateien', percent: 3, bytes: 0, total: 0, startedAt: row.created_at, name: row.name, serverId: row.server_id };
    this.progress.set(row.id, state);
    let sampler: NodeJS.Timeout | null = null;

    try {
      await fs.mkdir(this.serverDir(row.server_id), { recursive: true });
      state.total = await dirBytes(src);
      const expected = Math.max(state.total * 0.5, 5 * 1024 * 1024);
      sampler = setInterval(() => {
        fs.stat(part)
          .then((st) => {
            state.bytes = st.size;
            state.percent = Math.min(65, 3 + (st.size / expected) * 62);
          })
          .catch(() => {});
      }, 700);

      const args = ['-czf', path.basename(part)];
      for (const pattern of [...ALWAYS_EXCLUDED, ...ignored]) args.push(`--exclude=${pattern}`);
      args.push('-C', src, '.');
      const result = await runTar(args, this.serverDir(row.server_id));
      // Aendert sich eine Datei waehrend des Lesens (laufender Server), meldet GNU tar Code 1 - das Archiv ist brauchbar.
      const tolerated = result.code === 1 && FILE_CHANGED.test(result.stderr) && existsSync(part);
      if (result.code !== 0 && !tolerated) {
        throw new BackupError(`Packen fehlgeschlagen (tar Code ${result.code}): ${result.stderr.trim() || 'keine Meldung'}`);
      }
      await fs.rename(part, target);

      state.phase = 'Prüfsumme';
      state.percent = 70;
      const size = (await fs.stat(target)).size;
      state.bytes = size;
      const checksum = await sha256(target);

      // Erst nach der Pruefung gilt es als fertig - sonst sieht die Oberflaeche ein ungeprueftes Backup als abgeschlossen.
      let current: BackupRow = { ...row, bytes: size, checksum };
      registry.saveBackup(current);

      const schedule = this.getSchedule(row.server_id);
      if (schedule.verify) {
        state.phase = 'Prüfe Archiv';
        state.percent = 90;
        const before = current;
        current = await this.verifyRow(before, c).catch((err) => {
          logger.warn({ err, backupId: row.id }, 'Prüfung nach dem Backup fehlgeschlagen');
          return before;
        });
      }
      const completed: BackupRow = { ...current, status: 'completed', completed_at: this.now().toISOString() };
      registry.saveBackup(completed);
      registry.audit('backup.create', row.server_id, actor, { backupId: row.id, name: row.name, bytes: size });
      if (plan.targetIds.length > 0) {
        const results: BackupCopyRow[] = [];
        for (const targetId of plan.targetIds) results.push(await this.uploadCopy(completed, targetId, state));
        // Die lokale Datei geht nur weg, wenn JEDES Ziel sie sicher hat - sonst bliebe vom Backup unter Umstaenden nichts
        if (!plan.keepLocal && results.every((r) => r.status === 'stored')) await fs.rm(target, { force: true });
      }
      if (schedule.enabled) await this.rotate(row.server_id, schedule.retention).catch((err) => logger.warn({ err }, 'Aufbewahrungsregel fehlgeschlagen'));
      return completed;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error({ err, backupId: row.id }, 'Backup fehlgeschlagen');
      await fs.rm(part, { force: true }).catch(() => {});
      await fs.rm(target, { force: true }).catch(() => {});
      const failed: BackupRow = { ...row, status: 'failed', error: message, completed_at: this.now().toISOString() };
      registry.saveBackup(failed);
      registry.audit('backup.failed', row.server_id, actor, { backupId: row.id, error: message });
      return failed;
    } finally {
      if (sampler) clearInterval(sampler);
      this.busy.delete(row.server_id);
      // Kurz stehen lassen, damit die Oberflaeche das Ende noch sieht
      setTimeout(() => this.progress.delete(row.id), 3000).unref();
    }
  }

  // ------------------------------------------------------------ Pruefen

  async verify(serverId: string, backupId: string): Promise<BackupVerification> {
    const c = this.need(serverId);
    const row = this.owned(serverId, backupId);
    if (row.status !== 'completed') throw new BackupError('Nur abgeschlossene Backups können geprüft werden');
    if (!existsSync(this.filePath(serverId, backupId))) throw new BackupError('Die Datei liegt nur auf einem externen Speicher - geprüft wird die lokale Kopie. Zum Prüfen vorher wiederherstellen oder die Datei zurückholen.', 409, 'file_not_found');
    const updated = await this.verifyRow(row, c);
    return updated.verification_details!;
  }

  private async verifyRow(row: BackupRow, c: ServerInstanceConfig): Promise<BackupRow> {
    const archive = this.filePath(row.server_id, row.id);
    const verifiedAt = this.now().toISOString();
    const finish = (details: Omit<BackupVerification, 'verifiedAt'>): BackupRow => {
      const full: BackupVerification = { ...details, verifiedAt };
      const updated: BackupRow = { ...row, verification_status: full.status, verified_at: verifiedAt, verification_details: full };
      this.deps.registry.saveBackup(updated);
      return updated;
    };
    const bad = (error: string, sha256Match: boolean, archiveIntact = false) =>
      finish({ status: 'corrupted', sha256Match, archiveIntact, filesCount: 0, criticalFilesFound: [], error });

    if (!existsSync(archive)) return bad('Archivdatei existiert nicht auf der Festplatte', false);
    let hash: string;
    try {
      hash = await sha256(archive);
    } catch (err) {
      return bad(`Hash-Berechnung fehlgeschlagen: ${(err as Error).message}`, false);
    }
    if (row.checksum && hash !== row.checksum) {
      return bad('SHA-256 Prüfsummen-Abweichung! Das Archiv wurde nachträglich verändert oder ist fehlerhaft.', false);
    }

    const listing = await runTar([...compression(archive), '-tf', path.basename(archive)], path.dirname(archive)).catch((err: Error) => ({ code: -1, stdout: '', stderr: err.message }));
    if (listing.code !== 0) return bad(`Archiv lässt sich nicht lesen: ${listing.stderr.trim() || `tar Code ${listing.code}`}`, true);
    const files = listing.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (files.length === 0) return bad('Das Archiv enthält keine Dateien', true);

    const expected = criticalFilesFor(await this.deps.gameName(c));
    const found = expected.filter((e) => files.some((f) => f.toLowerCase().includes(e.toLowerCase())));
    const missing = expected.filter((e) => !found.includes(e));
    this.deps.registry.audit('backup.verify', row.server_id, 'core', { backupId: row.id, files: files.length, ok: true });
    return finish({
      status: 'valid',
      sha256Match: true,
      archiveIntact: true,
      filesCount: files.length,
      criticalFilesFound: found,
      ...(missing.length ? { missingCriticalFiles: missing } : {}),
    });
  }

  // ------------------------------------------------------------ Wiederherstellen

  async restore(serverId: string, backupId: string): Promise<void> {
    const c = this.need(serverId);
    const row = this.owned(serverId, backupId);
    const dest = await this.sourceDir(c);
    if (row.status !== 'completed') throw new BackupError('Nur erfolgreich abgeschlossene Backups können wiederhergestellt werden');
    if (!(await this.deps.isStopped(serverId))) throw new BackupError('Der Server läuft - vor dem Wiederherstellen bitte stoppen', 409, 'invalid_state');
    if (this.busy.has(serverId)) throw new BackupError('Für diesen Server läuft bereits ein Backup oder eine Wiederherstellung', 409, 'busy');
    const archive = this.filePath(serverId, backupId);
    const wasLocal = existsSync(archive);
    if (!wasLocal && !this.deps.registry.copiesOf(backupId).some((c) => c.status === 'stored')) throw new BackupError('Die Backup-Datei fehlt auf der Festplatte');

    this.busy.add(serverId);
    this.deps.registry.saveBackup({ ...row, status: 'restoring' });
    const state: Progress = { phase: 'Starte', percent: 0, bytes: 0, total: row.bytes, startedAt: this.now().toISOString(), name: row.name, serverId };
    this.progress.set(backupId, state);
    try {
      if (!wasLocal) await this.fetchLocal(row, state);
      state.phase = 'Entpacke';
      state.percent = 50;
      // Ein fremdes Archiv darf nichts ausserhalb des Serverordners schreiben: Namen und Verknuepfungen pruefen.
      const names = await runTar([...compression(archive), '-tf', path.basename(archive)], path.dirname(archive));
      if (names.code !== 0) throw new BackupError(`Archiv lässt sich nicht lesen: ${names.stderr.trim()}`);
      for (const name of names.stdout.split(/\r?\n/).filter(Boolean)) {
        if (/^([\\/]|[A-Za-z]:)/.test(name) || name.split(/[\\/]/).includes('..')) {
          throw new BackupError(`Das Archiv enthält einen unsicheren Pfad ("${name}") und wird nicht entpackt.`);
        }
      }
      const verbose = await runTar([...compression(archive), '-tvf', path.basename(archive)], path.dirname(archive));
      if (verbose.stdout.split(/\r?\n/).some((l) => /^[lh]/.test(l))) {
        throw new BackupError('Das Archiv enthält Verknüpfungen und wird aus Sicherheitsgründen nicht entpackt.');
      }

      await fs.mkdir(dest, { recursive: true });
      const result = await runTar([...compression(archive), '-xf', path.basename(archive), '-C', dest, '--no-same-owner'], path.dirname(archive));
      if (result.code !== 0) throw new BackupError(`Entpacken fehlgeschlagen (tar Code ${result.code}): ${result.stderr.trim()}`);
      this.deps.registry.saveBackup({ ...row, status: 'completed' });
      this.deps.registry.audit('backup.restore', serverId, 'standalone', { backupId, name: row.name });
      // Nur extern gespeichert? Dann die zurueckgeholte Datei wieder entfernen (spart Platz, es bleibt bei der Einstellung "nur extern")
      if (!wasLocal && !this.getDestination(serverId).keepLocal) await fs.rm(archive, { force: true });
    } catch (err) {
      this.deps.registry.saveBackup({ ...row, status: 'completed' });
      if (!wasLocal) await fs.rm(archive, { force: true }).catch(() => undefined);
      throw err;
    } finally {
      this.busy.delete(serverId);
      setTimeout(() => this.progress.delete(backupId), 3000).unref();
    }
  }

  // ------------------------------------------------------------ Sperren, Loeschen, Aufbewahren

  setLock(serverId: string, backupId: string, locked: boolean): BackupRow {
    const row = { ...this.owned(serverId, backupId), locked };
    this.deps.registry.saveBackup(row);
    this.deps.registry.audit(locked ? 'backup.lock' : 'backup.unlock', serverId, 'standalone', { backupId });
    return row;
  }

  async remove(serverId: string, backupId: string): Promise<void> {
    const row = this.owned(serverId, backupId);
    if (row.locked) throw new BackupError('Gesperrte Backups können nicht gelöscht werden. Vorher die Sperre aufheben.');
    if (row.status === 'running' || row.status === 'restoring') throw new BackupError('Das Backup wird gerade benutzt', 409, 'busy');
    if (this.deps.registry.copiesOf(backupId).some((c) => c.status === 'uploading')) throw new BackupError('Das Backup wird gerade auf einen externen Speicher kopiert', 409, 'busy');
    await fs.rm(this.filePath(serverId, backupId), { force: true });
    for (const copy of this.deps.registry.copiesOf(backupId)) if (copy.status === 'stored') await this.deleteRemote(copy);
    this.deps.registry.deleteBackup(backupId);
    this.deps.registry.audit('backup.delete', serverId, 'standalone', { backupId, name: row.name });
  }

  /** Haelt nur die neuesten `keep` ungesperrten, fertigen Backups. */
  async rotate(serverId: string, keep: number): Promise<string[]> {
    if (keep <= 0) return [];
    const candidates = this.deps.registry.listBackups(serverId).filter((b) => b.status === 'completed' && !b.locked);
    const removed: string[] = [];
    for (const b of candidates.slice(keep)) {
      await fs.rm(this.filePath(serverId, b.id), { force: true });
      for (const copy of this.deps.registry.copiesOf(b.id)) if (copy.status === 'stored') await this.deleteRemote(copy);
      this.deps.registry.deleteBackup(b.id);
      removed.push(b.id);
    }
    if (removed.length) this.deps.registry.audit('backup.rotate', serverId, 'core', { removed: removed.length, keep });
    return removed;
  }

  /** Beim Loeschen eines Servers: seine Backups gehen mit (die Zeilen loescht die Registry). */
  async purgeServer(serverId: string): Promise<void> {
    for (const copy of this.deps.registry.copiesOfServer(serverId)) {
      if (copy.status === 'stored') await this.deleteRemote(copy);
      this.deps.registry.deleteCopy(copy.backup_id, copy.target_id);
    }
    await fs.rm(this.serverDir(serverId), { recursive: true, force: true }).catch(() => {});
  }

  // ------------------------------------------------------------ Automatik

  getSchedule(serverId: string): BackupSchedule {
    const stored = this.deps.registry.getSetting<StoredSchedule>(`server.${serverId}.backup_schedule`);
    if (!stored) return { ...DEFAULT_SCHEDULE };
    const { anchorAt: _anchor, ...rest } = stored;
    return { ...DEFAULT_SCHEDULE, ...rest };
  }

  putSchedule(serverId: string, input: { enabled: boolean; intervalHours: number; retention: number; verify: boolean }): BackupSchedule {
    this.need(serverId);
    const key = `server.${serverId}.backup_schedule`;
    const old = this.deps.registry.getSetting<StoredSchedule>(key);
    const stored: StoredSchedule = {
      ...input,
      lastAutoBackupAt: old?.lastAutoBackupAt ?? null,
      // Wer einschaltet, bekommt das erste Backup nach einem Intervall - nicht sofort
      anchorAt: old?.enabled && old.anchorAt ? old.anchorAt : this.now().toISOString(),
    };
    this.deps.registry.setSetting(key, stored);
    this.deps.registry.audit('backup.schedule_update', serverId, 'standalone', { ...input });
    return this.getSchedule(serverId);
  }

  /** Ein Durchgang der Automatik. @returns Anzahl gestarteter Backups */
  async tick(): Promise<number> {
    if (this.ticking) return 0;
    this.ticking = true;
    let started = 0;
    try {
      const now = this.now().getTime();
      for (const c of this.deps.registry.list()) {
        const stored = this.deps.registry.getSetting<StoredSchedule>(`server.${c.id}.backup_schedule`);
        if (!stored?.enabled || this.busy.has(c.id)) continue;
        const base = new Date(stored.lastAutoBackupAt ?? stored.anchorAt ?? now).getTime();
        if (now - base < stored.intervalHours * 3600_000) continue;
        this.deps.registry.setSetting(`server.${c.id}.backup_schedule`, { ...stored, lastAutoBackupAt: new Date(now).toISOString() });
        try {
          const { done } = await this.create(c.id, { name: `${generateBackupName(c.name, await this.deps.gameName(c), this.now())}_auto`, actor: 'core', auto: true });
          started++;
          void done;
        } catch (err) {
          logger.warn({ err, serverId: c.id }, 'Automatisches Backup nicht gestartet');
        }
      }
    } finally {
      this.ticking = false;
    }
    return started;
  }

  /** Nach einem Neustart laeuft nichts mehr von frueher: unterbrochene Backups aufraeumen. */
  async recoverInterrupted(): Promise<void> {
    for (const b of this.deps.registry.backupsWithStatus('running')) {
      await fs.rm(`${this.filePath(b.server_id, b.id)}.part`, { force: true }).catch(() => {});
      await fs.rm(this.filePath(b.server_id, b.id), { force: true }).catch(() => {});
      this.deps.registry.saveBackup({ ...b, status: 'failed', error: 'Durch Neustart des Cores unterbrochen', completed_at: this.now().toISOString() });
    }
    for (const copy of this.deps.registry.copiesWithStatus('uploading')) {
      this.deps.registry.saveCopy({ ...copy, status: 'failed', error: 'Durch Neustart des Cores unterbrochen', completed_at: this.now().toISOString() });
    }
    for (const b of this.deps.registry.backupsWithStatus('restoring')) {
      this.deps.registry.saveBackup({ ...b, status: 'completed', error: 'Eine Wiederherstellung wurde durch einen Neustart unterbrochen - Dateien prüfen' });
    }
  }

  start(intervalMs = 60_000): void {
    if (this.timer) return;
    void this.recoverInterrupted();
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
