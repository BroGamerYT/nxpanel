import { describe, expect, it } from 'vitest';
import { duration, runServerCli, table } from '../src/cli-servers.js';

const rows = [
  { id: 'aaaa1111', shortId: 'aaaa1111', name: 'Mein Server', status: 'running', eggName: 'x', primaryPort: 1 },
  { id: 'bbbb2222', shortId: 'bbbb2222', name: 'Doppelt', status: 'offline', eggName: 'x', primaryPort: 2 },
  { id: 'cccc3333', shortId: 'cccc3333', name: 'Doppelt', status: 'offline', eggName: 'x', primaryPort: 3 },
];

function fake() {
  const calls: string[] = [];
  const lines: string[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    if (init?.method !== 'GET') calls.push(`${init?.method} ${url.replace('http://x', '')} ${String(init?.body ?? '')}`.trim());
    return new Response(JSON.stringify(init?.method === 'GET' ? { servers: rows } : { ok: true }), { status: 200 });
  }) as typeof fetch;
  return { calls, lines, o: { base: 'http://x', token: 't', fetchImpl, print: (l: string) => void lines.push(l), confirm: async () => 'falsch' } };
}

describe('Spielserver von der Konsole', () => {
  it('Name oder Kennung; mehrdeutige Namen treffen keinen', async () => {
    const t = fake();
    expect(await runServerCli('start', ['mein', 'server'], t.o)).toBe(0);
    expect(await runServerCli('stop', ['bbbb2222'], t.o)).toBe(0);
    expect(await runServerCli('update', ['aaaa1111'], t.o)).toBe(0);
    expect(await runServerCli('kill', ['Doppelt'], t.o)).toBe(1);
    expect(t.calls).toEqual(['POST /api/v1/servers/aaaa1111/power {"action":"start"}', 'POST /api/v1/servers/bbbb2222/power {"action":"stop"}', 'POST /api/v1/servers/aaaa1111/update-game {}']);
  });

  it('list und status zeigen den Zustand, ohne etwas zu aendern', async () => {
    const t = fake();
    expect(await runServerCli('list', [], t.o)).toBe(0);
    expect(t.lines).toHaveLength(5); // Kopf, Strich, drei Server
    expect(t.lines[0]).toMatch(/^Server +Kennung +Rechner +Status +CPU +RAM +Speicher +Laufzeit +Port$/);
    expect(t.lines[2]).toMatch(/^Mein Server +aaaa1111 +hier +laeuft/);
    expect(t.calls).toEqual([]);
  });

  it('list --namen liefert nur Namen, bei doppelten die Kennung', async () => {
    const t = fake();
    expect(await runServerCli('list', ['--namen'], t.o)).toBe(0);
    expect(t.lines).toEqual(['Mein Server', 'bbbb2222', 'cccc3333']);
  });

  it('Laufzeit in Minuten, Stunden, Tagen', () => {
    const now = Date.parse('2026-01-10T12:00:00Z');
    expect(duration('2026-01-10T11:55:00Z', now)).toBe('5 Min');
    expect(duration('2026-01-10T09:30:00Z', now)).toBe('2 Std 30 Min');
    expect(duration('2026-01-07T09:00:00Z', now)).toBe('3 T 3 Std');
    expect(duration(null, now)).toBe('-');
  });

  it('Farben aendern die Spaltenbreite nicht', () => {
    const plain = table(['A', 'Status'], [['x', 'laeuft'], ['langer name', 'aus']]);
    const colored = table(['A', 'Status'], [['x', 'laeuft'], ['langer name', 'aus']], true);
    expect(colored[2]).toContain('\u001b[32m');
    // eslint-disable-next-line no-control-regex
    expect(colored.map((l) => l.replace(/\u001b\[[0-9;]*m/g, '').trimEnd())).toEqual(plain);
  });

  it('loeschen nur nach Eingabe des Namens (oder --ja)', async () => {
    const t = fake();
    expect(await runServerCli('delete', ['aaaa1111'], t.o)).toBe(1);
    expect(t.calls).toEqual([]);
    expect(await runServerCli('delete', ['aaaa1111', '--ja'], t.o)).toBe(0);
    expect(t.calls).toEqual(['DELETE /api/v1/servers/aaaa1111']);
  });
});
