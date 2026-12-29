import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadEggs, resetEggCache, type LoadedEgg } from '../src/eggs/loader.js';
import { cleanJoinCode, forgetJoinCode, joinCodeOf, noteJoinCode, watchJoinCodes } from '../src/games/join-code.js';
import { EventBus } from '../src/protocol/events.js';
import { ServerRegistry } from '../src/store/registry.js';
import type { ServerInstanceConfig } from '../src/types.js';

const CODE = '0123456789ABCDEF0123456789ABCDEF';
const line = (code: string) => `[2026.12.29-16.35.06:016][ 27]LogOnlineSession: EOS: EOS_SessionModification_AddAttribute() named (SERVER_GUID) with value (${code})`;

describe('Beitrittskennung', () => {
  let dir: string;
  let registry: ServerRegistry;
  let eggs: LoadedEgg[];
  const bus1 = { id: 'bus1', name: 'Bus', game: 'the-bus', executable: 'x', args: [], ports: [] } as unknown as ServerInstanceConfig;
  const mc = { ...bus1, id: 'mc', game: 'minecraft-paper' };

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'nx-join-'));
    registry = await ServerRegistry.open(dir);
    await registry.add(bus1);
    await registry.add(mc);
    resetEggCache();
    eggs = await loadEggs();
  });
  afterEach(async () => {
    registry.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it('liest die Kennung aus der Zeile von The Bus und zeigt sie nur bei laufendem Server', () => {
    expect(joinCodeOf(registry, bus1, eggs, { status: 'running' })).toBeNull();
    noteJoinCode(registry, eggs, 'bus1', 'LogOnlineSession: Player Count: 0');
    expect(joinCodeOf(registry, bus1, eggs, { status: 'running' })).toBeNull();
    noteJoinCode(registry, eggs, 'bus1', line(CODE));
    expect(joinCodeOf(registry, bus1, eggs, { status: 'running' })).toBe(CODE);
    expect(joinCodeOf(registry, bus1, eggs, { status: 'offline' })).toBeNull();
    forgetJoinCode(registry, 'bus1');
    expect(joinCodeOf(registry, bus1, eggs, { status: 'running' })).toBeNull();
  });

  it('andere Spiele behalten ihre Adresse', () => {
    noteJoinCode(registry, eggs, 'mc', line(CODE));
    expect(joinCodeOf(registry, mc, eggs, { status: 'running' })).toBeUndefined();
  });

  it('nach einem Neustart des Spiels gilt die alte Kennung nicht mehr, nach einem Neustart des Cores schon', async () => {
    const bus = new EventBus();
    const stop = watchJoinCodes(bus, registry);
    const say = (code: string) => bus.emit({ type: 'console', serverId: 'bus1', line: line(code), stream: 'stdout', ts: '' });
    const since = (ms: number) => ({ status: 'running' as const, startedAt: new Date(Date.now() + ms).toISOString() });
    say(CODE);
    await vi.waitFor(() => expect(joinCodeOf(registry, bus1, eggs, since(-60_000))).toBe(CODE));
    stop();
    registry.close();
    registry = await ServerRegistry.open(dir);
    expect(joinCodeOf(registry, bus1, eggs, since(-60_000))).toBe(CODE);
    expect(joinCodeOf(registry, bus1, eggs, since(1_000))).toBeNull();
  });

  it('nimmt von anderen Rechnern nur harmlose Zeichen an', () => {
    expect(cleanJoinCode(CODE)).toBe(CODE);
    for (const bad of ['<b>x</b>', 'a b c', '', 'x'.repeat(101), 5, null, { a: 1 }]) expect(cleanJoinCode(bad)).toBeNull();
  });
});
