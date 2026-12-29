/**
 * Durchgespieltes Update ohne echte Installation: alles laeuft wie im Betrieb (Release abfragen, laden, Pruefsumme,
 * Sicherung, Start des Installers), nur GitHub und der Installer selbst sind Attrappen.
 *  - Windows: die echte Aufgabe im Aufgabenplaner, unter einem Ordner mit Leerzeichen wie `C:\Program Files`.
 *  - Linux: das echte apply-update.sh mit Ordnern in einem Wegwerf-Verzeichnis.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { ASSET_NAME, CoreUpdater, createWindowsRunner } from '../src/update/core-update.js';

const run = promisify(execFile);
const REPO = 'BroGamerYT/nxpanel';
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const TASK = `NexusCoreUpdateSimulation${process.pid}`;

let base: string;
beforeEach(async () => {
  base = await fs.mkdtemp(path.join(os.tmpdir(), 'nx sim '));
});
afterEach(async () => {
  if (process.platform === 'win32') await run('schtasks.exe', ['/Delete', '/TN', TASK, '/F']).catch(() => {});
  await fs.rm(base, { recursive: true, force: true });
});

const until = async (done: () => boolean, ms: number): Promise<boolean> => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if (done()) return true;
  return false;
};

describe.skipIf(process.platform !== 'win32')('simuliertes Update unter Windows', () => {
  it('laedt, prueft, sichert und startet den Installer wirklich ueber den Aufgabenplaner', async () => {
    const msi = Buffer.from('kein-echter-installer'.repeat(100));
    const called = path.join(base, 'aufgerufen.txt');
    const fake = path.join(base, 'fake msiexec.cmd');
    await fs.writeFile(fake, `@echo off\r\necho %*> "${called}"\r\n`);
    await fs.writeFile(path.join(base, 'nexuscore.exe'), 'x');
    await fs.writeFile(path.join(base, 'nxsvc.exe'), 'x');
    const release = {
      tag_name: 'core-v9.9.9', name: 'x', body: '', draft: false, published_at: '2026-01-01T00:00:00Z', html_url: '',
      assets: [{ name: ASSET_NAME, size: msi.length, digest: `sha256:${sha(msi)}`, browser_download_url: `https://github.com/${REPO}/releases/download/core-v9.9.9/${ASSET_NAME}` }],
    };
    const order: string[] = [];
    const updater = new CoreUpdater({
      repo: REPO,
      dir: path.join(base, 'updates'),
      platform: 'windows',
      execPath: path.join(base, 'nexuscore.exe'),
      currentVersion: '0.3.7',
      fetchImpl: async (url) => (url.includes('/releases?') ? new Response(JSON.stringify([release])) : new Response(msi)),
      beforeInstall: async () => void order.push('sicherung'),
      runner: createWindowsRunner({ task: TASK, msiexec: `call "${fake}"`, asSystem: false }),
    });

    await expect(updater.install()).resolves.toEqual({ version: '9.9.9' });
    expect(await until(() => existsSync(called) && readFileSync(called, 'utf8').includes('.msi'), 20_000), 'der Installer wurde nie gestartet').toBe(true);
    expect(order).toEqual(['sicherung']);
    const args = readFileSync(called, 'utf8');
    expect(args).toContain(`/i "${path.join(base, 'updates', 'NexusCore-9.9.9.msi')}"`);
    expect(args).toContain('/qn /norestart');
  }, 60_000);
});

describe.skipIf(process.platform !== 'linux')('simuliertes Update unter Linux (apply-update.sh)', () => {
  const script = readFileSync(path.resolve('deploy/linux/apply-update.sh'), 'utf8');

  async function simulate(opts: { badChecksum?: boolean; installFails?: boolean; silent?: boolean } = {}) {
    const at = (...p: string[]): string => path.join(base, ...p);
    for (const d of ['bin', 'data/updates', 'app', 'pkg/nexuscore-linux/nexuscore/deploy/linux']) await fs.mkdir(at(d), { recursive: true });
    await fs.writeFile(at('app/package.json'), JSON.stringify({ version: '0.3.7' }));
    await fs.writeFile(at('env'), `NEXUSCORE_DATA_DIR=${at('data')}\nNEXUSCORE_PORT=1\n`);
    await fs.writeFile(at('data/updates/request'), 'core-v9.9.9\n');
    await fs.writeFile(at('pkg/nexuscore-linux/VERSION'), '9.9.9');
    await fs.writeFile(at('pkg/nexuscore-linux/nexuscore/deploy/linux/install-core.sh'), `echo '{"version":"9.9.9"}' > "${at('app/package.json')}"\n${opts.installFails ? 'exit 1\n' : ''}`);
    await run('tar', ['-czf', at('paket.tgz'), '-C', at('pkg'), 'nexuscore-linux']);
    const digest = opts.badChecksum ? '0'.repeat(64) : sha(await fs.readFile(at('paket.tgz')));
    const url = `https://github.com/${REPO}/releases/download/core-v9.9.9/NexusCore-linux.tar.gz`;
    await fs.writeFile(at('release.json'), JSON.stringify({ assets: [{ name: 'NexusCore-linux.tar.gz', browser_download_url: url, digest: `sha256:${digest}` }] }));
    // Attrappen: curl liefert Release, Paket und die Antwort des Cores; systemctl merkt sich nur den Aufruf
    const curl = `#!/usr/bin/env bash\nout=""; url=""\nwhile [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift ;; http*) url="$1" ;; esac; shift; done\ncase "$url" in\n  https://api.github.com/*) cp "${at('release.json')}" "$out" ;;\n  https://github.com/*) cp "${at('paket.tgz')}" "$out" ;;\n  *) ${opts.silent ? 'exit 7' : 'echo \'{"version":"9.9.9"}\''} ;;\nesac\n`;
    await fs.writeFile(at('bin/curl'), curl, { mode: 0o755 });
    await fs.writeFile(at('bin/systemctl'), `#!/usr/bin/env bash\necho "$*" >> "${at('systemctl.log')}"\n`, { mode: 0o755 });
    // Dasselbe Skript wie im Betrieb, nur mit anderen Ordnern und kuerzerer Wartezeit
    const patched = script
      .replace('ENV_FILE=/etc/nexuscore/nexuscore.env', `ENV_FILE='${at('env')}'`)
      .replace('APP_DIR=/opt/nexuscore', `APP_DIR='${at('app')}'`)
      .replace('RUN_DIR=/run/nexuscore-update', `RUN_DIR='${at('run')}'`)
      .replace('LOG_DIR=/var/log/nexuscore-update', `LOG_DIR='${at('log')}'`)
      .replace('seq 1 30', 'seq 1 2');
    expect(patched).not.toMatch(/=\/(etc|opt|run|var\/log)\//);
    await fs.writeFile(at('apply.sh'), patched);
    await run('bash', [at('apply.sh')], { env: { ...process.env, PATH: `${at('bin')}:${process.env.PATH}` } }).catch(() => {});
    return {
      result: readFileSync(at('run/result'), 'utf8'),
      installed: (JSON.parse(readFileSync(at('app/package.json'), 'utf8')) as { version: string }).version,
    };
  }

  it('spielt das Paket ein', async () => {
    const r = await simulate();
    expect(r.result).toBe('ok\n9.9.9\n');
    expect(r.installed).toBe('9.9.9');
  }, 60_000);

  it('falsche Pruefsumme: nichts wird installiert', async () => {
    const r = await simulate({ badChecksum: true });
    expect(r.result).toContain('failed');
    expect(r.installed).toBe('0.3.7');
  }, 60_000);

  it('Installation scheitert: der alte Stand kommt zurueck', async () => {
    const r = await simulate({ installFails: true });
    expect(r.result).toContain('läuft wieder');
    expect(r.installed).toBe('0.3.7');
  }, 60_000);

  it('neue Version antwortet nicht: der alte Stand kommt zurueck', async () => {
    const r = await simulate({ silent: true });
    expect(r.result).toContain('antwortet nicht');
    expect(r.installed).toBe('0.3.7');
  }, 60_000);
});
