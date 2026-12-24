import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ServerRegistry } from '../src/store/registry.js';
import { SelfCheck, clusterProbe, diskProbe, driverProbe, secretsProbe, serversProbe, storageProbe, type CheckResult } from '../src/system/self-check.js';
import type { ClusterStatus } from '../src/tunnel/membership.js';
import type { ServerInstanceConfig } from '../src/types.js';

describe('Selbstpruefung', () => {
  let dir: string;
  let registry: ServerRegistry;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'selfcheck-'));
    registry = await ServerRegistry.open(dir);
  });
  afterEach(async () => {
    registry.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('eine haengende oder werfende Pruefung haelt die anderen nicht auf', async () => {
    const check = new SelfCheck({
      registry,
      timeoutMs: 50,
      probes: [
        { name: 'haengt', run: () => new Promise<never>(() => {}) },
        { name: 'wirft', run: async () => { throw new Error('kaputt'); } },
        { name: 'gut', run: async () => ({ name: 'gut', ok: true, detail: '' }) },
      ],
    });
    const report = await check.run();
    expect(report.ok).toBe(false);
    expect(report.checks.map((c) => [c.name, c.ok])).toEqual([['haengt', false], ['wirft', false], ['gut', true]]);
  });

  it('meldet ein Problem nur einmal, und wieder, wenn es zwischendurch behoben war', async () => {
    let broken = true;
    const sent: CheckResult[][] = [];
    const check = new SelfCheck({ registry, probes: [{ name: 'X', run: async () => ({ name: 'X', ok: !broken, detail: 'd' }) }], notify: async (p) => void sent.push(p) });
    await check.runAndReport();
    await check.runAndReport();
    expect(sent).toHaveLength(1);
    broken = false;
    await check.runAndReport();
    broken = true;
    await check.runAndReport();
    expect(sent).toHaveLength(2);
    expect(registry.queryAudit({ limit: 50, actionPrefix: 'core.selfcheck' })).toHaveLength(2);
  });

  it('Hinweise werden angezeigt, aber nicht gemeldet', async () => {
    const sent: CheckResult[][] = [];
    const check = new SelfCheck({ registry, probes: [{ name: 'H', run: async () => ({ name: 'H', ok: false, hint: true, detail: 'd' }) }], notify: async (p) => void sent.push(p) });
    expect((await check.runAndReport()).checks).toHaveLength(1);
    expect(sent).toEqual([]);
  });

  it('Speicherplatz und Treiber', async () => {
    const disk = (free: number) => diskProbe(dir, async () => ({ bavail: free, blocks: 500, bsize: 1024 ** 3 })).run();
    expect(await disk(100)).toMatchObject({ ok: true });
    expect(await disk(2)).toMatchObject({ ok: false });
    const res = await driverProbe({ name: 'windows-native', hasJobHelper: false, listServers: async () => { throw new Error('weg'); } }).run();
    expect((res as CheckResult[]).map((c) => c.ok)).toEqual([false, false]);
  });

  it('nennt unlesbare Passwoerter ohne Namen und Inhalt', async () => {
    registry.setSetting('secret.storage.a.password', { v: 1 });
    registry.setSetting('secret.storage.b.password', { v: 1 });
    registry.setSetting('anderes', 1);
    const res = (await secretsProbe(registry, (n) => (n === 'storage.a.password' ? 'unreadable' : 'ok')).run()) as CheckResult;
    expect(res).toMatchObject({ ok: false, detail: expect.stringContaining('1 von 2') });
    expect(res.detail).not.toContain('storage');
  });

  it('findet fehlgeschlagene Installationen und fehlende Ordner', async () => {
    const config = (id: string, state: 'done' | 'failed'): ServerInstanceConfig => ({
      id, name: id, game: 'x', executable: 'x', args: [], workingDir: path.join(dir, 'servers', id), ports: [],
      install: { state, kind: 'download' },
    }) as ServerInstanceConfig;
    await registry.add(config('kaputt', 'failed'));
    await registry.add(config('weg', 'done'));
    const res = (await serversProbe(registry).run()) as CheckResult[];
    expect(res.map((c) => c.name).sort()).toEqual(['Installation kaputt', 'Ordner weg']);
  });

  it('prueft jedes globale Speicherziel', async () => {
    const res = (await storageProbe({
      list: () => [{ id: '1', name: 'NAS' }, { id: '2', name: 'S3' }],
      test: async (id) => { if (id === '1') throw new Error('nicht erreichbar'); return { ok: true, message: '' }; },
    }).run()) as CheckResult[];
    expect(res.map((c) => [c.name, c.ok])).toEqual([['Speicherziel NAS', false], ['Speicherziel S3', true]]);
  });

  it('Cluster: ohne Beitritt nichts, sonst Verbindung, Freigaben und Knoten', async () => {
    const run = async (joined: boolean, state: ClusterStatus['state'], eggs: '*' | string[], nodes?: Array<{ name: string; online: boolean }>) =>
      ((await clusterProbe({ status: () => ({ joined, state, detail: null, masterUrl: null, nodeId: null, joinedAt: null }), limits: () => ({ eggs, maxRamMb: 1000, maxCpuPercent: 100 }), canEnforce: () => true, nodes: nodes ? () => nodes : undefined }).run()) as CheckResult[]).map((c) => c.ok);
    expect(await run(false, 'online', [])).toEqual([]);
    expect(await run(true, 'online', '*')).toEqual([true]);
    expect(await run(true, 'revoked', [])).toEqual([false, false]);
    expect(await run(false, null, '*', [{ name: 'a', online: false }, { name: 'b', online: true }])).toEqual([false, true]);
  });
});
