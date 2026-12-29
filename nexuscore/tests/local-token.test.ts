import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureLocalToken, readLocalToken } from '../src/system/local-token.js';

const dirs: string[] = [];
const temp = (): string => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'nxtoken-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('Eigenes Zugriffstoken', () => {
  it('wird einmal erzeugt, bleibt gleich und ist wieder lesbar', () => {
    const dir = temp();
    const token = ensureLocalToken(dir);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(ensureLocalToken(dir)).toBe(token);
    expect(readLocalToken([temp(), dir])).toBe(token);
    if (process.platform !== 'win32') expect(statSync(path.join(dir, 'core.token')).mode & 0o777).toBe(0o600);
  });

  it('ohne oder mit zu kurzer Datei: leer beim Lesen, neu beim Anlegen', () => {
    const dir = temp();
    expect(readLocalToken([dir])).toBe('');
    writeFileSync(path.join(dir, 'core.token'), 'kurz');
    expect(readLocalToken([dir])).toBe('');
    expect(ensureLocalToken(dir)).toHaveLength(64);
  });
});
