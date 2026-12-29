import os from 'node:os';
import path from 'node:path';
import { config } from './config/index.js';
import { logger } from './logger.js';
import { MockDriver } from './drivers/mock-driver.js';
import { WindowsNativeDriver } from './drivers/windows-native.js';
import { DockerDriver } from './drivers/docker-driver.js';
import type { HostDriver } from './drivers/interface.js';
import { createCoreServer } from './http/server.js';
import { EventBus } from './protocol/events.js';
import { currentPairingPin, tokenFingerprint } from './protocol/security.js';
import { createMasterTunnel } from './tunnel/access.js';
import { limitsPolicy } from './tunnel/limits.js';
import { watchServiceStdin } from './system/service-mode.js';
import { ensureLocalToken, readLocalToken } from './system/local-token.js';
import { applyPendingRestore } from './backups/core-backup.js';
import { ServerRegistry, RegistryCorruptError } from './store/registry.js';
import { DatabaseCorruptError } from './store/database.js';
import type { ServerInstanceConfig } from './types.js';
import { getSystemMetrics } from './system/monitor.js';
import { assertRuntimeSupported } from './platform/index.js';

const STATE_POLL_MS = 2000;
const METRICS_PUSH_MS = 5000;

function pickDriver(): HostDriver {
  // Spiele direkt als Prozess gibt es nur unter Windows; Docker geht ueberall (siehe platform/index.ts)
  assertRuntimeSupported(config.runtime);
  if (config.runtime === 'windows-native') return new WindowsNativeDriver();
  if (config.runtime === 'docker') return new DockerDriver();
  return new MockDriver();
}

/**
 * Beobachtet die Instanzen und meldet Zustandswechsel.
 *
 * So werden auch Prozesse erfasst, die von ausserhalb beendet werden - ein
 * Gameserver, der sich selbst beendet, darf im Panel nicht als "laeuft"
 * stehen bleiben.
 */
function startStateWatcher(driver: HostDriver, bus: EventBus): NodeJS.Timeout {
  const known = new Map<string, string>();

  const timer = setInterval(() => {
    void (async () => {
      try {
        const states = await driver.listServers();
        for (const state of states) {
          const signature = `${state.status}:${state.pid ?? '-'}`;
          if (known.get(state.id) === signature) continue;
          known.set(state.id, signature);
          bus.emit({ type: 'state', serverId: state.id, state, ts: new Date().toISOString() });
        }
      } catch (err) {
        logger.error({ err }, 'Zustandsabfrage fehlgeschlagen');
      }
    })();
  }, STATE_POLL_MS);

  timer.unref();
  return timer;
}

async function main(): Promise<void> {
  logger.info(
    {
      runtime: config.runtime,
      mode: config.mode,
      platform: process.platform,
      host: config.host,
      port: config.port,
      dataDir: config.dataDir,
    },
    'NexusCore Host Daemon startet',
  );

  // Ohne Token aus der Umgebung (Windows-MSI) ein eigenes anlegen: sonst kein Cluster und keine Konsolenbefehle
  if (!config.token && !config.allowInsecureAuth) {
    try {
      config.token = ensureLocalToken(config.dataDir);
    } catch (err) {
      logger.warn({ err }, 'Eigenes Zugriffstoken konnte nicht sicher angelegt werden');
    }
  }

  const bus = new EventBus();
  const driver = pickDriver();
  await driver.initialize();

  // Konsolenausgaben des Treibers in den Event-Bus leiten.
  driver.setLogSink((line) => {
    bus.emit({ type: 'console', ...line });
  });

  // Eine vorgemerkte Wiederherstellung (Admin-Hub -> Core-Sicherung) einspielen, bevor die Datenbank geoeffnet wird
  let restored: { id: string; safety: string } | null = null;
  try {
    restored = await applyPendingRestore(config.dataDir);
    if (restored) logger.warn(restored, 'Sicherung wiederhergestellt');
  } catch (err) {
    logger.error({ err }, 'Wiederherstellung fehlgeschlagen - der Core startet mit dem bisherigen Stand');
  }

  // Registry oeffnen und gespeicherte Instanzen uebernehmen.
  const registry = await ServerRegistry.open(config.dataDir);
  if (restored) registry.audit('core.restored', null, 'core', { ...restored });
  // Grenzen fuer Speicher und CPU: nur auf Wunsch des Administrators (Admin -> Hosts), gilt ab dem naechsten Start
  if (driver instanceof WindowsNativeDriver) driver.setLimitsPolicy(limitsPolicy(registry));
  const interrupted = registry.failInterruptedTasks();
  if (interrupted > 0) {
    logger.warn({ interrupted }, 'Aufgaben vom letzten Lauf als unterbrochen markiert');
  }
  registry.audit('core.start', null, 'core', { runtime: config.runtime, mode: config.mode });
  for (const server of registry.list()) {
    // Nicht fertig installierte Instanzen kann der Treiber nicht starten. Eine
    // Installation, die beim letzten Lauf mittendrin war, gilt als fehlgeschlagen.
    if (server.install && server.install.state !== 'done') {
      if (server.install.state === 'installing') {
        await registry.update({
          ...server,
          install: { ...server.install, state: 'failed', error: 'Durch Neustart des Cores unterbrochen' },
        });
        logger.warn({ serverId: server.id }, 'Installation war unterbrochen - bitte neu installieren');
      }
      continue;
    }
    try {
      await driver.registerServer(server);
      logger.info({ serverId: server.id }, 'Instanz aus Registry uebernommen');
    } catch (err) {
      logger.error({ err, serverId: server.id }, 'Instanz konnte nicht uebernommen werden');
    }
  }

  // Im ausdruecklich gesetzten Testmodus gibt es immer eine Beispiel-Instanz, damit /core/v1/servers
  // nicht leer ist und der Smoke-Test etwas zum Starten hat.
  // Nicht schon beim Standardwert: die Windows-Installation setzt keinen Modus und bekaeme sonst einen Demo-Server
  if (process.env.NEXUSCORE_MODE === 'test' && !registry.get('test-minecraft-01')) {
    // Ein Objekt fuer Treiber und Registry - frueher wurden zwei getrennt
    // aufgebaute Kopien registriert.
    const testInstance: ServerInstanceConfig = {
      id: 'test-minecraft-01',
      name: 'Test Minecraft Server (Local)',
      game: 'minecraft',
      executable: process.execPath,
      args: ['-e', 'console.log("NexusCore Testserver laeuft."); setInterval(() => {}, 1000)'],
      workingDir: process.cwd(),
      ports: [{ name: 'game', hostPort: 25565, protocol: 'tcp' }],
    };
    await registry.add(testInstance);
    await driver.registerServer(testInstance);
  }

  // Tunnel. Jeder Core ausser im Knoten-Modus nimmt eingeladene Knoten an (ohne Einladung kommt niemand hinein);
  // jeder Core kann selbst einem Cluster beitreten.
  const master = config.role === 'node'
    ? undefined
    : createMasterTunnel(registry, { onChange: (e) => logger.info({ nodeId: e.nodeId }, e.type === 'connected' ? 'Knoten verbunden' : 'Knoten getrennt') });
  const server = await createCoreServer(driver, bus, registry, master ? { tunnel: master.hub, nodeAccess: master.access } : {});
  const address = await server.listen({ port: config.port, host: config.host });

  server.cluster.start();
  // Rechner ohne Oberflaeche (Knoten-Modus): Beitritt ueber die Umgebung, nur solange er noch nicht Mitglied ist
  if (config.clusterUrl && config.clusterCode && !server.cluster.status().joined) {
    try {
      await server.cluster.join({ address: config.clusterUrl, code: config.clusterCode, limits: config.clusterLimits });
      logger.info('Cluster beigetreten - NEXUSCORE_CLUSTER_CODE kann entfernt werden');
    } catch (err) {
      logger.error({ reason: err instanceof Error ? err.message : String(err) }, 'Beitritt zum Cluster fehlgeschlagen');
    }
  }

  const stateTimer = startStateWatcher(driver, bus);
  const metricsTimer = setInterval(() => {
    void (async () => {
      try {
        const metrics = await getSystemMetrics(config.dataDir);
        bus.emit({ type: 'metrics', metrics, ts: new Date().toISOString() });
      } catch (err) {
        logger.error({ err }, 'Metriken konnten nicht gelesen werden');
      }
    })();
  }, METRICS_PUSH_MS);
  metricsTimer.unref();

  logger.info(
    {
      url: address,
      pin: currentPairingPin(),
      tokenFingerprint: tokenFingerprint(),
      host: os.hostname(),
    },
    'NexusCore laeuft',
  );

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'NexusCore wird beendet');

    clearInterval(stateTimer);
    clearInterval(metricsTimer);
    server.cluster.stop();

    try {
      await server.close();
      await driver.shutdown();
      registry.audit('core.stop', null, 'core', { signal });
      registry.close();
    } catch (err) {
      logger.error({ err }, 'Fehler beim Beenden');
    }

    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  // Als Windows-Dienst beendet die Huelle den Core ueber das Stdin-Rohr (siehe system/service-mode.ts)
  if (process.env.NEXUSCORE_SERVICE === '1') watchServiceStdin(process.stdin, () => void shutdown('SERVICE_STOP'));
}

const repairCommand = process.argv[2];
// Konsolenbefehle brauchen dasselbe Token wie der laufende Core; die .exe findet es auch ausserhalb ihres Ordners
if (repairCommand && !config.token) {
  config.token = readLocalToken([config.dataDir, path.join(path.dirname(process.execPath), 'data')], (file) => console.error(`Kein Zugriff auf ${file}: bitte das Terminal als Administrator öffnen.`));
}
if (repairCommand === 'backups' || repairCommand === 'restore') {
  void import('./cli-repair.js').then(async (m) => process.exit(await m.runRepairCli(repairCommand, process.argv[3])));
} else if (repairCommand === 'notaus') {
  void import('./cli-panic.js').then(async (m) => process.exit(await m.runPanicCli(process.argv.slice(3))));
} else if (repairCommand === 'firewall-entfernen') {
  void import('./cli-firewall.js').then(async (m) => process.exit(await m.runFirewallCli()));
} else if (repairCommand === 'freigabe') {
  void import('./cli-share.js').then(async (m) => process.exit(await m.runShareCli(process.argv.slice(3))));
} else if (['einladen', 'koppeln', 'entkoppeln', 'cluster'].includes(repairCommand ?? '')) {
  void import('./cli-cluster.js').then(async (m) => process.exit(await m.runClusterCli(repairCommand!, process.argv.slice(3))));
} else if (['list', 'servers', 'status', 'start', 'stop', 'restart', 'kill', 'delete'].includes(repairCommand ?? '') || (repairCommand === 'update' && process.argv[3])) {
  void import('./cli-servers.js').then(async (m) => process.exit(await m.runServerCli(repairCommand!, process.argv.slice(3))));
} else if (repairCommand === 'version' || repairCommand === 'update') {
  void import('./cli-update.js').then(async (m) => process.exit(await m.runUpdateCli(repairCommand)));
} else if (repairCommand === 'reset-password') {
  void import('./password-reset.js').then(async (m) => {
    try {
      const args = process.argv.slice(3);
      const done = await m.requestPasswordReset(config.dataDir, args.find((a) => !a.startsWith('--')), config.adminUser, args.includes('--2fa-aus'));
      console.log(`\nNeues Passwort fuer "${done.username}": ${done.password}\n`);
      console.log('Laeuft der Core, gilt es in wenigen Sekunden, sonst ab dem naechsten Start.');
      if (config.adminPassword) console.log('Achtung: NEXUSCORE_ADMIN_PASSWORD ist gesetzt und ueberschreibt es beim naechsten Start.');
      process.exit(0);
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });
} else main().catch((err) => {
  if (err instanceof RegistryCorruptError || err instanceof DatabaseCorruptError) {
    // Laut und eindeutig: hier geht es um die Liste aller Server.
    console.error(`\n  ${err.message}\n  Reparatur: Dienst beenden, dann 'nexuscore backups' und 'nexuscore restore latest' - oder im Admin-Hub eine Sicherung zurückspielen.\n`);
  }
  logger.error({ err }, 'NexusCore konnte nicht starten');
  process.exit(1);
});
