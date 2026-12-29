import { describe, expect, it } from 'vitest';
import { runClusterCli } from '../src/cli-cluster.js';

const node = { nodeId: 'n-1', name: 'debian', online: true, rttMs: 3, coreVersion: '0.3.59', linked: false };

function fake(joined = false, answers: string[] | null = []) {
  const calls: string[] = [];
  const lines: string[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const route = url.replace('http://x', '');
    if (init?.method !== 'GET') calls.push(`${init?.method} ${route} ${String(init?.body ?? '')}`.trim());
    const body = route === '/core/v1/cluster/membership'
      ? { membership: { joined: joined || init?.method === 'POST', masterUrl: 'https://haupt.example.org', state: 'connected', detail: null } }
      : route === '/api/v1/admin/cluster/nodes' ? { nodes: [node], invites: [] }
        : route === '/api/v1/admin/cluster/invites' ? { invite: { code: 'AAAA-BBBB-CCCC', expiresAt: '2026-01-01T00:00:00Z' } } : { ok: true };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const ask = answers ? async () => answers.shift() ?? '' : undefined;
  return { calls, lines, o: { base: 'http://x', token: 't', fetchImpl, print: (l: string) => void lines.push(l), ask } };
}

describe('Koppeln von der Konsole', () => {
  it('einladen zeigt den Code', async () => {
    const t = fake();
    expect(await runClusterCli('einladen', ['Keller'], t.o)).toBe(0);
    expect(t.calls).toEqual(['POST /api/v1/admin/cluster/invites {"name":"Keller"}']);
    expect(t.lines.join('\n')).toContain('AAAA-BBBB-CCCC');
  });

  it('koppeln schickt die Grenzen und die Zustimmung; ohne "ja" passiert nichts', async () => {
    const no = fake(false, ['nein']);
    expect(await runClusterCli('koppeln', ['haupt.example.org', 'AAAA', '--ram', '4096', '--cpu', '200'], no.o)).toBe(1);
    expect(no.calls).toEqual([]);

    const noTty = fake(false, null);
    expect(await runClusterCli('koppeln', ['haupt.example.org', 'AAAA', '--ram', '4096', '--cpu', '200'], noTty.o)).toBe(1);
    expect(noTty.calls).toEqual([]);

    const yes = fake(false, null);
    expect(await runClusterCli('koppeln', ['haupt.example.org', 'AAAA', '--ram', '4096', '--cpu', '200', '--ja'], yes.o)).toBe(0);
    expect(JSON.parse(yes.calls[0]!.slice(yes.calls[0]!.indexOf('{')))).toEqual({ address: 'haupt.example.org', code: 'AAAA', acceptTrust: true, limits: { eggs: '*', maxRamMb: 4096, maxCpuPercent: 200 } });
  });

  it('fehlende Grenzen werden erfragt', async () => {
    const t = fake(false, ['2048', '100', 'ja']);
    expect(await runClusterCli('koppeln', ['haupt.example.org', 'AAAA'], t.o)).toBe(0);
    expect(t.calls[0]).toContain('"maxRamMb":2048,"maxCpuPercent":100');
  });

  it('cluster zeigt je nach Rolle die eigene Kopplung oder die Rechner', async () => {
    const zusatz = fake(true);
    expect(await runClusterCli('cluster', [], zusatz.o)).toBe(0);
    expect(zusatz.lines).toEqual(['Zusatzrechner von https://haupt.example.org: verbunden']);
    const haupt = fake();
    expect(await runClusterCli('cluster', [], haupt.o)).toBe(0);
    expect(haupt.lines[2]).toMatch(/^debian +an +3 ms +0\.3\.59 +nein$/);
  });

  it('cluster host, cluster entfernen und entkoppeln', async () => {
    const t = fake();
    expect(await runClusterCli('cluster', ['host', 'Debian'], t.o)).toBe(0);
    expect(await runClusterCli('cluster', ['entfernen', 'debian'], t.o)).toBe(0);
    expect(await runClusterCli('cluster', ['entfernen', 'fremd'], t.o)).toBe(1);
    expect(await runClusterCli('entkoppeln', [], t.o)).toBe(0);
    expect(t.calls).toEqual(['POST /api/v1/admin/hosts/tunnel {"name":"debian","nodeId":"n-1"}', 'DELETE /api/v1/admin/cluster/nodes/n-1', 'DELETE /core/v1/cluster/membership']);
  });
});
