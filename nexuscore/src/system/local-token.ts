import crypto from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { restrictFile } from '../platform/restrict-file.js';

/**
 * Eigenes Zugriffstoken fuer Installationen, die keines mitbringen (Windows-MSI). Ohne Token kann der Core
 * keinem Cluster beitreten und die Konsolenbefehle erreichen ihn nicht. Liegt in `<dataDir>/core.token`,
 * lesbar nur fuer System, Administratoren und den Ersteller.
 */
const FILE = 'core.token';

export function readLocalToken(dataDirs: string[], onDenied: (file: string) => void = () => {}): string {
  for (const dir of dataDirs) {
    const file = path.join(dir, FILE);
    try {
      const token = readFileSync(file, 'utf8').trim();
      if (token.length >= 24) return token;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') onDenied(file);
    }
  }
  return '';
}

/** Vorhandenes Token lesen oder ein neues anlegen. */
export function ensureLocalToken(dataDir: string): string {
  const existing = readLocalToken([dataDir]);
  if (existing) return existing;
  const file = path.join(dataDir, FILE);
  mkdirSync(dataDir, { recursive: true });
  const token = crypto.randomBytes(32).toString('hex');
  try {
    // Erst leer anlegen und absperren, dann fuellen: das Token ist nie offen lesbar
    writeFileSync(file, '', { mode: 0o600 });
    restrictFile(file);
    writeFileSync(file, `${token}\n`);
  } catch (err) {
    rmSync(file, { force: true });
    throw err;
  }
  return token;
}
