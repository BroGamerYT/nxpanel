import { createSocket } from 'node:dgram';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { a2sVersion } from '../src/games/a2s.js';
import { queriedVersion, queryVersions } from '../src/games/query-version.js';
import { ServerRegistry } from '../src/store/registry.js';
import type { ServerInstanceConfig } from '../src/types.js';

/** Ein Spielserver, der erst eine Challenge verlangt und dann seine Version nennt. */
async function fakeServer(version: string): Promise<{ port: number; close: () => void }> {
  const sock = createSocket('udp4');
  const text = (s: string) => Buffer.from(`${s}\0`);
  sock.on('message', (msg, from) => {
    const head = Buffer.from([0xff, 0xff, 0xff, 0xff]);
    const reply =
      msg.length === 25
        ? Buffer.concat([head, Buffer.from([0x41, 1, 2, 3, 4])])
        : Buffer.concat([head, Buffer.from([0x49, 17]), text('Name'), text('Karte'), text('ordner'), text('Spiel'), Buffer.from([1, 0, 0, 8, 0, 100, 108, 0, 1]), text(version)]);
    sock.send(reply, from.port, from.address);
  });
  await new Promise<void>((r) => sock.bind(0, '127.0.0.1', r));
  return { port: sock.address().port, close: () => sock.close() };
}

describe('Version beim Server erfragen', () => {
  it('beantwortet die Challenge und liest die Version; der Platzhalter 1.0.0.0 zaehlt nicht', async () => {
    const good = await fakeServer('0.219.16');
    const dummy = await fakeServer('1.0.0.0');
    expect(await a2sVersion('127.0.0.1', good.port)).toBe('0.219.16');
    expect(await a2sVersion('127.0.0.1', dummy.port)).toBeNull();
    good.close();
    dummy.close();
  });

  it('fragt nur laufende Server und merkt sich die Antwort', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'nx-query-'));
    const registry = await ServerRegistry.open(dir);
    const game = await fakeServer('2.5');
    const server = { id: 'a', name: 'A', game: 'valheim', executable: 'x', args: [], workingDir: dir, ports: [{ name: 'query', hostPort: game.port, containerPort: game.port, protocol: 'udp' }] } as ServerInstanceConfig;
    await registry.add(server);
    await queryVersions({ listServers: async () => [{ id: 'a', status: 'offline' }] }, registry);
    expect(queriedVersion(registry, server)).toBeNull();
    await queryVersions({ listServers: async () => [{ id: 'a', status: 'running' }] }, registry);
    expect(queriedVersion(registry, server)).toBe('2.5');
    expect(queriedVersion(registry, { ...server, game: 'anderes' })).toBeNull();
    game.close();
    registry.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  });
});
