import type { FastifyRequest } from 'fastify';

/**
 * Entfernt ein IPv4-mapped IPv6-Praefix (`::ffff:1.2.3.4` -> `1.2.3.4`).
 */
export function normalizeIp(ip: string): string {
  const trimmed = ip.trim();
  return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

/**
 * Prueft, ob eine IP zu einem lokalen / privaten Netz gehoert (Loopback, RFC1918, Link-Local, ULA).
 * Proxy-Header werden NUR akzeptiert, wenn die direkte TCP-Verbindung aus so einem Netz kommt.
 */
export function isPrivateIp(raw: string | undefined): boolean {
  if (!raw) return false;
  const ip = normalizeIp(raw).toLowerCase();
  if (ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('127.') || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  return false;
}

function headerStr(val: string | string[] | undefined): string | null {
  if (typeof val === 'string' && val.trim()) return val.trim();
  if (Array.isArray(val) && typeof val[0] === 'string' && val[0].trim()) return val[0].trim();
  return null;
}

/**
 * Ermittelt die echte Client-IP hinter einem lokalen/LAN-Reverse-Proxy (z. B. Nginx, Traefik, Caddy, Cloudflare).
 * Bei direkter oeffentlicher Verbindung werden Proxy-Header ignoriert (Schutz vor IP-Spoofing).
 */
export function clientIp(req: FastifyRequest): string {
  const peer = req.socket?.remoteAddress;
  if (isPrivateIp(peer)) {
    const cf = headerStr(req.headers['cf-connecting-ip']);
    if (cf) return normalizeIp(cf);

    const xff = headerStr(req.headers['x-forwarded-for']);
    if (xff) {
      const parts = xff.split(',').map((p) => normalizeIp(p)).filter(Boolean);
      // Erste oeffentliche IP in der Kette bevorzugen, sonst den ersten Eintrag
      const pub = parts.find((p) => !isPrivateIp(p));
      if (pub) return pub;
      if (parts[0]) return parts[0];
    }

    const real = headerStr(req.headers['x-real-ip']);
    if (real) return normalizeIp(real);
  }
  return normalizeIp(req.ip || peer || '');
}
