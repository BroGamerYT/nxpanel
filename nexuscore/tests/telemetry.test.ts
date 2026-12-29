import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ServerRegistry } from '../src/store/registry.js';
import { Telemetry } from '../src/telemetry/client.js';
import { Receiver, summaryMarkdown } from '../src/telemetry/receiver.js';

describe('Telemetrie', () => {
  let dir: string;
  let registry: ServerRegistry;
  const post = vi.fn(async () => new Response(null, { status: 204 }));
  const make = () => new Telemetry({ registry, runtime: 'mock', url: 'https://empfaenger.example/v1', running: async () => ['s1', 's2'], post: post as unknown as typeof fetch });

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nx-telemetry-'));
    registry = await ServerRegistry.open(dir);
    const base = { executable: 'x', args: [], workingDir: dir, ports: [] };
    await registry.add({ ...base, id: 's1', name: 'Geheimer Name', game: 'minecraft-paper' });
    await registry.add({ ...base, id: 's2', name: 'zwei', game: 'mein-eigenes-spiel' });
  });
  afterAll(async () => {
    registry.close();
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it('sendet ohne Zustimmung nichts', async () => {
    await make().tick();
    expect(post).not.toHaveBeenCalled();
    expect(make().state()).toEqual({ enabled: false });
  });

  it('sendet nur die erlaubten Felder, ohne Namen; eigene Spiele heissen custom', async () => {
    const t = make();
    t.setEnabled(true);
    await t.tick();
    const body = String((post.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body).not.toContain('Geheimer');
    expect(body).not.toContain('mein-eigenes');
    expect(Object.keys(JSON.parse(body)).sort()).toEqual(['arch', 'cores', 'games', 'id', 'os', 'ramGb', 'runtime', 'v', 'version']);
    expect(Object.keys(JSON.parse(body).games).sort()).toEqual(['custom', 'minecraft-paper']);
    t.setEnabled(false);
    expect(t.state().id).toBeUndefined();
  });

  it('Empfaenger: verwirft Fremdfelder, zaehlt je Kennung einmal, versteckt kleine Gruppen', async () => {
    const r = new Receiver(registry);
    const report = await make().preview();
    expect(r.accept({ ...report, id: 'keine-kennung' }, 'DE')).toBe(false);
    for (let i = 0; i < 3; i++) expect(r.accept({ ...report, id: String(i).repeat(32), hostname: 'pc' }, 'DE')).toBe(true);
    expect(JSON.stringify(registry.getSetting('telemetry.received'))).not.toContain('hostname');
    expect(r.accept({ ...report, id: '9'.repeat(32) }, 'AT')).toBe(true);
    expect(r.accept({ ...report, id: '9'.repeat(32) }, 'AT')).toBe(true);
    expect(r.summary().installations).toBe(4);
    const md = summaryMarkdown(r.summary(), '2026-01-01');
    expect(md).toContain('"DE" : 3');
    expect(md).not.toContain('"AT"');
  });

  it('Empfaenger: Laufstunden verfallen nach 30 Tagen, haeufiges Melden zaehlt trotzdem weiter', async () => {
    registry.deleteSetting('telemetry.received');
    const r = new Receiver(registry);
    const report = { ...(await make().preview()), games: { 'minecraft-paper': { servers: 1, hours: 24 } } };
    const t0 = Date.parse('2026-01-01T00:00:00Z');
    const h = 3_600_000;
    for (const after of [0, 12, 24, 36, 48]) r.accept(report, 'DE', t0 + after * h);
    expect(r.summary(t0 + 48 * h).groups['hours']).toEqual({ 'minecraft-paper': 72 });
    expect(r.summary(t0 + 80 * 24 * h).groups['hours']).toEqual({});
  });

  it('Empfaenger: begrenzt je Absender und die Zahl der Absender', () => {
    const r = new Receiver(registry) as unknown as { allow(peer: string, now: number): boolean };
    const t = Date.now();
    for (let i = 0; i < 20; i++) expect(r.allow('a', t)).toBe(true);
    expect(r.allow('a', t)).toBe(false);
    for (let i = 0; i < 49_999; i++) r.allow(`p${i}`, t);
    expect(r.allow('neu', t)).toBe(false);
    expect(r.allow('neu', t + 3_700_000)).toBe(true);
  });

  it('Empfaenger: Cloudflare-Kopfzeilen zaehlen nur hinter einem Proxy im eigenen Netz', async () => {
    const land = async (peer: string): Promise<string> => {
      registry.deleteSetting('telemetry.received');
      const r = new Receiver(registry);
      await r.listen(0, '127.0.0.1');
      const http = (r as unknown as { server: import('node:http').Server }).server;
      http.prependListener('request', (req) => Object.defineProperty(req.socket, 'remoteAddress', { value: peer }));
      const { port } = http.address() as { port: number };
      const res = await fetch(`http://127.0.0.1:${port}/v1`, { method: 'POST', headers: { 'cf-ipcountry': 'DE' }, body: JSON.stringify(await make().preview()) });
      expect(res.status).toBe(204);
      r.close();
      return Object.keys(r.summary().groups['country']!)[0]!;
    };
    expect(await land('192.168.1.2')).toBe('DE');
    expect(await land('203.0.113.7')).toBe('??');
  });

  it('Empfaenger-Port nimmt nur POST /v1 an', async () => {
    const r = new Receiver(registry);
    await r.listen(0, '127.0.0.1');
    const port = (r as unknown as { server: { address(): { port: number } } }).server.address().port;
    const url = `http://127.0.0.1:${port}`;
    expect((await fetch(`${url}/api/v1/servers`)).status).toBe(404);
    expect((await fetch(`${url}/v1`, { method: 'POST', body: 'kein json' })).status).toBe(400);
    expect((await fetch(`${url}/v1`, { method: 'POST', body: JSON.stringify(await make().preview()) })).status).toBe(204);
    // Die Grenze zaehlt Bytes: 10 000 Zeichen sind hier 30 000 Bytes
    await expect(fetch(`${url}/v1`, { method: 'POST', body: '\u20ac'.repeat(10_000) })).rejects.toThrow();
    r.close();
  });
});
