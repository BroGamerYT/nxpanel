import os from 'node:os';
import { CORE_VERSION } from '../../version.js';
import { config } from '../../config/index.js';
import { describePlatform } from '../../platform/index.js';
import { canSeeServer } from '../authz.js';
import { CORE_FEATURES } from './api-constants.js';
import { listDocs } from '../../docs.js';
import { aboutData } from '../../about-data.js';
import { getSystemMetrics } from '../../system/monitor.js';
import { dirSizes, type DirSize } from '../../system/dir-size.js';
import { getServerMeta } from './settings.js';
import type { ApiContext } from './api-context.js';

/**
 * Überblick: Core-Info (about) und Dashboard.
 */
export function registerOverviewRoutes(ctx: ApiContext): void {
  const { server, driver, registry, account, firewall } = ctx;

  // 2. Info & Systemstatus
  // Bereiche der Oberflaeche, die der Core kann. Alles andere blendet die Oberflaeche aus,
  // statt "Nicht gefunden" zu zeigen. Kommt eine Funktion dazu, steht sie hier.
  server.get('/api/v1/about', async () => {
    return {
      name: 'NexusPanel Standalone (NexusCore)',
      version: CORE_VERSION,
      build: 'standalone-native',
      sftp: { enabled: config.sftpEnabled && account !== null, port: config.sftpPort },
      // Welches System, welche Treiber, was es hier gibt (Firewall, Dienst) - die Oberflaeche blendet Unmoegliches aus
      platform: describePlatform(config.runtime),
      standalone: true,
      features: CORE_FEATURES.filter((f) => f !== 'firewall' || firewall.available),
      // "Was ist neu", "Geplant" und "Entwickler-Log" aus den Markdown-Dateien der docs-Ordner
      ...(await aboutData()),
      // Hilfe-Seite: die Dokumente aus den docs-Ordnern
      docs: await listDocs(),
    };
  });

  server.get('/api/v1/dashboard', async (req) => {
    const actor = req.actor!;
    const configs = registry.list().filter((c) => canSeeServer(registry, c.id, actor));
    const visible = new Set(configs.map((c) => c.id));
    const states = (await driver.listServers()).filter((s) => visible.has(s.id));
    const runningCount = states.filter((s) => s.status === 'running').length;

    let totalRamMb = 0;
    const perServer: Record<string, { cpuPercent: number; memMb: number; rxRate: number; txRate: number }> = {};
    const diskUsed: Record<string, number> = {};

    // Alle laufenden Server gleichzeitig messen (je Messung dauert mit Docker 1-2 s)
    await Promise.all(
      states.map(async (s) => {
        if (s.status === 'running') {
          try {
            const stats = await driver.getServerStats(s.id);
            perServer[s.id] = {
              cpuPercent: stats.cpuPercent,
              memMb: stats.memoryMb,
              rxRate: 0,
              txRate: 0,
            };
            totalRamMb += stats.memoryMb;
          } catch {
            perServer[s.id] = { cpuPercent: 0, memMb: 0, rxRate: 0, txRate: 0 };
          }
        }
      }),
    );

    // Speicher: gemessen wird nebenher, noch nicht Gemessenes fehlt (die Oberflaeche zeigt dann nur die Zuteilung)
    const measured: DirSize[] = [];
    for (const c of configs) {
      const size = c.workingDir ? dirSizes.get(c.workingDir) : null;
      if (!size) continue;
      diskUsed[c.id] = size.mb;
      measured.push(size);
    }
    const gameDataMb = measured.reduce((acc, m) => acc + m.mb, 0);
    const diskAssignedMb = configs.reduce((acc, c) => acc + (getServerMeta(registry, c.id).diskMb ?? 10240), 0);
    const sys = await getSystemMetrics(registry.dir);
    const hostCores = os.cpus().length;

    return {
      totals: {
        servers: configs.length,
        running: runningCount,
        ramAssignedMb: configs.reduce((acc, c) => acc + (c.maxMemoryMb ?? 2048), 0),
        cpuAssignedPercent: configs.reduce((acc, c) => acc + (c.maxCpuPercent ?? 100), 0),
        diskAssignedMb,
        ramUsedMb: totalRamMb,
        cpuPercent: Object.values(perServer).reduce((acc, s) => acc + s.cpuPercent, 0),
        rxRate: 0,
        txRate: 0,
        diskUsedMb: gameDataMb,
      },
      perServer,
      diskUsed,
      // Die Daten des Rechners sind Sache der Verwalter
      host: actor.role === 'user' ? null : {
        hostname: os.hostname(),
        cpuModel: os.cpus()[0]?.model ?? 'Desktop Processor',
        cpuCores: hostCores,
        cpuPercent: sys.cpuUsagePercent,
        load: os.loadavg().map((n) => Math.round(n * 100) / 100),
        ramTotalMb: sys.totalMemoryMb,
        ramUsedMb: sys.usedMemoryMb,
        diskTotalMb: Math.round(sys.diskTotalGb * 1024),
        diskUsedMb: Math.round((sys.diskTotalGb - sys.diskFreeGb) * 1024),
        uptimeS: Math.round(os.uptime()),
        coreUptimeS: Math.round(process.uptime()),
        assigned: {
          ramMb: configs.reduce((acc, c) => acc + (c.maxMemoryMb ?? 2048), 0),
          cpuPercent: configs.length * 100,
          diskMb: diskAssignedMb,
          servers: configs.length,
        },
        storage: {
          gameDataMb,
          measuredAt: measured.length ? Math.min(...measured.map((m) => m.measuredAt)) : null,
          docker: null,
        },
      },
    };
  });
}
