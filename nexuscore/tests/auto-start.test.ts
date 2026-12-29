import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostDriver } from '../src/drivers/interface.js';
import { saveServerMeta } from '../src/http/routes/settings.js';
import { AutoStart, wantedKey } from '../src/ops/auto-start.js';
import { EventBus } from '../src/protocol/events.js';
import { ServerRegistry } from '../src/store/registry.js';
import { manageTarget } from '../src/tunnel/manage.js';
import type { ServerStatus } from '../src/types.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Autostart nach Neustart des Rechners', () => {
  let dir: string;
  let registry: ServerRegistry;
  let bus: EventBus;
  let status: Map<string, ServerStatus>;
  let started: string[];
  let failures: number;
  let current: AutoStart | null = null;

  /** Ein Lauf des Cores: alle Server sind anfangs aus. */
  const boot = (): HostDriver => {
    status = new Map(registry.list().map((c) => [c.id, 'offline' as ServerStatus]));
    bus = new EventBus();
    const end = async (id: string) => {
      set(id, 'offline');
      return { id, status: 'offline' as const };
    };
    const driver = { listServers: async () => [...status].map(([id, s]) => ({ id, status: s })), startServer: async (id: string) => { if (id === 'kaputt') throw new Error('nein'); return { id, status: 'running' as const }; }, stopServer: end, killServer: end } as unknown as HostDriver;
    current = new AutoStart({
      registry, bus, driver, times: { delay: 5, pause: 1, retry: 5, grace: 40 },
      start: async (id) => {
        if (failures-- > 0) throw new Error('geht nicht');
        started.push(id);
        set(id, 'running');
      },
    });
    current.start();
    for (const id of status.keys()) set(id, 'offline');
    return driver;
  };
  const set = (id: string, s: ServerStatus) => {
    status.set(id, s);
    bus.emit({ type: 'state', serverId: id, state: { id, status: s }, ts: '' });
  };
  const add = async (id: string, autoStart = true) => {
    await registry.add({ id, name: id, game: 'x', executable: 'x', args: [], workingDir: dir, ports: [] });
    if (autoStart) saveServerMeta(registry, id, { autoStart: true });
  };

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'nx-autostart-'));
    registry = await ServerRegistry.open(dir);
    started = [];
    failures = 0;
  });
  afterEach(async () => {
    current?.stop();
    registry.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it('startet nur, was eingeschaltet ist und vorher lief', async () => {
    await add('lief');
    await add('ohne-schalter', false);
    await add('gestoppt');
    await add('nie-gestartet');
    const driver = boot();
    for (const id of ['lief', 'ohne-schalter', 'gestoppt']) set(id, 'running');
    await driver.stopServer('gestoppt');
    current!.stop();
    boot();
    await vi.waitFor(() => expect(started).toEqual(['lief']));
    await sleep(80);
    expect(started).toEqual(['lief']);
    expect(registry.recentAudit({ serverId: 'lief' }).map((a) => a.action)).toContain('server.auto_start');
  });

  it('Herunterfahren und Absturz sind kein Stopp, ein Ende von selbst nach einer Weile schon', async () => {
    await add('herunter');
    await add('absturz');
    await add('konsole');
    boot();
    for (const id of ['herunter', 'absturz', 'konsole']) set(id, 'running');
    set('konsole', 'offline');
    set('absturz', 'error');
    await sleep(80);
    set('herunter', 'offline');
    current!.stop();
    expect(registry.getSetting(wantedKey('konsole'))).toBe(false);
    boot();
    await vi.waitFor(() => expect(started).toEqual(['herunter', 'absturz']));
  });

  it('merkt sich den Start sofort, nicht erst bei der naechsten Zustandsabfrage', async () => {
    for (const id of ['gerade', 'gestoppt', 'kaputt']) await add(id);
    const driver = boot();
    await driver.startServer('gerade');
    await driver.startServer('gestoppt');
    await driver.stopServer('gestoppt');
    await expect(driver.startServer('kaputt')).rejects.toThrow('nein');
    current!.stop();
    boot();
    await vi.waitFor(() => expect(started).toEqual(['gerade']));
    await sleep(60);
    expect(started).toEqual(['gerade']);
  });

  it('versucht es nach einem Fehler noch einmal, aber nicht endlos', async () => {
    await add('a');
    registry.setSetting(wantedKey('a'), true);
    failures = 2;
    boot();
    await vi.waitFor(() => expect(started).toEqual(['a']));
    current!.stop();
    failures = 99;
    boot();
    await vi.waitFor(() => expect(registry.recentAudit({ serverId: 'a' }).map((x) => x.action)).toContain('server.auto_start_failed'));
    await sleep(30);
    expect(failures).toBe(96);
    expect(registry.getSetting(wantedKey('a'))).toBe(true);
  });

  it('laesst einen Server in Ruhe, der schon laeuft oder inzwischen gestoppt wurde', async () => {
    await add('laeuft');
    await add('weg');
    for (const id of ['laeuft', 'weg']) registry.setSetting(wantedKey(id), true);
    const driver = boot();
    set('laeuft', 'running');
    await driver.stopServer('weg');
    await sleep(60);
    expect(started).toEqual([]);
  });

  it('laesst sich auch vom Hauptrechner aus einstellen', () => {
    expect(manageTarget('s1', 'PATCH', 'general', '', '{"autoStart":true}')?.body).toBe('{"autoStart":true}');
  });
});
