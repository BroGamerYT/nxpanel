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
  const call = async (method: string, url: string) => (await limits.handle({ method, url, headers: {} } as never, inject as never)).status;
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

  it('die Freigabe selbst geht nicht ueber den Tunnel; Verlassen nimmt sie zurueck', () => {
    expect(isTunnelAllowed('PUT', '/core/v1/cluster/shared/mein')).toBe(false);
    expect(isTunnelAllowed('GET', '/core/v1/cluster/shared')).toBe(false);
    const t = node();
    t.limits.share('mein', true);
    t.limits.clear();
    expect(t.limits.visible('mein')).toBe(false);
  });
});
