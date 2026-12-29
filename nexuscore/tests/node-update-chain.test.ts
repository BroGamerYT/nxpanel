/**
 * Vom Auftrag des Hauptrechners bis zum Installer: der echte Knoten-Pruefer mit dem echten CoreUpdater; nur GitHub und
 * der Start des Installers sind Attrappen.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NodeLimits } from '../src/tunnel/limits.js';
import { ASSET_NAME, CoreUpdater } from '../src/update/core-update.js';

const dirs: string[] = [];
afterAll(async () => void (await Promise.all(dirs.map((d) => fs.rm(d, { recursive: true, force: true })))));

async function chain(badChecksum = false) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-chain-'));
  dirs.push(dir);
  await fs.writeFile(path.join(dir, 'nexuscore.exe'), 'x');
  await fs.writeFile(path.join(dir, 'nxsvc.exe'), 'x');
  const msi = Buffer.from('attrappe'.repeat(100));
  const digest = badChecksum ? '0'.repeat(64) : createHash('sha256').update(msi).digest('hex');
  const release = { tag_name: 'core-v9.9.9', name: 'x', body: '', draft: false, published_at: '2026-01-01T00:00:00Z', html_url: '', assets: [{ name: ASSET_NAME, size: msi.length, digest: `sha256:${digest}`, browser_download_url: `https://github.com/BroGamerYT/nxpanel/releases/download/core-v9.9.9/${ASSET_NAME}` }] };
  const launched: string[] = [];
  const updater = new CoreUpdater({
    repo: 'BroGamerYT/nxpanel', dir: path.join(dir, 'updates'), platform: 'windows', execPath: path.join(dir, 'nexuscore.exe'), currentVersion: '0.3.61',
    fetchImpl: async (url) => (url.includes('/releases?') ? new Response(JSON.stringify([release])) : new Response(msi)),
    runner: { launch: async (file) => void launched.push(readFileSync(file, 'utf8')) },
  });
  const limits = new NodeLimits({
    registry: { getSetting: () => ({ eggs: [], maxRamMb: 0, maxCpuPercent: 0, allowUpdate: true }), audit: () => {} } as never,
    driver: { listServers: async () => [] } as never,
    loadEggs: async () => [], canEnforce: () => true, updater: () => updater,
  });
  const ask = async (method: string, body?: unknown) => JSON.parse((await limits.handle({ method, url: '/core/v1/update', headers: {}, ...(body ? { body: JSON.stringify(body) } : {}) } as never, async () => { throw new Error('nicht durchreichen'); })).body) as { started?: boolean; state?: string };
  return { ask, launched };
}

const settle = () => new Promise((r) => setTimeout(r, 500));

describe('Update eines Zusatzrechners bis zum Installer', () => {
  it('laedt, prueft und startet genau das gepruefte Paket', async () => {
    const t = await chain();
    expect((await t.ask('POST', { version: '9.9.9' })).started).toBe(true);
    await settle();
    expect(t.launched).toEqual(['attrappe'.repeat(100)]);
    expect((await t.ask('GET')).state).toBe('installing');
  });

  it('falsche Pruefsumme: nichts wird gestartet, der Hauptrechner erfaehrt den Fehlschlag', async () => {
    const t = await chain(true);
    await t.ask('POST', { version: '9.9.9' });
    await settle();
    expect(t.launched).toEqual([]);
    expect((await t.ask('GET')).state).toBe('failed');
  });
});
