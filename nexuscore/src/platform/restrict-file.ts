import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { platformFor } from './index.js';

/** Eine Datei nur fuer System, Administratoren und den Besitzer lesbar machen. Wirft, wenn das nicht gelingt. */
export function restrictFile(file: string): void {
  if (platformFor().id !== 'windows') return chmodSync(file, 0o600);
  // SIDs statt Namen (sprachunabhaengig): System, Administratoren, Besitzerrechte
  const icacls = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'icacls.exe');
  execFileSync(icacls, [file, '/inheritance:r', '/grant:r', '*S-1-5-18:F', '*S-1-5-32-544:F', '*S-1-3-4:F'], { stdio: 'ignore', windowsHide: true });
}

type Run = (file: string, args: string[]) => Promise<void>;
const run: Run = (file, args) => new Promise((resolve, reject) => void execFile(file, args, { windowsHide: true }, (err) => (err ? reject(err) : resolve())));

/**
 * Datenordner unter Windows: nur SYSTEM und Administratoren (Passwort-Hashes, 2FA-Geheimnisse, Schluessel). Die
 * Spielordner unter `servers` bleiben fuer normale Benutzer lesbar wie bisher.
 */
export async function restrictDataDir(dir: string, extra: string[] = [], exec: Run = run): Promise<void> {
  if (platformFor().id !== 'windows') return;
  const icacls = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'icacls.exe');
  const full = ['*S-1-5-18', '*S-1-5-32-544', ...extra].map((who) => `${who}:(OI)(CI)F`);
  const servers = path.join(dir, 'servers');
  if (!existsSync(servers)) mkdirSync(servers, { recursive: true });
  await exec(icacls, [servers, '/grant', '*S-1-5-32-545:(OI)(CI)RX']);
  await exec(icacls, [dir, '/inheritance:r', '/grant:r', ...full]);
}

/** Nur der installierte Dienst sperrt den Ordner ab: ein Core von Hand darf sich nicht selbst aussperren. */
export function runsAsSystem(): boolean {
  return platformFor().id === 'windows' && (os.userInfo().username.toUpperCase() === 'SYSTEM' || (process.env['USERNAME'] ?? '').endsWith('$'));
}
