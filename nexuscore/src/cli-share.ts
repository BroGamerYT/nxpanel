import { config } from './config/index.js';

/**
 * `nexuscore freigabe`: was dieser Zusatzrechner dem Hauptrechner hergibt, ansehen und aendern.
 *   --ram <MB>  --cpu <Prozent eines Kerns>  --speicher <GB|ohne>  --spiele <alle|keine|id,id>
 *   --updates <an|aus>      darf der Hauptrechner Core-Updates anstossen?
 *   --router <an|aus>       darf der Hauptrechner Ports am Router dieses Rechners freigeben lassen?
 *   --verwaltung <an|aus>   darf der Hauptrechner Dateien, Backups und Einstellungen dieser Server verwalten?
 */
export interface ShareCliOptions { base: string; token: string; fetchImpl?: typeof fetch; print?: (line: string) => void }
interface Limits { eggs: '*' | string[]; maxRamMb: number; maxCpuPercent: number; maxDiskMb?: number; allowManage?: boolean; allowUpdate?: boolean; allowRouter?: boolean }
interface View { limits: Limits; usage: { ramMb: number; cpuPercent: number; diskMb?: number; servers: number } }

const USAGE = 'Aufruf: sudo nexuscore freigabe [--ram MB] [--cpu PROZENT] [--speicher GB|ohne] [--spiele alle|keine|id,id] [--verwaltung an|aus] [--updates an|aus] [--router an|aus]';

export function applyShareArgs(current: Limits, args: string[]): Limits {
  const next: Limits = { ...current };
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i]!;
    const value = args[i + 1];
    if (value === undefined) throw new Error(USAGE);
    const number = (): number => {
      if (!/^\d{1,7}$/.test(value)) throw new Error(`${key} braucht eine ganze Zahl.`);
      return Number(value);
    };
    if (key === '--ram') next.maxRamMb = number();
    else if (key === '--cpu') next.maxCpuPercent = number();
    else if (key === '--speicher') {
      if (value === 'ohne') delete next.maxDiskMb;
      else next.maxDiskMb = number() * 1024;
    } else if (key === '--verwaltung') {
      if (value !== 'an' && value !== 'aus') throw new Error('--verwaltung braucht an oder aus.');
      next.allowManage = value === 'an';
    } else if (key === '--updates') {
      if (value !== 'an' && value !== 'aus') throw new Error('--updates braucht an oder aus.');
      next.allowUpdate = value === 'an';
    } else if (key === '--router') {
      if (value !== 'an' && value !== 'aus') throw new Error('--router braucht an oder aus.');
      next.allowRouter = value === 'an';
    } else if (key === '--spiele') next.eggs = value === 'alle' ? '*' : value === 'keine' ? [] : value.split(',').map((s) => s.trim()).filter(Boolean);
    else throw new Error(USAGE);
  }
  return next;
}

export async function runShareCli(args: string[], o: ShareCliOptions = defaults()): Promise<number> {
  const f = o.fetchImpl ?? fetch;
  const print = o.print ?? ((line: string) => console.log(line));
  const call = async (method: string, body?: unknown): Promise<View> => {
    // /core/v1 statt /api/v1: ein Rechner im Knoten-Modus sperrt /api/v1
    const res = await f(`${o.base}/core/v1/cluster/limits`, {
      method,
      headers: { authorization: `Bearer ${o.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    const out = (await res.json().catch(() => ({}))) as View & { message?: string; error?: string };
    if (!res.ok) throw new Error(out.message ?? out.error ?? `Der Core antwortet ${res.status}`);
    return out;
  };
  try {
    if (!o.token) throw new Error('NEXUSCORE_TOKEN ist hier nicht gesetzt.');
    let view = await call('GET');
    if (args.length) view = await call('PUT', applyShareArgs(view.limits, args));
    const { limits: l, usage: u } = view;
    print(`Spiele:     ${l.eggs === '*' ? 'alle' : l.eggs.length ? l.eggs.join(', ') : 'keine'}`);
    print(`RAM:        ${l.maxRamMb} MB (vergeben: ${u.ramMb})`);
    print(`CPU:        ${l.maxCpuPercent} % (vergeben: ${u.cpuPercent})`);
    print(`Speicher:   ${l.maxDiskMb === undefined ? 'ohne Grenze' : `${Math.round(l.maxDiskMb / 1024)} GB`} (vergeben: ${Math.round((u.diskMb ?? 0) / 1024)} GB)`);
    print(`Verwaltung: ${l.allowManage ? 'an (Dateien, Backups, Einstellungen)' : 'aus'}`);
    print(`Updates:    ${l.allowUpdate ? 'der Hauptrechner darf sie anstoßen' : 'nur von Hand'}`);
    print(`Router:     ${l.allowRouter ? 'der Hauptrechner darf Ports freigeben lassen' : 'keine Freigaben durch den Hauptrechner'}`);
    print(`Server des Hauptrechners: ${u.servers}`);
    return 0;
  } catch (err) {
    print(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

function defaults(): ShareCliOptions {
  const host = config.host === '0.0.0.0' || config.host === '::' ? '127.0.0.1' : config.host;
  return { base: `http://${host.includes(':') ? `[${host}]` : host}:${config.port}`, token: config.token };
}
