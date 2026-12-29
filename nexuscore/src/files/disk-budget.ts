import { statfs } from 'node:fs/promises';
import { getServerMeta } from '../http/routes/settings.js';
import type { ServerRegistry } from '../store/registry.js';
import { dirSizes } from '../system/dir-size.js';
import { FileAccessError } from './files.js';

const MB = 1024 * 1024;
/** So viel bleibt auf dem Laufwerk immer frei, auch fuer Administratoren: ein volles Laufwerk legt alle Server lahm. */
const RESERVE = 1024 * MB;
const FRESH_MS = 60_000;

export interface DiskScope { registry: ServerRegistry; id: string; root: string; admin: boolean }
interface Entry { used: number; free: number; at: number }

/**
 * Speicherplatz beim Hochladen, Bearbeiten und Entpacken: das Limit des Servers gilt fuer alle ausser Administratoren.
 * Gemessen wird hoechstens einmal je Minute; dazwischen zaehlt mit, was geschrieben wurde - auch von gleichzeitigen Uploads.
 */
export class DiskBudget {
  private readonly entries = new Map<string, Entry>();
  /** Bytes laufender Schreibvorgaenge: eine Messung zwischendurch sieht sie vielleicht noch nicht auf der Platte. */
  private readonly open = new Map<string, number>();

  constructor(private readonly freeOf: (dir: string) => Promise<number> = async (dir) => {
    const s = await statfs(dir);
    return s.bavail * s.bsize;
  }) {}

  private async measure(root: string): Promise<void> {
    const before = this.open.get(root) ?? 0;
    const [free] = await Promise.all([this.freeOf(root), dirSizes.measure(root)]);
    // Lieber doppelt als gar nicht zaehlen: gleichzeitige Uploads duerfen das Limit nicht gemeinsam ueberziehen
    const open = Math.max(before, this.open.get(root) ?? 0);
    this.entries.set(root, { used: (dirSizes.get(root)?.mb ?? 0) * MB + open, free: free - open, at: Date.now() });
  }

  private left(s: DiskScope): number {
    const e = this.entries.get(s.root);
    if (!e) return 0;
    const limit = s.admin ? Infinity : (getServerMeta(s.registry, s.id).diskMb ?? 10_240) * MB - e.used;
    return Math.min(e.free - RESERVE, limit);
  }

  /** Vor dem Schreiben. @returns wie viele Bytes noch passen; wirft, wenn `bytes` nicht passt oder schon alles belegt ist */
  async check(s: DiskScope, bytes = 1): Promise<number> {
    const at = this.entries.get(s.root)?.at ?? 0;
    // Vor einer Ablehnung neu messen: vielleicht wurde gerade aufgeraeumt
    if (Date.now() - at > FRESH_MS || bytes > this.left(s)) await this.measure(s.root);
    if (bytes > this.left(s)) throw this.full(s);
    return this.left(s);
  }

  /** Waehrend des Schreibens; wirft, sobald die Grenze erreicht ist. Am Ende `done` mit der Summe aufrufen. */
  add(s: DiskScope, bytes: number): void {
    if (bytes > this.left(s)) throw this.full(s);
    const e = this.entries.get(s.root)!;
    e.used += bytes;
    e.free -= bytes;
    this.open.set(s.root, (this.open.get(s.root) ?? 0) + bytes);
  }

  /** Der Schreibvorgang ist zu Ende (auch abgebrochen): ab jetzt zaehlt, was auf der Platte liegt. */
  done(root: string, bytes: number): void {
    const rest = (this.open.get(root) ?? 0) - bytes;
    if (rest > 0) this.open.set(root, rest);
    else this.open.delete(root);
  }

  /** Nach Vorgaengen, deren Umfang nicht mitgezaehlt wurde. */
  forget(root: string): void {
    this.entries.delete(root);
  }

  private full(s: DiskScope): FileAccessError {
    const e = this.entries.get(s.root);
    const drive = !e || e.free - RESERVE <= 0 || s.admin;
    return new FileAccessError(
      drive ? 'Auf dem Laufwerk des Servers ist nicht genug Platz frei.' : 'Das Speicherlimit dieses Servers ist erreicht. Lösche Dateien oder lass das Limit erhöhen.',
      'disk_full',
      413,
    );
  }
}

export const diskBudget = new DiskBudget();
