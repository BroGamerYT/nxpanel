import { createInterface } from 'node:readline/promises';
import { applyShareArgs } from './cli-share.js';
import { table } from './cli-servers.js';
import { config } from './config/index.js';

/**
 * Rechner koppeln von der Konsole aus:
 *   Hauptrechner:    einladen [Name] | cluster | cluster host <Name> | cluster entfernen <Name> | cluster update <Name>|alle [--auch-laufende]
 *   Zusatzrechner:   koppeln <Adresse> <Code> [...] | entkoppeln | cluster
 * Alles laeuft ueber den Core auf diesem Rechner, mit denselben Regeln wie im Panel.
 */
export const CLUSTER_COMMANDS = ['einladen', 'koppeln', 'entkoppeln', 'cluster'];

export interface ClusterCliOptions {
  base: string;
  token: string;
  fetchImpl?: typeof fetch;
  print?: (line: string) => void;
  /** Rueckfrage am Terminal; ohne Terminal `undefined` */
  ask?: ((question: string) => Promise<string>) | undefined;
}

interface Membership { joined: boolean; masterUrl: string | null; state: string | null; detail: string | null }
interface Node { nodeId: string; name: string; online: boolean; rttMs: number | null; coreVersion: string | null; linked: boolean }
interface Invite { name: string; expiresAt: string }

const USAGE_JOIN = 'Aufruf: nexuscore koppeln <Adresse> <Code> --ram <MB> --cpu <Prozent> [--speicher GB] [--spiele alle|id,id] [--verwaltung an|aus] [--ja]';

export async function runClusterCli(command: string, args: string[], o: ClusterCliOptions = defaults()): Promise<number> {
  const f = o.fetchImpl ?? fetch;
  const print = o.print ?? ((line: string) => console.log(line));

  const call = async <T>(method: string, route: string, body?: unknown): Promise<T> => {
    const res = await f(`${o.base}${route}`, {
      method,
      headers: { authorization: `Bearer ${o.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    const out = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string };
    if (!res.ok) throw new Error(out.message ?? out.error ?? `Der Core antwortet ${res.status}`);
    return out;
  };
  // /core/v1 statt /api/v1: ein Rechner im Knoten-Modus sperrt /api/v1
  const membership = async (): Promise<Membership | null> => (await call<{ membership: Membership }>('GET', '/core/v1/cluster/membership')).membership;
  const nodes = () => call<{ nodes: Node[]; invites: Invite[] }>('GET', '/api/v1/admin/cluster/nodes');
  const findNode = async (name: string): Promise<Node> => {
    const all = (await nodes()).nodes;
    const hit = all.filter((n) => n.nodeId === name || n.name.toLowerCase() === name.toLowerCase());
    if (hit.length === 1) return hit[0]!;
    throw new Error(hit.length ? `Mehrere Rechner heißen „${name}“.` : `Kein Rechner „${name}“. Bekannt: ${all.map((n) => n.name).join(', ') || 'keiner'}`);
  };

  const invite = async (): Promise<void> => {
    const { invite: i } = await call<{ invite: { code: string; expiresAt: string } }>('POST', '/api/v1/admin/cluster/invites', { name: args.join(' ') });
    print(`Einladungscode: ${i.code}`);
    print(`Gültig bis:     ${new Date(i.expiresAt).toLocaleString('de-DE')} (einmal verwendbar)`);
    print('Am Zusatzrechner:');
    print(`  nexuscore koppeln <Adresse dieses Rechners> ${i.code} --ram 8192 --cpu 400`);
  };

  const join = async (): Promise<void> => {
    const [address, code, ...rest] = args;
    if (!address || !code || address.startsWith('--') || code.startsWith('--')) throw new Error(USAGE_JOIN);
    const yes = rest.includes('--ja');
    const limits = applyShareArgs({ eggs: '*', maxRamMb: 0, maxCpuPercent: 0 }, rest.filter((a) => a !== '--ja'));
    // Ohne RAM und CPU koennte der Hauptrechner nichts anlegen: nachfragen statt still mit 0 beitreten
    for (const [key, label] of [['maxRamMb', 'Arbeitsspeicher für den Hauptrechner in MB'], ['maxCpuPercent', 'CPU in Prozent (100 = ein Kern)']] as const) {
      if (limits[key]) continue;
      const answer = o.ask ? (await o.ask(`${label}: `)).trim() : '';
      if (!/^[1-9]\d{0,6}$/.test(answer)) throw new Error(USAGE_JOIN);
      limits[key] = Number(answer);
    }
    if (!yes) {
      print(`Der Betreiber von ${address} kann dann auf diesem Rechner Spielserver samt Installationsskripten starten.`);
      if (limits.allowManage) print('Verwaltung: Er darf auch Dateien schreiben und damit hier Programme ausführen.');
      if (!o.ask) throw new Error('Ohne Terminal mit --ja bestätigen.');
      if ((await o.ask('Koppeln? Zum Bestätigen "ja" eingeben: ')).trim().toLowerCase() !== 'ja') throw new Error('Abgebrochen.');
    }
    const { membership: m } = await call<{ membership: Membership }>('POST', '/core/v1/cluster/membership', { address, code, limits, acceptTrust: true });
    print(`Gekoppelt mit ${m.masterUrl}. Stand prüfen: nexuscore cluster`);
    print('Am Hauptrechner noch als Host eintragen: nexuscore cluster host <Name dieses Rechners>');
  };

  const show = async (): Promise<void> => {
    const m = await membership();
    if (m?.joined) {
      print(`Zusatzrechner von ${m.masterUrl}: ${m.state === 'online' ? 'verbunden' : (m.state ?? 'unbekannt')}${m.detail ? ` (${m.detail})` : ''}`);
      return;
    }
    const { nodes: list, invites } = await nodes();
    if (!list.length) print('Noch kein Rechner gekoppelt. Einladen: nexuscore einladen [Name]');
    else {
      for (const line of table(['Rechner', 'Status', 'Latenz', 'Version', 'Als Host'], list.map((n) => [
        n.name, n.online ? 'an' : 'aus', n.rttMs === null ? '-' : `${n.rttMs} ms`, n.coreVersion ?? '-', n.linked ? 'ja' : 'nein',
      ]))) print(line);
    }
    if (invites.length) print(`Offene Einladungen: ${invites.length}`);
  };

  /** Zusatzrechner aktualisieren; `alle` nimmt jeden, der als Host eingetragen ist. */
  const update = async (rest: string[]): Promise<void> => {
    const force = rest.includes('--auch-laufende');
    const name = rest.filter((a) => a !== '--auch-laufende').join(' ');
    if (!name) throw new Error('Aufruf: nexuscore cluster update <Name>|alle [--auch-laufende]');
    const targets = name === 'alle' ? (await nodes()).nodes.filter((n) => n.linked && n.online) : [await findNode(name)];
    if (!targets.length) throw new Error('Kein erreichbarer Rechner, der als Host eingetragen ist.');
    const { hosts } = await call<{ hosts: Array<{ id: string; address: string | null }> }>('GET', '/api/v1/admin/hosts');
    let failed = 0;
    for (const node of targets) {
      try {
        const host = hosts.find((h) => h.address === `tunnel://${node.nodeId}`);
        if (!host) throw new Error('erst als Host eintragen: nexuscore cluster host <Name>');
        const r = await call<{ version: string }>('POST', `/api/v1/admin/hosts/${host.id}/update`, { force });
        print(`${node.name}: Update auf ${r.version} läuft.`);
      } catch (err) {
        failed++;
        print(`${node.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (failed) throw new Error(`${failed} von ${targets.length} nicht gestartet.`);
  };

  try {
    if (!o.token) throw new Error('NEXUSCORE_TOKEN ist hier nicht gesetzt.');
    if (command === 'einladen') await invite();
    else if (command === 'koppeln') await join();
    else if (command === 'entkoppeln') {
      const r = await call<{ masterInformed: boolean }>('DELETE', '/core/v1/cluster/membership');
      print(r.masterInformed ? 'Entkoppelt.' : 'Entkoppelt. Der Hauptrechner war nicht erreichbar: dort mit "cluster entfernen" austragen.');
    } else if (!args.length) await show();
    else if (args[0] === 'update' && args.length > 1) await update(args.slice(1));
    else if ((args[0] === 'host' || args[0] === 'entfernen') && args.length > 1) {
      const node = await findNode(args.slice(1).join(' '));
      if (args[0] === 'host') {
        await call('POST', '/api/v1/admin/hosts/tunnel', { name: node.name, nodeId: node.nodeId });
        print(`${node.name} ist jetzt als Host eingetragen.`);
      } else {
        await call('DELETE', `/api/v1/admin/cluster/nodes/${node.nodeId}`);
        print(`${node.name} wurde entfernt.`);
      }
    } else throw new Error('Aufruf: nexuscore cluster [host <Name> | entfernen <Name> | update <Name>|alle]');
    return 0;
  } catch (err) {
    print(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

function defaults(): ClusterCliOptions {
  const host = config.host === '0.0.0.0' || config.host === '::' ? '127.0.0.1' : config.host;
  const ask = process.stdin.isTTY
    ? async (question: string): Promise<string> => {
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        try {
          return await rl.question(question);
        } finally {
          rl.close();
        }
      }
    : undefined;
  return { base: `http://${host.includes(':') ? `[${host}]` : host}:${config.port}`, token: config.token, ask };
}
