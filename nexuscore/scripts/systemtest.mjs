/**
 * Systemtest: zwei echte Core-Prozesse (Hauptsystem und Knoten ohne Oberflaeche) auf diesem Rechner, mit TLS dazwischen,
 * wenn openssl da ist. Braucht `npm run build`. Benutzt eigene Ports, eigene Datenordner im Temp-Verzeichnis und den
 * Mock-Treiber: nichts wird installiert, vorhandene Server und Daten bleiben unberuehrt.
 *
 *   npm run systemtest
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const core = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(os.tmpdir(), 'nx-system-'));
const processes = new Set();
const cores = [];
let proxy = null;
let steps = 0;
let failed = null;

const step = (text) => console.log(`  ✓ ${++steps}. ${text}`);
function check(condition, text) {
  if (!condition) throw new Error(`Fehlgeschlagen: ${text}`);
  step(text);
}

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

/** Ein Core-Prozess mit eigenem Datenordner; die Ausgabe wird fuer den Fehlerfall gesammelt. */
function startCore(name, port, extra = {}) {
  const token = `systemtest-${randomBytes(24).toString('hex')}`;
  const env = {
    ...process.env,
    NEXUSCORE_MODE: 'test',
    NEXUSCORE_RUNTIME: 'mock',
    NEXUSCORE_HOST: '127.0.0.1',
    NEXUSCORE_PORT: String(port),
    NEXUSCORE_DATA_DIR: path.join(work, name),
    NEXUSCORE_TOKEN: token,
    NEXUSCORE_UPDATE_CHECK: 'false',
    NEXUSCORE_FIREWALL_AUTO: 'false',
    ...extra,
  };
  const core_ = { name, port, token, env, log: '' };
  run(core_);
  cores.push(core_);
  return core_;
}
function run(c) {
  const child = spawn(process.execPath, ['dist/index.js'], { cwd: core, env: c.env, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (c.log += d));
  c.child = child;
  processes.add(child);
}
async function stop(c) {
  if (c.child.exitCode === null && c.child.signalCode === null) {
    const gone = new Promise((resolve) => c.child.once('exit', resolve));
    c.child.kill();
    await gone;
  }
  processes.delete(c.child);
}

async function call(c, method, url, body) {
  const res = await fetch(`http://127.0.0.1:${c.port}${url}`, {
    method,
    headers: { authorization: `Bearer ${c.token}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10_000),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function until(what, probe, ms = 20_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await probe().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`Zeitueberschreitung: ${what}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

function findOpenssl() {
  const candidates = ['openssl', 'C:/Program Files/Git/usr/bin/openssl.exe', 'C:/Program Files/Git/mingw64/bin/openssl.exe'];
  return candidates.find((c) => spawnSync(c, ['version'], { stdio: 'ignore' }).status === 0) ?? null;
}

/** TLS vor dem Hauptsystem, mit selbst erzeugtem Zertifikat. */
async function startTls(openssl, targetPort) {
  const key = path.join(work, 'tls.key');
  const cert = path.join(work, 'tls.crt');
  const made = spawnSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', key, '-out', cert], { encoding: 'utf8' });
  if (made.status !== 0) throw new Error(`openssl: ${made.stderr}`);
  const port = await freePort();
  const server = tls.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (socket) => {
    const upstream = net.connect(targetPort, '127.0.0.1');
    socket.pipe(upstream).pipe(socket);
    socket.on('error', () => upstream.destroy());
    upstream.on('error', () => socket.destroy());
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return { server, cert, address: `https://127.0.0.1:${port}` };
}

async function main() {
  if (!existsSync(path.join(core, 'dist/index.js'))) throw new Error('dist/index.js fehlt - erst `npm run build`.');

  const master = startCore('master', await freePort());
  await until('Hauptsystem startet', async () => (await call(master, 'GET', '/core/v1/info')).status === 200);
  step('Hauptsystem gestartet');

  const openssl = findOpenssl();
  let address = `http://127.0.0.1:${master.port}`;
  const trust = {};
  if (openssl) {
    proxy = await startTls(openssl, master.port);
    address = proxy.address;
    trust.NODE_EXTRA_CA_CERTS = proxy.cert;
    step('TLS vor dem Hauptsystem (selbst erzeugtes Zertifikat)');
  } else {
    console.log('  – openssl nicht gefunden: der Knoten verbindet sich ohne TLS');
  }

  const invite = await call(master, 'POST', '/api/v1/admin/cluster/invites', { name: 'systemtest-knoten' });
  check(invite.status === 200 || invite.status === 201, 'Einladung erzeugt');
  const code = invite.body.invite.code;

  const node = startCore('node', await freePort(), {
    ...trust,
    NEXUSCORE_ROLE: 'node',
    NEXUSCORE_CLUSTER_URL: address,
    NEXUSCORE_CLUSTER_CODE: code,
    NEXUSCORE_CLUSTER_EGGS: '*',
    NEXUSCORE_CLUSTER_MAX_RAM_MB: '2048',
    NEXUSCORE_CLUSTER_MAX_CPU: '200',
  });
  const nodes = async () => (await call(master, 'GET', '/api/v1/admin/cluster/nodes')).body.nodes;
  const online = await until('Knoten verbindet sich', async () => (await nodes()).find((n) => n.online));
  step(`Knoten beigetreten und verbunden${openssl ? ' (über TLS)' : ''}`);

  const linked = await call(master, 'POST', '/api/v1/admin/hosts/tunnel', { name: 'Knoten', nodeId: online.nodeId });
  check(linked.status < 300, 'Knoten als Host eingetragen');
  const hostId = linked.body.host.id;
  const servers = `/api/v1/admin/hosts/${hostId}/servers`;

  const eggs = (await call(master, 'GET', '/api/v1/eggs')).body.eggs;
  const eggId = eggs.find((e) => e.name === 'Minecraft Paper')?.id ?? eggs[0].id;
  const tooBig = await call(master, 'POST', servers, { name: 'zu-gross', eggId, ramMb: 4096 });
  check(tooBig.status >= 400 && /Grenze/.test(tooBig.body.message), 'Zu viel Arbeitsspeicher lehnt der Knoten mit Begründung ab');

  const made = await call(master, 'POST', servers, { name: 'probe', eggId, ramMb: 1024, cpuPercent: 100 });
  check(made.status === 201, 'Server auf dem Knoten angelegt');
  const serverId = made.body.server.id;
  const state = async () => (await call(master, 'GET', servers)).body.servers.find((s) => s.id === serverId)?.status;

  check((await call(master, 'POST', `${servers}/${serverId}/power`, { action: 'start' })).status === 200, 'Start angenommen');
  await until('Server läuft', async () => (await state()) === 'running');
  step('Server läuft');

  // Konsole ueber den Tunnel: Ausgabe empfangen, Befehl schicken, Echo sehen
  const socket = new WebSocket(`ws://127.0.0.1:${master.port}${servers}/${serverId}/console`, { headers: { authorization: `Bearer ${master.token}` } });
  let received = '';
  socket.on('message', (d) => (received += d));
  socket.on('error', () => {});
  await until('Konsole liefert Zeilen', async () => received.includes('"log"'));
  step('Konsole liefert Ausgabe');
  socket.send(JSON.stringify({ type: 'command', data: 'hallo-knoten' }));
  await until('Befehl kommt an', async () => received.includes('hallo-knoten'));
  step('Befehl kommt am Server an');
  socket.close();

  check((await call(master, 'DELETE', `${servers}/${serverId}`)).status >= 400, 'Laufender Server lässt sich nicht löschen');
  await call(master, 'POST', `${servers}/${serverId}/power`, { action: 'stop' });
  await until('Server gestoppt', async () => (await state()) === 'offline');
  step('Server gestoppt');

  await stop(node);
  await until('Hauptsystem bemerkt den Ausfall', async () => (await nodes()).every((n) => !n.online));
  step('Ausfall des Knotens bemerkt');
  const report = await call(master, 'GET', '/api/v1/admin/core-check');
  check(report.body.checks.some((c) => !c.ok && c.name.startsWith('Knoten ')), 'Selbstprüfung nennt den ausgefallenen Knoten');

  // Neustart ohne Einladung: der Knoten kennt sein Token
  delete node.env.NEXUSCORE_CLUSTER_URL;
  delete node.env.NEXUSCORE_CLUSTER_CODE;
  run(node);
  await until('Knoten kommt zurück', async () => (await nodes()).find((n) => n.online));
  step('Knoten nach Neustart von selbst verbunden');

  check((await call(master, 'DELETE', `${servers}/${serverId}`)).status === 200, 'Server vom Hauptsystem aus gelöscht');
  const left = (await call(node, 'GET', '/core/v1/servers')).body.servers.map((s) => s.id);
  check(!left.includes(serverId), 'Auf dem Knoten ist er weg');
  const seen = (await call(master, 'GET', servers)).body.servers.map((s) => s.id);
  check(left.length > 0 && seen.length === 0, 'Die eigenen Server des Knotens sieht das Hauptsystem nicht');

  const nodeCheck = await call(node, 'GET', '/core/v1/self-check');
  check(nodeCheck.body.checks.some((c) => c.name === 'Cluster-Verbindung' && c.ok), 'Selbstprüfung des Knotens: verbunden');

  check((await call(master, 'DELETE', `/api/v1/admin/cluster/nodes/${online.nodeId}`)).status === 200, 'Zugang widerrufen');
  await until('Knoten erfährt den Widerruf', async () => (await call(node, 'GET', '/core/v1/cluster/membership')).body.membership?.state === 'revoked');
  step('Knoten zeigt „widerrufen“');

  check(!(master.log + node.log).includes(code), 'Einladungscode steht in keinem Protokoll');
}

console.log('Systemtest NexusCore');
try {
  await main();
} catch (err) {
  failed = err;
} finally {
  for (const child of processes) child.kill();
  proxy?.server.close();
  await new Promise((r) => setTimeout(r, 500));
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    console.log(`  – Temp-Ordner blieb liegen: ${work}`);
  }
}
if (failed) {
  console.error(`\n✗ ${failed.message}`);
  for (const c of cores) console.error(`\n--- Ausgabe ${c.name} (Ende) ---\n${c.log.slice(-3000)}`);
  process.exit(1);
}
console.log(`\nAlle ${steps} Schritte erfolgreich.`);
process.exit(0);
