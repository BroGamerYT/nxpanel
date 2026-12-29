import { randomBytes } from 'node:crypto';
import os from 'node:os';
import { loadEggs } from '../eggs/loader.js';
import { platformFor } from '../platform/index.js';
import type { ServerRegistry } from '../store/registry.js';
import { CORE_VERSION } from '../version.js';
import { coreBucket, ramBucket, reportSchema, type Report } from './report.js';

/**
 * Sendet nur, wenn ein Administrator es eingeschaltet hat. Ausschalten loescht die Kennung und die Zaehler.
 */
export interface TelemetryState {
  enabled: boolean;
  /** Wann ein Administrator zuletzt entschieden hat; fehlt = noch nie gefragt. */
  answeredAt?: string;
  id?: string;
  idSince?: number;
  lastSent?: number;
  /** Minuten je Spiel seit der letzten Meldung. */
  minutes?: Record<string, number>;
}

const KEY = 'telemetry';
const DAY = 86_400_000;
const SAMPLE_MINUTES = 15;

export class Telemetry {
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly deps: { registry: ServerRegistry; runtime: Report['runtime']; url: string; running: () => Promise<string[]>; post?: typeof fetch },
  ) {}

  state(): TelemetryState {
    return this.deps.registry.getSetting<TelemetryState>(KEY) ?? { enabled: false };
  }

  setEnabled(enabled: boolean): void {
    const answeredAt = new Date().toISOString();
    this.deps.registry.setSetting(KEY, enabled ? { ...this.state(), enabled, answeredAt } : { enabled, answeredAt });
  }

  /** Mitgelieferte Spiele mit ihrer Kennung, alles Importierte nur als "custom". */
  private async gameOf(): Promise<(game: string) => string> {
    const shipped = new Set((await loadEggs()).filter((e) => !e.custom).map((e) => e.id));
    return (game) => (shipped.has(game) && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(game) ? game : 'custom');
  }

  /** Genau das, was als Naechstes gesendet wuerde (ohne Kennung zu erzeugen, solange es aus ist). */
  async preview(): Promise<Report> {
    const s = this.state();
    const nameOf = await this.gameOf();
    const games: Report['games'] = {};
    for (const server of this.deps.registry.list()) {
      const g = (games[nameOf(server.game)] ??= { servers: 0, hours: 0 });
      g.servers++;
    }
    for (const [game, minutes] of Object.entries(s.minutes ?? {})) {
      (games[game] ??= { servers: 0, hours: 0 }).hours = Math.round(minutes / 60);
    }
    const system = platformFor().id;
    return reportSchema.parse({
      v: 1,
      id: s.id ?? '0'.repeat(32),
      version: CORE_VERSION,
      os: system === 'darwin' ? 'macos' : system,
      arch: process.arch === 'x64' || process.arch === 'arm64' ? process.arch : 'other',
      runtime: this.deps.runtime,
      cores: coreBucket(os.cpus().length),
      ramGb: ramBucket(os.totalmem()),
      games,
    });
  }

  /** Alle 15 Minuten: laufende Server zaehlen und einmal am Tag senden. */
  async tick(now = Date.now()): Promise<void> {
    if (!this.state().enabled) return;
    const nameOf = await this.gameOf();
    const running = new Set(await this.deps.running());
    const s = this.state();
    if (!s.enabled) return;
    const minutes = { ...s.minutes };
    for (const server of this.deps.registry.list()) {
      if (!running.has(server.id)) continue;
      const game = nameOf(server.game);
      minutes[game] = (minutes[game] ?? 0) + SAMPLE_MINUTES;
    }
    const fresh = !s.id || !s.idSince || now - s.idSince > 90 * DAY;
    this.deps.registry.setSetting(KEY, { ...s, minutes, id: fresh ? randomBytes(16).toString('hex') : s.id, idSince: fresh ? now : s.idSince });
    if (this.deps.url && (!s.lastSent || now - s.lastSent >= DAY)) await this.send(now);
  }

  private async send(now: number): Promise<void> {
    const body = JSON.stringify(await this.preview());
    const res = await (this.deps.post ?? fetch)(this.deps.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, redirect: 'error', signal: AbortSignal.timeout(10_000) }).catch(() => null);
    const s = this.state();
    if (res?.ok && s.enabled) this.deps.registry.setSetting(KEY, { ...s, lastSent: now, minutes: {} });
  }

  start(): void {
    this.timer = setInterval(() => void this.tick().catch(() => {}), SAMPLE_MINUTES * 60_000);
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
  }
}
