import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { applyPasswordReset, requestPasswordReset } from '../src/password-reset.js';
import { LocalAccount } from '../src/store/account.js';

describe('Passwort von der Konsole zuruecksetzen', () => {
  it('der laufende Core uebernimmt den Auftrag; in der Datei steht nie das Passwort', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-reset-'));
    try {
      const account = await LocalAccount.open(dir);
      const admin = account.list()[0]!;
      const { username, password } = await requestPasswordReset(dir, undefined, 'admin', false);
      expect(username).toBe(admin.username);
      expect(await fs.readFile(path.join(dir, 'password-reset.json'), 'utf8')).not.toContain(password);

      expect(await applyPasswordReset(account, dir)).toMatchObject({ id: admin.id });
      expect(await account.verify(username, password, 'test')).toMatchObject({ id: admin.id });
      expect(await applyPasswordReset(account, dir)).toBeNull();
      await expect(requestPasswordReset(dir, 'niemand', 'admin', false)).rejects.toThrow(/gibt es nicht/);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
