import dgram from 'node:dgram';
import net from 'node:net';
import os from 'node:os';

/**
 * Portfreigaben am Router ueber UPnP (Internet Gateway Device): suchen, lesen, anlegen, entfernen.
 *
 * Alles, was der Router antwortet, ist nicht vertrauenswuerdig (jedes Geraet im Heimnetz kann sich als Router ausgeben):
 * angesprochen wird nur die Adresse, von der die Antwort kam, und nur, wenn sie im eigenen privaten Netz liegt.
 */

export type Protocol = 'tcp' | 'udp';
export interface Mapping { client: string; port: number; description: string }
export interface Gateway {
  /** Eigene Adresse im Netz des Routers - dorthin leitet er weiter. */
  readonly localAddress: string;
  externalAddress(): Promise<string | null>;
  get(port: number, protocol: Protocol): Promise<Mapping | null>;
  add(port: number, protocol: Protocol, description: string, leaseSeconds: number): Promise<void>;
  remove(port: number, protocol: Protocol): Promise<void>;
}

export class UpnpError extends Error {
  constructor(readonly code: number, message: string) {
    super(message);
    this.name = 'UpnpError';
  }
}

const TIMEOUT_MS = 5_000;
const MAX_BODY = 256 * 1024;
const WAN = /^urn:schemas-upnp-org:service:WAN(?:IP|PPP)Connection:[12]$/;

/** Private Adresse oder Anschluss ohne eigene IPv4 (100.64.0.0/10): von aussen nicht erreichbar. */
export function isPrivateIpv4(ip: string): boolean {
  if (!net.isIPv4(ip)) return false;
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

const escapeXml = (s: string): string => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
const tag = (xml: string, name: string): string | null => new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([^<]*)<`).exec(xml)?.[1]?.trim() ?? null;

async function request(url: string, init: RequestInit = {}): Promise<{ status: number; text: string }> {
  const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
  let size = 0;
  const parts: Uint8Array[] = [];
  for await (const chunk of res.body ?? []) {
    size += (chunk as Uint8Array).length;
    if (size > MAX_BODY) throw new Error('Antwort des Routers ist zu gross');
    parts.push(chunk as Uint8Array);
  }
  return { status: res.status, text: Buffer.concat(parts).toString('utf8') };
}

/** Beschreibung des Routers lesen und die Steueradresse finden - nur auf demselben Geraet. */
export async function openGateway(location: string, router: string, localAddress: string): Promise<Gateway | null> {
  const base = new URL(location);
  if (base.protocol !== 'http:' || base.hostname !== router || !isPrivateIpv4(router)) return null;
  const { status, text } = await request(base.href);
  if (status !== 200) return null;
  for (const [, block] of text.matchAll(/<service>([\s\S]*?)<\/service>/g)) {
    const type = tag(block!, 'serviceType');
    const path = tag(block!, 'controlURL');
    if (!type || !path || !WAN.test(type)) continue;
    const control = new URL(path, base);
    if (control.origin !== base.origin) continue;
    return new SoapGateway(control.href, type, localAddress);
  }
  return null;
}

class SoapGateway implements Gateway {
  constructor(private readonly url: string, private readonly type: string, readonly localAddress: string) {}

  private async call(action: string, args: Array<[string, string | number]> = []): Promise<string> {
    const body = `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${this.type}">${args.map(([k, v]) => `<${k}>${escapeXml(String(v))}</${k}>`).join('')}</u:${action}></s:Body></s:Envelope>`;
    const { status, text } = await request(this.url, { method: 'POST', headers: { 'content-type': 'text/xml; charset="utf-8"', soapaction: `"${this.type}#${action}"` }, body });
    if (status !== 200) throw new UpnpError(Number(tag(text, 'errorCode') ?? 0), (tag(text, 'errorDescription') ?? `Der Router antwortet ${status}`).slice(0, 120));
    return text;
  }

  async externalAddress(): Promise<string | null> {
    const ip = tag(await this.call('GetExternalIPAddress'), 'NewExternalIPAddress');
    return ip && net.isIPv4(ip) ? ip : null;
  }

  async get(port: number, protocol: Protocol): Promise<Mapping | null> {
    try {
      const xml = await this.call('GetSpecificPortMappingEntry', [['NewRemoteHost', ''], ['NewExternalPort', port], ['NewProtocol', protocol.toUpperCase()]]);
      return { client: tag(xml, 'NewInternalClient') ?? '', port: Number(tag(xml, 'NewInternalPort')), description: tag(xml, 'NewPortMappingDescription') ?? '' };
    } catch (err) {
      if (err instanceof UpnpError && err.code === 714) return null;
      throw err;
    }
  }

  async add(port: number, protocol: Protocol, description: string, leaseSeconds: number): Promise<void> {
    await this.call('AddPortMapping', [
      ['NewRemoteHost', ''], ['NewExternalPort', port], ['NewProtocol', protocol.toUpperCase()], ['NewInternalPort', port],
      ['NewInternalClient', this.localAddress], ['NewEnabled', 1], ['NewPortMappingDescription', description], ['NewLeaseDuration', leaseSeconds],
    ]);
  }

  async remove(port: number, protocol: Protocol): Promise<void> {
    await this.call('DeletePortMapping', [['NewRemoteHost', ''], ['NewExternalPort', port], ['NewProtocol', protocol.toUpperCase()]]);
  }
}

/** Netze fuer Container und virtuelle Maschinen: dort steht nie der Router, aber ein Spielserver koennte sich als einer ausgeben. */
// Ein externer Hyper-V-Switch heisst ebenfalls "vEthernet (...)" und fuehrt ins Heimnetz: nur die internen auslassen
export const INTERNAL_NIC = /^(?:docker|br-|veth[0-9a-f]|virbr|podman|cni|[Tt]ailscale|vEthernet \((?:Default Switch|WSL|nat))/;

/** Router suchen: ueber jede private Netzwerkkarte, damit ein VPN die Suche nicht verschluckt. */
export async function findGateway(waitMs = 2_500): Promise<Gateway | null> {
  const locals = Object.entries(os.networkInterfaces()).filter(([name]) => !INTERNAL_NIC.test(name)).flatMap(([, l]) => l ?? []).filter((a) => a.family === 'IPv4' && !a.internal && isPrivateIpv4(a.address)).map((a) => a.address);
  const answers: Array<{ location: string; router: string; local: string }> = [];
  await Promise.all(locals.map((local) => new Promise<void>((resolve) => {
    const socket = dgram.createSocket('udp4');
    const done = (): void => {
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // schon zu
      }
      resolve();
    };
    const timer = setTimeout(done, waitMs);
    socket.on('error', done);
    socket.on('message', (data, from) => {
      const location = /^location:\s*(\S+)/im.exec(data.toString('latin1'))?.[1];
      if (location && answers.length < 20) answers.push({ location, router: from.address, local });
    });
    socket.bind(0, local, () => {
      for (const st of ['urn:schemas-upnp-org:device:InternetGatewayDevice:1', 'urn:schemas-upnp-org:device:InternetGatewayDevice:2']) {
        socket.send(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: ${st}\r\n\r\n`, 1900, '239.255.255.250', () => {});
      }
    });
  })));
  for (const a of answers) {
    const gateway = await openGateway(a.location, a.router, a.local).catch(() => null);
    if (gateway) return gateway;
  }
  return null;
}
