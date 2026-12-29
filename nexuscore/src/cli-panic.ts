import { config } from './config/index.js';

/** `nexuscore notaus [status|aus|an]`: der Rettungsweg auf dem Rechner selbst. `an` sperrt alles von aussen, ausser dem Heimnetz mit --heimnetz. */
export async function runPanicCli(args: string[], o = { base: `http://127.0.0.1:${config.port}`, token: config.token, fetchImpl: fetch, print: (line: string) => console.log(line) }): Promise<number> {
  const [command = 'status'] = args;
  if (!['status', 'aus', 'an'].includes(command)) {
    o.print('Aufruf: sudo nexuscore notaus [status|aus|an [--heimnetz]]');
    return 1;
  }
  try {
    if (!o.token) throw new Error('NEXUSCORE_TOKEN ist hier nicht gesetzt.');
    const res = await o.fetchImpl(`${o.base}/core/v1/panic`, {
      method: command === 'status' ? 'GET' : command === 'aus' ? 'DELETE' : 'POST',
      headers: { authorization: `Bearer ${o.token}`, ...(command === 'an' ? { 'content-type': 'application/json' } : {}) },
      ...(command === 'an' ? { body: JSON.stringify({ blockExternal: true, logoutOthers: true, disconnectNodes: true, allowLan: args.includes('--heimnetz') }) } : {}),
      signal: AbortSignal.timeout(60_000),
    });
    const out = (await res.json().catch(() => ({}))) as { active?: { since: string; blockExternal: boolean; disconnectNodes: boolean; allowLan: boolean; allow: string[] } | null; error?: string };
    if (!res.ok) throw new Error(out.error ?? `Der Core antwortet ${res.status}`);
    const a = out.active;
    if (!a) o.print('Not-Aus: aus');
    else o.print(`Not-Aus: AKTIV seit ${a.since} (Zugriff von aussen ${a.blockExternal ? 'gesperrt' : 'offen'}, Zusatzrechner ${a.disconnectNodes ? 'getrennt' : 'verbunden'}, Heimnetz ${a.allowLan ? 'erlaubt' : 'gesperrt'}${a.allow.length ? `, Ausnahmen: ${a.allow.join(', ')}` : ''})`);
    return 0;
  } catch (err) {
    o.print(err instanceof Error ? err.message : String(err));
    return 1;
  }
}
