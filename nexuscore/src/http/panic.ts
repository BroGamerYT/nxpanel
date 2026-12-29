import net from 'node:net';
import type { IncomingHttpHeaders } from 'node:http';
import { isPrivateIp, normalizeIp } from './client-ip.js';
import type { ServerRegistry } from '../store/registry.js';

/**
 * Not-Aus: sperrt auf Wunsch den Zugriff von aussen. Vom Rechner selbst (auch per SSH-Weiterleitung) bleibt der Core
 * immer erreichbar, dazu kommen Heimnetz und eigene Adressen. Bleibt ueber Neustarts aktiv, bis man ihn ausschaltet.
 */
export interface PanicConfig {
  since: string;
  blockExternal: boolean;
  disconnectNodes: boolean;
  allowLan: boolean;
  /** Adressen oder Netze (z. B. ein VPN), die trotz Sperre hinein duerfen. */
  allow: string[];
}

const SETTING = 'security.panic';

/** null = keine gueltige Adresse und kein gueltiges Netz. */
export function parseEntry(entry: string): { address: string; prefix: number; family: 'ipv4' | 'ipv6' } | null {
  const [address = '', bits, rest] = entry.trim().split('/');
  const version = net.isIP(address);
  if (!version || rest !== undefined) return null;
  const max = version === 4 ? 32 : 128;
  const prefix = bits === undefined ? max : /^\d{1,3}$/.test(bits) ? Number(bits) : NaN;
  // Ein Netz "alles" (/0) waere keine Ausnahme, sondern das Abschalten der Sperre
  if (!(prefix >= 8 && prefix <= max)) return null;
  return { address, prefix, family: version === 4 ? 'ipv4' : 'ipv6' };
}

const isLoopback = (ip: string): boolean => ip === '::1' || /^127\./.test(ip);

/**
 * Darf diese Anfrage trotz Sperre hinein? Kommt sie ueber einen Proxy (Weiterleitungs-Kopfzeilen), muessen der Proxy
 * UND jede genannte Besucheradresse erlaubt sein. "Ich bin der Rechner selbst" in einer Kopfzeile zaehlt nie.
 */
export function allowedDuringPanic(cfg: Pick<PanicConfig, 'allowLan' | 'allow'>, peer: string, headers: IncomingHttpHeaders): boolean {
  const list = new net.BlockList();
  for (const e of cfg.allow.map(parseEntry)) if (e) list.addSubnet(e.address, e.prefix, e.family);
  const ok = (ip: string): boolean => {
    const version = net.isIP(ip);
    if (!version) return false;
    return (cfg.allowLan && isPrivateIp(ip) && !isLoopback(ip)) || list.check(ip, version === 4 ? 'ipv4' : 'ipv6');
  };
  const direct = normalizeIp(peer);
  const peerOk = isLoopback(direct) || ok(direct);
  const proxied = ['x-forwarded-for', 'x-real-ip', 'cf-connecting-ip', 'forwarded'].some((h) => headers[h] !== undefined);
  if (!proxied) return peerOk;
  const claimed = [String(headers['x-forwarded-for'] ?? '').split(',').at(-1), headers['x-real-ip'], headers['cf-connecting-ip']]
    .map((v) => normalizeIp(String(v ?? '')))
    .filter(Boolean);
  return peerOk && claimed.length > 0 && claimed.every(ok);
}

export class Panic {
  constructor(private readonly registry: Pick<ServerRegistry, 'getSetting' | 'setSetting'>) {}

  get(): PanicConfig | null {
    return this.registry.getSetting<PanicConfig | null>(SETTING) || null;
  }

  set(config: PanicConfig | null): void {
    this.registry.setSetting(SETTING, config);
  }

  blocks(peer: string, headers: IncomingHttpHeaders): boolean {
    const cfg = this.get();
    return Boolean(cfg?.blockExternal) && !allowedDuringPanic(cfg!, peer, headers);
  }
}
