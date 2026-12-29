import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DirSizes } from '../src/system/dir-size.js';

let dir: string;
beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-size-'));
  await fs.mkdir(path.join(dir, 'a', 'b'), { recursive: true });
  await fs.writeFile(path.join(dir, 'a', 'eins'), Buffer.alloc(3 * 1024 * 1024));
  await fs.writeFile(path.join(dir, 'a', 'b', 'zwei'), Buffer.alloc(2 * 1024 * 1024));
});
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

describe('Groesse der Datenordner', () => {
  it('erst unbekannt, dann gemessen; nach Ablauf neu', async () => {
    let now = 1000;
    const sizes = new DirSizes(100, () => now);
    expect(sizes.get(dir)).toBeNull();
    await sizes.measure(dir);
    expect(sizes.get(dir)).toEqual({ mb: 5, measuredAt: 1000 });
    await fs.writeFile(path.join(dir, 'drei'), Buffer.alloc(1024 * 1024));
    now = 2000;
    expect(sizes.get(dir)?.mb).toBe(5); // alter Stand, waehrend neu gemessen wird
    await sizes.measure(dir);
    expect(sizes.get(dir)?.mb).toBe(6);
  });

  it('ein fehlender Ordner hat keine Groesse', async () => {
    const sizes = new DirSizes();
    await sizes.measure(path.join(dir, 'fehlt'));
    expect(sizes.get(path.join(dir, 'fehlt'))).toBeNull();
  });
});
