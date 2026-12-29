import { describe, expect, it } from 'vitest';
import { runUpdateCli } from '../src/cli-update.js';
import { CORE_VERSION } from '../src/version.js';

function fake(states: Array<Record<string, unknown>>) {
  const calls: string[] = [];
  const lines: string[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method} ${url.replace('http://x', '')}`);
    const body = init?.method === 'POST' ? { ok: true } : states.length > 1 ? states.shift() : states[0];
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  return { calls, lines, options: { base: 'http://x', token: 't', fetchImpl, print: (l: string) => void lines.push(l), pollMs: 1 } };
}
const state = (extra: Record<string, unknown>) => ({ current: CORE_VERSION, supported: true, updateAvailable: true, latest: { version: '9.0.0' }, error: null, state: 'idle', message: null, ...extra });

describe('Version und Update von der Konsole', () => {
  it('version zeigt nur an, update spielt ein und wartet auf die neue Version', async () => {
    const a = fake([state({})]);
    expect(await runUpdateCli('version', a.options)).toBe(0);
    expect(a.calls.filter((c) => c.startsWith('POST'))).toEqual([]);
    const b = fake([state({}), state({ state: 'installing' }), state({ current: '9.0.0', updateAvailable: false })]);
    expect(await runUpdateCli('update', b.options)).toBe(0);
    expect(b.calls).toContain('POST /api/v1/admin/core-update/install');
    expect(b.lines.join(' ')).toContain('9.0.0 laeuft');
  });

  it('meldet einen Fehlschlag und tut ohne neue Version nichts', async () => {
    const a = fake([state({}), state({ state: 'failed', message: 'Pruefsumme falsch' })]);
    expect(await runUpdateCli('update', a.options)).toBe(1);
    const b = fake([state({ updateAvailable: false })]);
    expect(await runUpdateCli('update', b.options)).toBe(0);
    expect(b.calls).toHaveLength(1);
  });
});
