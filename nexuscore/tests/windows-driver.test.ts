import { describe, expect, it, vi } from 'vitest';
import { WindowsNativeDriver } from '../src/drivers/windows-native.js';

describe.skipIf(process.platform !== 'win32')('WindowsNativeDriver', () => {
  it('startet einen echten Prozess und liefert seine Ausgaben', async () => {
    const driver = new WindowsNativeDriver();
    await driver.initialize();

    const lines: string[] = [];
    driver.setLogSink((l) => lines.push(l.line));

    await driver.registerServer({
      id: 'w-1',
      name: 'Win',
      game: 'test',
      executable: process.execPath,
      args: ['-e', 'console.log("nexuscore-test"); setTimeout(() => {}, 30)'],
      workingDir: process.cwd(),
      ports: [{ name: 'game', hostPort: 25570, protocol: 'tcp' }],
    });

    const state = await driver.startServer('w-1');
    expect(state.status).toBe('running');
    expect(state.pid).toBeGreaterThan(0);

    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(lines.join('\n')).toContain('nexuscore-test');

    const stats = await driver.getServerStats('w-1');
    expect(stats.serverId).toBe('w-1');

    await driver.killServer('w-1');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect((await driver.getServerState('w-1')).status).toBe('offline');

    await driver.shutdown();
  });

  it('unterscheidet Absturz, sauberes Ende und gewollten Stopp', async () => {
    const driver = new WindowsNativeDriver();
    await driver.initialize();
    const lines: string[] = [];
    driver.setLogSink((l) => lines.push(l.line));
    const run = async (id: string, script: string): Promise<void> => {
      await driver.registerServer({ id, name: id, game: 'test', executable: process.execPath, args: ['-e', script], workingDir: process.cwd(), ports: [] });
      await driver.startServer(id);
    };
    const status = async (id: string) => (await driver.getServerState(id)).status;
    await run('absturz', 'process.exit(7)');
    await run('sauber', 'process.exit(0)');
    await run('dll', 'process.exit(0xc0000135 | 0)');
    await run('von-aussen', 'setInterval(() => {}, 1000)');
    await run('gestoppt', 'setInterval(() => {}, 1000)');
    process.kill((await driver.getServerState('von-aussen')).pid!, 'SIGKILL');
    await driver.stopServer('gestoppt');
    await vi.waitFor(async () => {
      for (const id of ['absturz', 'dll', 'von-aussen']) expect(await status(id), id).toBe('error');
      for (const id of ['sauber', 'gestoppt']) expect(await status(id), id).toBe('offline');
    }, 10_000);
    expect((await driver.getServerState('absturz')).exitCode).toBe(7);
    expect(lines.some((l) => l.includes('Visual C++'))).toBe(true);

    // Hart abbrechen und sofort neu starten: das spaete Ende des alten Prozesses darf den neuen nicht abmelden
    await run('neu', 'setInterval(() => {}, 1000)');
    await driver.killServer('neu');
    await driver.startServer('neu');
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(await status('neu')).toBe('running');
    await driver.shutdown();
    await vi.waitFor(async () => expect(await status('neu')).toBe('offline'), 5_000);
  }, 40_000);

  it('meldet einen fehlgeschlagenen Start als Fehler', async () => {
    const driver = new WindowsNativeDriver();
    await driver.initialize();

    await driver.registerServer({
      id: 'w-2',
      name: 'Fehlt',
      game: 'test',
      executable: 'C:\\gibt-es-nicht-12345.exe',
      args: [],
      workingDir: process.cwd(),
      ports: [],
    });

    await driver.startServer('w-2');
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect((await driver.getServerState('w-2')).status).toBe('error');

    await driver.shutdown();
  });
});
