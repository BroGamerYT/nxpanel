import { describe, expect, it, vi } from 'vitest';
import { isTunnelAllowed } from '../src/tunnel/allowlist.js';
import { NodeLimits, type NodeUpdater } from '../src/tunnel/limits.js';

function node(opts: { allow?: boolean; running?: number; latest?: string; current?: string } = {}) {
  const settings = new Map<string, unknown>([['cluster.limits', { eggs: [], maxRamMb: 0, maxCpuPercent: 0, allowUpdate: opts.allow ?? true }]]);
  const install = vi.fn(async () => ({}));
  const current = opts.current ?? '0.3.61';
  const latest = opts.latest ?? '0.3.62';
  const updater: NodeUpdater = {
    status: async () => ({ current, state: 'idle', message: null, supported: true, reason: null, updateAvailable: latest !== current, latest: { version: latest } }),
    install,
  };
  const limits = new NodeLimits({
    registry: { getSetting: (k: string) => settings.get(k), audit: () => {} } as never,
    driver: { listServers: async () => Array.from({ length: opts.running ?? 0 }, (_, i) => ({ id: `s${i}`, status: 'running' })) } as never,
    loadEggs: async () => [],
    canEnforce: () => true,
    updater: () => updater,
  });
  const post = async (body: unknown) => {
    const res = await limits.handle({ method: 'POST', url: '/core/v1/update', headers: {}, body: JSON.stringify(body) } as never, async () => { throw new Error('nicht durchreichen'); });
    return { status: res.status, code: (JSON.parse(res.body) as { code?: string }).code };
  };
  const get = async () => JSON.parse((await limits.handle({ method: 'GET', url: '/core/v1/update', headers: {} } as never, async () => { throw new Error('nicht durchreichen'); })).body) as Record<string, unknown>;
  return { post, get, install, updater };
}

describe('Update eines Zusatzrechners ueber den Tunnel', () => {
  it('ist in der Allowlist, andere Update-Routen nicht', () => {
    expect(isTunnelAllowed('POST', '/core/v1/update')).toBe(true);
    expect(isTunnelAllowed('POST', '/api/v1/admin/core-update/install')).toBe(false);
    expect(isTunnelAllowed('DELETE', '/core/v1/update')).toBe(false);
  });

  it('nur mit Erlaubnis', async () => {
    const t = node({ allow: false });
    expect(await t.post({ version: '0.3.62' })).toEqual({ status: 409, code: 'update_not_allowed' });
    expect(t.install).not.toHaveBeenCalled();
  });

  it('nicht ueber die Version des Hauptrechners hinaus', async () => {
    const t = node({ latest: '0.3.63' });
    expect((await t.post({ version: '0.3.62' })).code).toBe('main_outdated');
    expect((await t.post({ version: 'neu' })).status).toBe(400);
    expect(t.install).not.toHaveBeenCalled();
  });

  it('laufende Server nur mit force', async () => {
    const t = node({ running: 2 });
    expect((await t.post({ version: '0.3.62' })).code).toBe('servers_running');
    expect(t.install).not.toHaveBeenCalled();
    expect((await t.post({ version: '0.3.62', force: true })).status).toBe(202);
    expect(t.install).toHaveBeenCalledOnce();
  });

  it('gescheiterte Installation: kein Absturz, der Stand ist abfragbar', async () => {
    const t = node();
    t.install.mockRejectedValueOnce(new Error('Download kaputt'));
    expect((await t.post({ version: '0.3.62' })).status).toBe(202);
    t.updater.status = async () => ({ current: '0.3.61', state: 'failed', message: 'Download kaputt', supported: true, reason: null, updateAvailable: true, latest: { version: '0.3.62' } });
    expect(await t.get()).toEqual({ current: '0.3.61', state: 'failed', message: 'Download kaputt' });
  });

  it('schon aktuell', async () => {
    const t = node({ latest: '0.3.61' });
    expect((await t.post({ version: '0.3.61' })).code).toBe('no_update');
  });
});
