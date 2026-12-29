import fs from 'node:fs/promises';
import path from 'node:path';
import { generatePassword, hashPassword, type LocalAccount } from './store/account.js';

/**
 * Passwort vergessen: Wer an den Rechner selbst kommt, setzt es von der Konsole zurueck.
 *
 *   nexuscore reset-password [Benutzer] [--2fa-aus]
 *
 * Der laufende Core haelt die Konten im Arbeitsspeicher und wuerde eine direkte Aenderung an der Datei
 * ueberschreiben. Deshalb legt der Befehl nur einen Auftrag (mit dem Hash, nie dem Passwort) in den
 * Datenordner; der Core uebernimmt ihn sofort oder beim naechsten Start. Wer dort schreiben darf, koennte
 * ohnehin die Konten aendern - es entsteht kein neuer Zugang.
 */

const REQUEST = 'password-reset.json';

interface ResetRequest {
  username: string;
  passwordHash: string;
  disableTotp: boolean;
}

export async function requestPasswordReset(dataDir: string, wanted: string | undefined, preferred: string, disableTotp: boolean): Promise<{ username: string; password: string }> {
  const stored = JSON.parse(await fs.readFile(path.join(dataDir, 'users.json'), 'utf8')) as { users: Array<{ username: string; email?: string | null; role: string }> };
  const find = (name: string) => stored.users.find((u) => u.username.toLowerCase() === name.toLowerCase() || u.email?.toLowerCase() === name.toLowerCase());
  const user = wanted ? find(wanted) : (find(preferred) ?? stored.users.find((u) => u.role === 'admin'));
  if (!user) throw new Error(`Diesen Benutzer gibt es nicht. Vorhanden: ${stored.users.map((u) => u.username).join(', ')}`);

  const password = generatePassword();
  const request: ResetRequest = { username: user.username, passwordHash: await hashPassword(password), disableTotp };
  const file = path.join(dataDir, REQUEST);
  await fs.rm(file, { force: true });
  await fs.rm(file, { force: true });
  await fs.writeFile(file, JSON.stringify(request), { mode: 0o600, flag: 'wx' });
  // Mit sudo gestartet gehoert die Datei root - der Core (eigener Benutzer) muss sie lesen koennen
  if (process.getuid?.() === 0) {
    const owner = await fs.stat(dataDir);
    await fs.lchown(file, owner.uid, owner.gid);
  }
  return { username: user.username, password };
}

/** Im Core: einen wartenden Auftrag uebernehmen. Gibt den betroffenen Benutzer zurueck. */
export async function applyPasswordReset(account: LocalAccount, dataDir: string): Promise<{ id: string; username: string; disableTotp: boolean } | null> {
  const file = path.join(dataDir, REQUEST);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
  // Zuerst entfernen: ein kaputter Auftrag darf keine Schleife ausloesen
  await fs.rm(file, { force: true });
  const r = JSON.parse(text) as Partial<ResetRequest>;
  if (typeof r.username !== 'string' || typeof r.passwordHash !== 'string' || !r.passwordHash.startsWith('scrypt')) return null;
  const user = account.findByLogin(r.username);
  if (!user) return null;
  await account.applyReset(user.id, r.passwordHash, r.disableTotp === true);
  return { id: user.id, username: user.username, disableTotp: r.disableTotp === true };
}
