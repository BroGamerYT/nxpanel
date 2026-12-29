import http from 'node:http';
import { isPrivateIp } from '../http/client-ip.js';
import type { ServerRegistry } from '../store/registry.js';
import { receivedSchema, type Report } from './report.js';

/**
 * Der Empfaenger beim Besitzer der Software: ein eigener Port mit genau einer Route (POST /v1), damit die
 * Verwaltung dafuer nie oeffentlich sein muss. Adressen werden nur im Speicher fuer die Begrenzung
 * gebraucht, nie gespeichert oder protokolliert. Das Land kommt von Cloudflare (Kopfzeile CF-IPCountry).
 */
interface Entry { report: Report; country: string; seen: number; counted: number }
/** days: Laufstunden je Kalendertag und Spiel, damit sie wie alles andere nach 30 Tagen verfallen. */
interface Store { entries: Record<string, Entry>; days: Record<string, Record<string, number>> }

const KEY = 'telemetry.received';
const MAX_BYTES = 16_384;
const MAX_ENTRIES = 20_000;
const MAX_PEERS = 50_000;
const KEEP = 30 * 86_400_000;
const day = (t: number): string => new Date(t).toISOString().slice(0, 10);

export class Receiver {
  private server: http.Server | undefined;
  private hits = new Map<string, number>();
  private hitsSince = 0;

  constructor(private readonly registry: ServerRegistry) {}

  private store(now: number): Store {
    const saved = this.registry.getSetting<Store>(KEY);
    const s: Store = { entries: saved?.entries ?? {}, days: saved?.days ?? {} };
    for (const d of Object.keys(s.days)) if (d < day(now - KEEP)) delete s.days[d];
    for (const [id, e] of Object.entries(s.entries)) if (now - e.seen > KEEP) delete s.entries[id];
    return s;
  }

  /** false = zu viele Meldungen von dieser Gegenstelle, oder zu viele verschiedene Gegenstellen in dieser Stunde. */
  private allow(peer: string, now: number): boolean {
    if (now - this.hitsSince > 3_600_000) {
      this.hits.clear();
      this.hitsSince = now;
    }
    if (!this.hits.has(peer) && this.hits.size >= MAX_PEERS) return false;
    const n = (this.hits.get(peer) ?? 0) + 1;
    this.hits.set(peer, n);
    return n <= 20;
  }

  accept(raw: unknown, country: string, now = Date.now()): boolean {
    const parsed = receivedSchema.safeParse(raw);
    if (!parsed.success || Object.keys(parsed.data.games).length > 300) return false;
    const s = this.store(now);
    const report = parsed.data;
    const known = s.entries[report.id];
    if (!known && Object.keys(s.entries).length >= MAX_ENTRIES) return false;
    // Stunden zaehlen hoechstens einmal je Kennung und Tag, sonst laesst sich die Zahl beliebig hochtreiben
    const count = !known || now - known.counted > 20 * 3_600_000;
    if (count) {
      const today = (s.days[day(now)] ??= {});
      for (const [game, g] of Object.entries(report.games)) today[game] = (today[game] ?? 0) + Math.min(g.hours, g.servers * 24 * 7);
    }
    s.entries[report.id] = { report, country: /^[A-Z]{2}$/.test(country) ? country : '??', seen: now, counted: count ? now : known.counted };
    this.registry.setSetting(KEY, s);
    return true;
  }

  summary(now = Date.now()): { installations: number; groups: Record<string, Record<string, number>> } {
    const s = this.store(now);
    const groups: Record<string, Record<string, number>> = { version: {}, os: {}, cores: {}, ramGb: {}, country: {}, games: {}, hours: {} };
    const add = (group: string, key: string, n = 1): void => void (groups[group]![key] = (groups[group]![key] ?? 0) + n);
    for (const games of Object.values(s.days)) for (const [game, n] of Object.entries(games)) if (n > 0) add('hours', game, n);
    const entries = Object.values(s.entries);
    for (const { report, country } of entries) {
      add('version', report.version);
      add('os', report.os);
      add('cores', report.cores);
      add('ramGb', report.ramGb);
      add('country', country);
      for (const [game, g] of Object.entries(report.games)) if (g.servers > 0) add('games', game, g.servers);
    }
    return { installations: entries.length, groups };
  }

  listen(port: number, host: string): Promise<void> {
    this.server = http.createServer((req, res) => {
      const end = (status: number): void => void res.writeHead(status).end();
      if (req.method !== 'POST' || req.url !== '/v1') return end(404);
      // Cloudflare-Kopfzeilen nur hinter einem Proxy im eigenen Netz glauben, sonst kann jeder sie erfinden
      const proxied = isPrivateIp(req.socket.remoteAddress);
      const header = (name: string): string => (proxied ? String(req.headers[name] ?? '') : '');
      if (!this.allow(header('cf-connecting-ip') || req.socket.remoteAddress || '?', Date.now())) return end(429);
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BYTES) return void req.destroy();
        chunks.push(chunk);
      });
      req.on('end', () => {
        let raw: unknown;
        try {
          raw = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          return end(400);
        }
        end(this.accept(raw, header('cf-ipcountry')) ? 204 : 400);
      });
    });
    this.server.requestTimeout = 10_000;
    return new Promise((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(port, host, resolve);
    });
  }

  close(): void {
    this.server?.close();
  }
}

const TITLES: Record<string, string> = { version: 'Version', os: 'System', cores: 'CPU-Kerne', ramGb: 'Arbeitsspeicher (GB)', country: 'Land', games: 'Server je Spiel', hours: 'Laufstunden je Spiel' };

/**
 * Zusammenfassung zum Veroeffentlichen: Tortendiagramme (Mermaid, zeigt GitHub als Grafik). Gruppen unter drei
 * werden zu "andere" zusammengefasst, damit niemand an einer seltenen Kombination erkennbar ist.
 */
export function summaryMarkdown(s: ReturnType<Receiver['summary']>, date: string): string {
  const parts = [`# NexusCore in Zahlen (Stand ${date})`, '', `Installationen mit eingeschalteter Telemetrie in den letzten 30 Tagen: **${s.installations}**`];
  for (const [group, values] of Object.entries(s.groups)) {
    const shown = new Map<string, number>();
    for (const [key, n] of Object.entries(values)) {
      const name = n < 3 ? 'andere' : key.replaceAll('"', '');
      shown.set(name, (shown.get(name) ?? 0) + n);
    }
    const rows = [...shown].sort((a, b) => b[1] - a[1]).slice(0, 15);
    if (rows.length === 0 || (rows.length === 1 && rows[0]![0] === 'andere' && rows[0]![1] < 3)) continue;
    parts.push('', `## ${TITLES[group] ?? group}`, '', '```mermaid', 'pie showData', ...rows.map(([k, n]) => `  "${k}" : ${n}`), '```');
  }
  return `${parts.join('\n')}\n`;
}
