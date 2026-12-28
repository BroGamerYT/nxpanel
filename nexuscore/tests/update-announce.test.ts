import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ServerRegistry } from '../src/store/registry.js';
import { announceUpdate } from '../src/update/announce.js';
import type { UpdateStatus } from '../src/update/core-update.js';

describe('Update-Meldung', () => {
  it('meldet jede neue Version genau einmal', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-announce-'));
    const registry = await ServerRegistry.open(dir);
    let version: string | null = null;
    const updater = { status: async () => ({ updateAvailable: !!version, latest: version ? { version } : null }) as UpdateStatus };
    const seen = () => registry.queryAudit({ limit: 20 }).filter((e) => e.action === 'core.update_available').map((e) => e.detail?.['to']);
    try {
      expect(await announceUpdate(updater, registry)).toBe(false);
      version = '9.0.0';
      expect(await announceUpdate(updater, registry)).toBe(true);
      expect(await announceUpdate(updater, registry)).toBe(false);
      version = '9.0.1';
      expect(await announceUpdate(updater, registry)).toBe(true);
      expect(seen().sort()).toEqual(['9.0.0', '9.0.1']);
    } finally {
      registry.close();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
