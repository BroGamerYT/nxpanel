import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CORE_VERSION } from '../src/version.js';

const root = path.resolve(__dirname, '..');

describe('Versionsnummer', () => {
  it('src/version.ts und package.json nennen dieselbe Version', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };
    expect(pkg.version).toBe(CORE_VERSION);
  });

  it('der neueste Eintrag im Changelog gehört zur aktuellen Version', async () => {
    const { parseChangelog } = await import('../src/about-data.js');
    const md = fs.readFileSync(path.join(root, 'docs', 'CHANGELOG.md'), 'utf8');
    expect(parseChangelog(md)[0]?.version).toBe(CORE_VERSION);
  });

  it('die Oberfläche lässt sich als App installieren (Manifest, Symbole) und der Installer legt eine App-Verknüpfung an', () => {
    const web = path.resolve(root, '..', 'web');
    const manifest = JSON.parse(fs.readFileSync(path.join(web, 'public', 'manifest.webmanifest'), 'utf8')) as { display: string; start_url: string; icons: Array<{ src: string; sizes: string }> };
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['256x256', '512x512']));
    for (const icon of manifest.icons) expect(fs.existsSync(path.join(web, 'public', icon.src)), icon.src).toBe(true);
    expect(fs.readFileSync(path.join(web, 'index.html'), 'utf8')).toContain('rel="manifest"');
    const wxs = fs.readFileSync(path.join(root, 'deploy', 'windows', 'NexusCore.wxs'), 'utf8');
    expect(wxs).toContain('--app=http://127.0.0.1:8443');
    // Symbol auf dem Desktop und im Startmenue, eigenes Icon statt dem von Edge
    expect(wxs).toContain('NexusCoreDesktopShortcut');
    expect(wxs).toContain('ARPPRODUCTICON');
    expect(fs.statSync(path.join(root, 'deploy', 'windows', 'nexuscore.ico')).size).toBeGreaterThan(1000);
  });

  it('das Core-Release auf GitHub: Tag core-vX.Y.Z baut den MSI mit dem Bau-Skript', () => {
    const wf = fs.readFileSync(path.join(root, '..', '.github', 'workflows', 'core-release.yml'), 'utf8');
    expect(wf).toContain("- 'core-v*'");
    expect(wf).toContain('build-windows-package.ps1');
    expect(wf).toContain('NexusCore-Setup.msi');
    // Linux-Paket und Android-APK im selben Release; veroeffentlicht wird erst, wenn alle drei gebaut sind
    expect(wf).toContain('build-linux-package.sh');
    expect(wf).toContain('NexusCore-linux.tar.gz');
    expect(wf).toContain('NexusPanel-android.apk');
    expect(wf).toContain('needs: [windows-installer, linux-package, android-apk]');
    expect(wf.match(/softprops\/action-gh-release/g)).toHaveLength(1);
  });

  it('das Linux-Paket hat den Aufbau, den install-core.sh erwartet, und prueft sich selbst', () => {
    const script = fs.readFileSync(path.join(root, 'scripts', 'build-linux-package.sh'), 'utf8');
    expect(script).not.toContain('\r');
    for (const must of ['nexuscore-linux/nexuscore/dist/index.js', 'nexuscore-linux/web/dist/index.html', 'nexuscore-linux/docs/EGG-KATALOG.md', 'nexuscore-linux/nexuscore/deploy/linux/install-core.sh']) {
      expect(script).toContain(must);
    }
    const install = fs.readFileSync(path.join(root, 'deploy', 'linux', 'install-core.sh'), 'utf8');
    // Das Einrichtungsskript sucht diese Ordner relativ zu sich - das Paket muss sie genauso anlegen
    expect(install).toContain('$REPO_SRC/eggs');
    expect(install).toContain('$REPO_SRC/web/dist');
    expect(install).toContain('$REPO_SRC/docs/EGG-KATALOG.md');
    // Zeilenenden: LF erzwingen, sonst bricht das Skript auf Linux mit \r
    expect(fs.readFileSync(path.join(root, '..', '.gitattributes'), 'utf8')).toContain('nexuscore/scripts/*.sh text eol=lf');
  });

  it('die Sandbox-Startdatei liegt bei den Skripten', () => {
    const bat = fs.readFileSync(path.join(root, 'scripts', 'sandbox-test.bat'), 'utf8');
    expect(bat).toContain('WindowsSandbox.exe');
    expect(bat).toContain('NexusCore-Setup.msi');
    expect(fs.readFileSync(path.join(root, 'scripts', 'sandbox', 'start.cmd'), 'utf8')).toContain('/l*v');
  });

  it('der MSI-Bau nimmt die Version aus package.json statt einer festen Zahl', () => {
    const wxs = fs.readFileSync(path.join(root, 'deploy', 'windows', 'NexusCore.wxs'), 'utf8');
    expect(wxs).toContain('Version="$(CoreVersion)"');
    // Oberflaeche, Spielvorlagen und Doku muessen im Installer liegen - der Core sucht sie neben nexuscore.exe
    for (const dir of ['WebFolder', 'EggsFolder', 'DocsFolder']) expect(wxs).toContain(`Directory="${dir}"`);
    const script = fs.readFileSync(path.join(root, 'scripts', 'build-windows-package.ps1'), 'utf8');
    expect(script).toContain('-d CoreVersion=');
    // Ordner mit \ am Ende vor dem Anfuehrungszeichen verdoppeln, sonst zerlegt Windows die Befehlszeile des Dienstes falsch
    expect(wxs).toContain('--workdir &quot;[INSTALLFOLDER]\\&quot;');
    // Im gebuendelten Code (Node SEA) gibt es kein import.meta.url - ohne diesen Ersatz stuerzt die nexuscore.exe beim Start ab
    const bundle = fs.readFileSync(path.join(root, 'scripts', 'bundle-sea.mjs'), 'utf8');
    expect(bundle).toContain("'import.meta.url': '__IMPORT_META_URL'");
    // Das Bauskript nutzt das Bundle-Skript und prueft jeden Schritt (sonst entsteht still eine Exe ohne Core-Code)
    // Native Module (.node), die nur auf dem CI-Rechner gebaut werden, duerfen den Bau nicht abbrechen (sonst fehlt die ganze Exe)
    expect(bundle).toContain("external: ['*.node']");
    expect(script).toContain('scripts/bundle-sea.mjs');
    expect(script).toContain('Assert-Step');
    expect(script).toContain('Test-SeaExe');
    expect(fs.readFileSync(path.join(root, 'scripts', 'sea-shim.js'), 'utf8')).toContain('__IMPORT_META_URL');
  });
});
