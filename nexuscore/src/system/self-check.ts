import { existsSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { logger } from '../logger.js';
import { resolveInstanceDir } from '../files/instance-dir.js';
import type { ServerRegistry } from '../store/registry.js';
import type { ClusterStatus } from '../tunnel/membership.js';

/**
 * Selbstpruefung des Cores: laeuft nach dem Start, einmal am Tag und auf Knopfdruck. Sie liest nur - sie startet,
 * stoppt und repariert nichts. Gemeldet (Aktivitaeten, Discord) werden nur Probleme, die beim letzten Lauf noch nicht da waren.
 */

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
  /** Was zu tun ist, wenn es nicht in Ordnung ist. */
  fix?: string;
  /** Nur ein Hinweis: wird angezeigt, aber nicht gemeldet. */
  hint?: boolean;
}

export interface SelfCheckReport {
  ok: boolean;
  checks: CheckResult[];
  at: string;
}

/** Eine Pruefgruppe: liefert null, ein oder mehrere Ergebnisse. */
export interface Probe {
  name: string;
  run(): Promise<CheckResult | CheckResult[] | null>;
}

const LAST = 'selfcheck.problems';
const DAY_MS = 24 * 60 * 60 * 1000;
const PROBE_TIMEOUT_MS = 20_000;
const START_DELAY_MS = 2 * 60 * 1000;

export class SelfCheck {
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly o: {
      registry: ServerRegistry;
      probes: Probe[];
      /** Meldet neue Probleme (Discord). */
      notify?: (problems: CheckResult[]) => Promise<unknown>;
      timeoutMs?: number;
    },
  ) {}

  /** Alle Pruefungen; eine, die haengt oder wirft, ist selbst ein Problem und haelt die anderen nicht auf. */
  async run(): Promise<SelfCheckReport> {
    const results = await Promise.all(this.o.probes.map((p) => this.guarded(p)));
    const checks = results.flat();
    return { ok: checks.every((c) => c.ok), checks, at: new Date().toISOString() };
  }

  private async guarded(probe: Probe): Promise<CheckResult[]> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('keine Antwort')), this.o.timeoutMs ?? PROBE_TIMEOUT_MS);
      });
      const result = await Promise.race([probe.run(), timeout]);
      return result === null ? [] : Array.isArray(result) ? result : [result];
    } catch (err) {
      return [{ name: probe.name, ok: false, detail: `Die Prüfung ist fehlgeschlagen: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}` }];
    } finally {
      clearTimeout(timer);
    }
  }

  /** Lauf im Hintergrund: meldet nur, was beim letzten Mal noch nicht schief war. */
  async runAndReport(): Promise<SelfCheckReport> {
    const report = await this.run();
    const problems = report.checks.filter((c) => !c.ok && !c.hint);
    const known = new Set(this.o.registry.getSetting<string[]>(LAST) ?? []);
    const fresh = problems.filter((c) => !known.has(c.name));
    this.o.registry.setSetting(LAST, problems.map((c) => c.name));
    for (const c of fresh) {
      this.o.registry.audit('core.selfcheck_problem', null, 'standalone', { check: c.name, detail: c.detail.slice(0, 300) });
      logger.warn({ check: c.name, detail: c.detail }, 'Selbstpruefung: neues Problem');
    }
    if (fresh.length > 0) await this.o.notify?.(fresh);
    return report;
  }

  start(): void {
    if (this.timers.length > 0) return;
    const tick = (): void => void this.runAndReport().catch((err: unknown) => logger.warn({ err }, 'Selbstpruefung fehlgeschlagen'));
    this.timers = [setTimeout(tick, START_DELAY_MS), setInterval(tick, DAY_MS)];
    for (const t of this.timers) t.unref();
  }

  stop(): void {
    for (const t of this.timers.splice(0)) clearTimeout(t);
  }
}

// ------------------------------------------------------------------ Pruefungen

const GB = 1024 ** 3;

export function diskProbe(dir: string, read: (d: string) => Promise<{ bavail: number; blocks: number; bsize: number }> = statfs): Probe {
  return {
    name: 'Speicherplatz',
    async run() {
      const s = await read(dir);
      const free = s.bavail * s.bsize;
      const total = s.blocks * s.bsize;
      const detail = `${(free / GB).toFixed(1)} GB frei von ${(total / GB).toFixed(0)} GB.`;
      // Unter 5 GB scheitern Installationen und Backups; auf kleinen Platten zaehlt der Anteil
      return free < Math.min(5 * GB, total * 0.1)
        ? { name: 'Speicherplatz', ok: false, detail, fix: 'Alte Backups oder nicht mehr gebrauchte Server löschen, oder die Platte vergrößern.' }
        : { name: 'Speicherplatz', ok: true, detail };
    },
  };
}

export function driverProbe(driver: { name: string; listServers(): Promise<unknown[]>; hasJobHelper?: boolean }): Probe {
  return {
    name: 'Treiber',
    async run() {
      const out: CheckResult[] = [];
      try {
        const n = (await driver.listServers()).length;
        out.push({ name: 'Treiber', ok: true, detail: `${driver.name}: erreichbar, ${n} Server.` });
      } catch (err) {
        out.push({ name: 'Treiber', ok: false, detail: `${driver.name} antwortet nicht: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}`, fix: driver.name === 'docker' ? 'Prüfen, ob Docker läuft.' : 'Den Core neu starten.' });
      }
      if (driver.name === 'windows-native' && driver.hasJobHelper === false) {
        out.push({ name: 'Grenzen für Server', ok: false, detail: 'nxjob.exe fehlt: Arbeitsspeicher und CPU werden nicht begrenzt.', fix: 'Installation reparieren: den Installer erneut starten und „Reparieren“ wählen.' });
      }
      return out;
    },
  };
}

export function secretsProbe(registry: ServerRegistry, status: (name: string) => string): Probe {
  return {
    name: 'Gespeicherte Passwörter',
    async run() {
      const names = registry.settingKeys('secret.').map((k) => k.slice('secret.'.length));
      const broken = names.filter((n) => status(n) === 'unreadable');
      return broken.length === 0
        ? { name: 'Gespeicherte Passwörter', ok: true, detail: `${names.length} gespeichert, alle lesbar.` }
        : {
            name: 'Gespeicherte Passwörter',
            ok: false,
            detail: `${broken.length} von ${names.length} sind nicht lesbar (Schlüssel geändert oder Datei beschädigt).`,
            fix: 'Die Zugangsdaten neu eintragen (Speicherziele, Steam-Konten) oder eine Sicherung zurückspielen.',
          };
    },
  };
}

export function serversProbe(registry: ServerRegistry): Probe {
  return {
    name: 'Server',
    async run() {
      const out: CheckResult[] = [];
      const servers = registry.list().filter((c) => !c.id.startsWith('selftest-'));
      for (const c of servers) {
        if (c.install?.state === 'failed') {
          out.push({ name: `Installation ${c.name}`, ok: false, detail: 'Die Installation ist fehlgeschlagen.', fix: 'Am Server die Installation erneut starten; das Protokoll zeigt den Grund.' });
          continue;
        }
        if (c.install?.state === 'done') {
          const dir = await resolveInstanceDir(registry, c);
          if (!dir || !existsSync(dir)) out.push({ name: `Ordner ${c.name}`, ok: false, detail: 'Der Server-Ordner fehlt.', fix: 'Ein Backup zurückspielen oder den Server neu installieren.' });
        }
        const last = registry.listBackups(c.id)[0];
        if (last?.status === 'failed') out.push({ name: `Backup ${c.name}`, ok: false, detail: `Das letzte Backup ist fehlgeschlagen: ${(last.error ?? '').slice(0, 200)}`, fix: 'Speicherplatz und Speicherziel prüfen, dann erneut sichern.' });
        const failedCopies = registry.copiesOfServer(c.id).filter((copy) => copy.status === 'failed');
        if (failedCopies.length > 0) out.push({ name: `Externe Kopie ${c.name}`, ok: false, detail: `${failedCopies.length} Kopie(n) auf externe Speicher sind fehlgeschlagen.`, fix: 'Speicherziel testen und die Kopie beim Backup erneut anstoßen.' });
      }
      if (out.length === 0) out.push({ name: 'Server', ok: true, detail: `${servers.length} Server, Installationen und letzte Backups ohne Befund.` });
      return out;
    },
  };
}

export function sitesProbe(status: () => { wanted: boolean; listening: boolean; error: string | null; port: number }): Probe {
  return {
    name: 'Webseiten',
    async run() {
      const s = status();
      if (!s.wanted) return null;
      return s.listening
        ? { name: 'Webseiten', ok: true, detail: `Werden auf Port ${s.port} ausgeliefert.` }
        : { name: 'Webseiten', ok: false, detail: s.error ?? 'Der Webserver läuft nicht.', fix: 'Unter Admin → Webseiten einen freien Port wählen.' };
    },
  };
}

/** Nur die globalen Ziele (von Administratoren angelegt): die Pruefung verbindet sich nirgends hin, wo es nicht ohnehin hinsichert. */
export function storageProbe(targets: { list(serverId: null): Array<{ id: string; name: string }>; test(id: string, o: { allowPrivate: boolean }): Promise<{ ok: boolean; message: string }> }): Probe {
  return {
    name: 'Speicherziele',
    async run() {
      return Promise.all(
        targets.list(null).map(async (t): Promise<CheckResult> => {
          const name = `Speicherziel ${t.name}`;
          const result = await targets.test(t.id, { allowPrivate: true }).catch((err: unknown) => ({ ok: false, message: err instanceof Error ? err.message : String(err) }));
          return result.ok
            ? { name, ok: true, detail: 'Erreichbar und beschreibbar.' }
            : { name, ok: false, detail: result.message.slice(0, 200), fix: 'Ist das Gerät eingeschaltet und im Netz? Zugangsdaten unter Speicherziele prüfen.' };
        }),
      );
    },
  };
}

export function clusterProbe(deps: {
  status(): ClusterStatus;
  limits(): { eggs: '*' | string[]; maxRamMb: number; maxCpuPercent: number };
  canEnforce(): boolean;
  nodes?: (() => Array<{ name: string; online: boolean }>) | undefined;
}): Probe {
  return {
    name: 'Cluster',
    async run() {
      const out: CheckResult[] = [];
      const s = deps.status();
      if (s.joined) {
        out.push(
          s.state === 'online'
            ? { name: 'Cluster-Verbindung', ok: true, detail: 'Mit dem Hauptsystem verbunden.' }
            : { name: 'Cluster-Verbindung', ok: false, detail: `Nicht verbunden${s.detail ? `: ${s.detail}` : ''}.`, fix: 'Internetverbindung und Adresse des Hauptsystems prüfen; wurde der Zugang widerrufen, neu einladen lassen.' },
        );
        const l = deps.limits();
        if (!deps.canEnforce()) out.push({ name: 'Cluster-Grenzen', ok: false, detail: 'Dieser Rechner kann Grenzen nicht durchsetzen und nimmt deshalb keine Server an.' });
        else if ((l.eggs !== '*' && l.eggs.length === 0) || l.maxRamMb <= 0 || l.maxCpuPercent <= 0)
          out.push({ name: 'Cluster-Grenzen', ok: false, detail: 'Es ist nichts freigegeben: der Cluster kann hier keine Server anlegen.', fix: 'Unter Admin → Hosts Spiele, Arbeitsspeicher und CPU freigeben.' });
      }
      for (const n of deps.nodes?.() ?? []) {
        out.push(
          n.online
            ? { name: `Knoten ${n.name}`, ok: true, detail: 'Verbunden.' }
            : { name: `Knoten ${n.name}`, ok: false, detail: 'Nicht verbunden.', fix: 'Ist der Rechner eingeschaltet und läuft dort der Core? Sonst den Zugang widerrufen.' },
        );
      }
      return out;
    },
  };
}

export function registerSelfCheckRoutes(server: FastifyInstance, check: SelfCheck): void {
  const run = async (): Promise<SelfCheckReport> => check.run();
  server.get('/api/v1/admin/core-check', run);
  // Knoten-Modus: dort ist /api/v1 gesperrt. Steht nicht auf der Liste des Tunnels - nur der Rechner selbst fragt das ab.
  server.get('/core/v1/self-check', run);
}
