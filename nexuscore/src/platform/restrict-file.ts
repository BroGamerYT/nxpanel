import { execFileSync } from 'node:child_process';
import { chmodSync } from 'node:fs';
import path from 'node:path';
import { platformFor } from './index.js';

/** Eine Datei nur fuer System, Administratoren und den Besitzer lesbar machen. Wirft, wenn das nicht gelingt. */
export function restrictFile(file: string): void {
  if (platformFor().id !== 'windows') return chmodSync(file, 0o600);
  // SIDs statt Namen (sprachunabhaengig): System, Administratoren, Besitzerrechte
  const icacls = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'icacls.exe');
  execFileSync(icacls, [file, '/inheritance:r', '/grant:r', '*S-1-5-18:F', '*S-1-5-32-544:F', '*S-1-3-4:F'], { stdio: 'ignore', windowsHide: true });
}
