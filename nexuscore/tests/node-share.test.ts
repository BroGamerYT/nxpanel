import { describe, expect, it, vi } from 'vitest';
import { isTunnelAllowed } from '../src/tunnel/allowlist.js';
import { NodeLimits } from '../src/tunnel/limits.js';

function node() {
  const settings = new Map<string, unknown>();
  const servers = [{ id: 'mein', name: 'Mein', game: 'x' }, { id: 'privat', name: 'Privat', game: 'x' }];
  const limits = new NodeLimits({
    registry: { getSetting: (k: string) => settings.get(k), setSetting: (k: string, v: unknown) => void settings.set(k, v), deleteSetting: (k: string) => void settings.delete(k), list: () => servers, get: (id: string) => servers.find((s) => s.id === id), audit: () => {} } as never,
    driver: { listServers: async () => [] } as never,
    loadEggs: async () => [],
    canEnforce: () => false,
  });
  const inject = vi.fn(async () => ({ status: 200, body: '{}', headers: {} }));
  const call = async (method: string, url: string, body?: object) => (await limits.handle({ method, url, headers: {}, body: body ? JSON.stringify(body) : null } as never, inject as never)).status;
  return { limits, call, inject };
}

describe('Eigene Server fuer den Hauptrechner freigeben', () => {
  it('erst nach der Freigabe sichtbar und startbar, ohne Budget; loeschen nie', async () => {
    const t = node();
    expect(await t.call('POST', '/core/v1/servers/mein/start')).toBe(404);
    expect(t.limits.share('mein', true)).toBe(true);
    expect(await t.call('POST', '/core/v1/servers/mein/start')).toBe(200);
    expect(await t.call('POST', '/core/v1/servers/privat/start')).toBe(404);
    expect(t.inject).toHaveBeenCalledOnce();
    expect(await t.call('DELETE', '/core/v1/servers/mein')).toBe(409);
    expect(t.inject).toHaveBeenCalledOnce();
    expect(t.limits.usage().servers).toBe(0);
    t.limits.share('mein', false);
    expect(await t.call('POST', '/core/v1/servers/mein/stop')).toBe(404);
  });

  it('ohne Verwaltung darf der Hauptrechner Dateien, Backups und Einstellungen nur lesen', async () => {
    const t = node();
    t.limits.share('mein', true);
    const at = '/core/v1/servers/mein/manage';
    for (const sub of ['files?path=', 'files/content?path=a', 'backups', 'startup']) expect(await t.call('GET', `${at}/${sub}`), sub).toBe(200);
    t.inject.mockClear();
    const writes: Array<[string, string]> = [
      ['PUT', 'files/content'], ['POST', 'files/directory'], ['POST', 'files/rename'], ['DELETE', 'files'], ['POST', 'backups'],
      ['POST', 'backups/b1/restore'], ['DELETE', 'backups/b1'], ['PATCH', 'startup'], ['PATCH', 'general'], ['PATCH', 'resources'],
    ];
    for (const [method, sub] of writes) expect(await t.call(method, `${at}/${sub}`, { path: 'a' }), `${method} ${sub}`).toBe(409);
    const upload = await t.limits.handle({ method: 'POST', url: '/core/v1/transfer', headers: {}, body: JSON.stringify({ ticket: 'x'.repeat(32), serverId: 'mein', kind: 'upload', filename: 'a' }) } as never, t.inject as never);
    expect(upload.body).toContain('manage_off');
    expect(t.inject).not.toHaveBeenCalled();
  });

  it('die Freigabe selbst geht nicht ueber den Tunnel; Verlassen nimmt sie zurueck', () => {
    expect(isTunnelAllowed('PUT', '/core/v1/cluster/shared/mein')).toBe(false);
    expect(isTunnelAllowed('GET', '/core/v1/cluster/shared')).toBe(false);
    const t = node();
    t.limits.share('mein', true);
    t.limits.clear();
    expect(t.limits.visible('mein')).toBe(false);
  });
});
