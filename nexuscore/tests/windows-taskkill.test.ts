import { describe, expect, it, vi } from 'vitest';

// taskkill scheitert wie auf einem Rechner mit gestoertem WMI; alles andere laeuft echt
vi.mock('node:child_process', async (original) => {
  const real = await original<typeof import('node:child_process')>();
  return {
    ...real,
    execFile: (file: string, ...rest: unknown[]) => {
      if (file !== 'taskkill') return (real.execFile as (...a: unknown[]) => unknown)(file, ...rest);
      (rest.at(-1) as (err: Error) => void)(Object.assign(new Error('FEHLER: Aufruf wurde abgebrochen.'), { code: 1 }));
      return undefined;
    },
  };
});

const { WindowsNativeDriver } = await import('../src/drivers/windows-native.js');

describe.skipIf(process.platform !== 'win32')('Stoppen ohne funktionierendes taskkill', () => {
  it('beendet den Prozess direkt und meldet es in der Konsole des Servers', async () => {
    const driver = new WindowsNativeDriver();
    await driver.initialize();
    const lines: Array<{ serverId: string; line: string }> = [];
    driver.setLogSink((l) => lines.push(l));
    await driver.registerServer({ id: 'w-kill', name: 'Win', game: 'test', executable: process.execPath, args: ['-e', 'setInterval(() => {}, 1000)'], workingDir: process.cwd(), ports: [] });
    await driver.startServer('w-kill');
    await driver.stopServer('w-kill');
    expect((await driver.getServerState('w-kill')).status).toBe('offline');
    expect(lines.some((l) => l.serverId === 'w-kill' && l.line.includes('beende den Prozess direkt'))).toBe(true);
    await driver.shutdown();
  }, 30_000);
});
