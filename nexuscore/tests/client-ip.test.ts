import { describe, expect, it } from 'vitest';
import type { FastifyRequest } from 'fastify';
import { clientIp, isPrivateIp, normalizeIp } from '../src/http/client-ip.js';

function fakeReq(opts: { peer?: string; ip?: string; headers?: Record<string, string> }): FastifyRequest {
  return {
    ip: opts.ip ?? opts.peer ?? '127.0.0.1',
    socket: { remoteAddress: opts.peer ?? '127.0.0.1' },
    headers: opts.headers ?? {},
  } as unknown as FastifyRequest;
}

describe('clientIp', () => {
  it('erkennt lokale und private Netze inkl. IPv4-mapped IPv6', () => {
    expect(isPrivateIp('127.0.0.1')).toBe(true);
    expect(isPrivateIp('::1')).toBe(true);
    expect(isPrivateIp('::ffff:10.0.0.200')).toBe(true);
    expect(isPrivateIp('192.168.1.10')).toBe(true);
    expect(isPrivateIp('172.18.0.2')).toBe(true);
    expect(isPrivateIp('203.0.113.42')).toBe(false);
    expect(normalizeIp('::ffff:203.0.113.42')).toBe('203.0.113.42');
  });

  it('liest die echte Client-IP aus X-Forwarded-For / X-Real-IP / CF-Connecting-IP hinter LAN-Proxy', () => {
    expect(
      clientIp(fakeReq({ peer: '::ffff:10.0.0.200', headers: { 'x-forwarded-for': '203.0.113.42, 10.0.0.200' } })),
    ).toBe('203.0.113.42');

    expect(
      clientIp(fakeReq({ peer: '10.0.0.200', headers: { 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '10.0.0.1' } })),
    ).toBe('198.51.100.7');

    expect(
      clientIp(fakeReq({ peer: '10.0.0.200', headers: { 'x-real-ip': '198.51.100.9' } })),
    ).toBe('198.51.100.9');
  });

  it('ignoriert Proxy-Header bei direkter oeffentlicher Verbindung (Anti-Spoofing)', () => {
    expect(
      clientIp(fakeReq({ peer: '203.0.113.10', ip: '203.0.113.10', headers: { 'x-forwarded-for': '1.2.3.4', 'cf-connecting-ip': '5.6.7.8' } })),
    ).toBe('203.0.113.10');
  });
});
