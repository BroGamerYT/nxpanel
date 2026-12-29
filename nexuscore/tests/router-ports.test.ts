import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostDriver } from '../src/drivers/interface.js';
import { applyShareArgs } from '../src/cli-share.js';
import { saveServerMeta } from '../src/http/routes/settings.js';
import { EventBus } from '../src/protocol/events.js';
import { ServerRegistry } from '../src/store/registry.js';
import { LEASE_S, RouterPorts, routerStates } from '../src/system/router-ports.js';
import { INTERNAL_NIC, isPrivateIpv4, openGateway, UpnpError, type Gateway, type Mapping } from '../src/system/upnp.js';
import { NodeLimits } from '../src/tunnel/limits.js';

const ME = '192.168.0.20';

function router() {
  const table = new Map<string, Mapping & { lease?: number }>();
  const state = { external: '203.0.113.9' as string | null, error: 0, permanentOnly: false };
  const gateway: Gateway = {
    localAddress: ME,
    externalAddress: async () => state.external,
    get: async (port, protocol) => table.get(`${port}/${protocol}`) ?? null,
    add: async (port, protocol, description, lease) => {
      if (state.error) throw new UpnpError(state.error, 'nein');
      if (state.permanentOnly && lease) throw new UpnpError(725, 'nur dauerhaft');
      table.set(`${port}/${protocol}`, { client: ME, port, description, lease });
    },
    remove: async (port, protocol) => void table.delete(`${port}/${protocol}`),
  };
  return { table, state, gateway };
}

describe('Ports am Router', () => {
  let dir: string;
  let registry: ServerRegistry;
  let running: Set<string>;
  let r: ReturnType<typeof router>;
  let find: ReturnType<typeof vi.fn<() => Promise<Gateway | null>>>;
  let ports: RouterPorts;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'nx-router-'));
    registry = await ServerRegistry.open(dir);
    await registry.add({
      id: 's1', name: 's1', game: 'x', executable: 'x', args: [], workingDir: dir,
      ports: [{ name: 'game', hostPort: 25565, protocol: 'udp' }, { name: 'rcon', hostPort: 25575, protocol: 'tcp' }, { name: 'query', hostPort: 27015, protocol: 'udp' }],
    });
    running = new Set(['s1']);
    r = router();
    find = vi.fn(async () => r.gateway as Gateway | null);
    routerStates.clear();
    ports = new RouterPorts({ registry, bus: new EventBus(), driver: { listServers: async () => [{ id: 's1', status: running.has('s1') ? 'running' : 'offline' }] } as unknown as HostDriver, find });
  });
  afterEach(async () => {
    ports.stop();
    registry.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  });
  const on = (value = true) => saveServerMeta(registry, 's1', { routerPorts: value });

  it('ausgeschaltet (Standard) wird nicht einmal ein Router gesucht', async () => {
    await ports.sync();
    expect(find).not.toHaveBeenCalled();
  });

  it('oeffnet nur Spielports mit Ablauf und schliesst sie, sobald der Server aus ist', async () => {
    on();
    await ports.sync();
    expect([...r.table.keys()].sort()).toEqual(['25565/udp', '27015/udp']);
    expect(r.table.get('25565/udp')!.lease).toBe(LEASE_S);
    expect(routerStates.get('s1')).toBe('open');
    running.clear();
    await ports.sync();
    expect(r.table.size).toBe(0);
    expect(routerStates.has('s1')).toBe(false);
  });

  it('raeumt auch nach einem Neustart des Cores und nach dem Ausschalten auf', async () => {
    on();
    await ports.sync();
    on(false);
    const next = new RouterPorts({ registry, bus: new EventBus(), driver: { listServers: async () => [{ id: 's1', status: 'running' }] } as unknown as HostDriver, find });
    await next.sync();
    expect(r.table.size).toBe(0);
  });

  it('fasst fremde und von Hand angelegte Freigaben nicht an', async () => {
    on();
    r.table.set('25565/udp', { client: ME, port: 25565, description: 'Thebus' });
    r.table.set('27015/udp', { client: '192.168.0.99', port: 27015, description: 'NexusCore' });
    await ports.sync();
    expect(routerStates.get('s1')).toBe('taken');
    running.clear();
    await ports.sync();
    expect(r.table.get('25565/udp')!.description).toBe('Thebus');
    expect(r.table.get('27015/udp')!.client).toBe('192.168.0.99');
  });

  it('eine passende eigene Freigabe gilt als offen', async () => {
    on();
    for (const p of [25565, 27015]) r.table.set(`${p}/udp`, { client: ME, port: p, description: 'von Hand' });
    await ports.sync();
    expect(routerStates.get('s1')).toBe('open');
    expect(registry.getSetting('router.ports') ?? []).toEqual([]);
  });

  it('meldet, warum es nicht geht', async () => {
    on();
    r.state.error = 606;
    await ports.sync();
    expect(routerStates.get('s1')).toBe('refused');
    r.state.error = 718;
    await ports.sync();
    expect(routerStates.get('s1')).toBe('taken');
    r.state.error = 0;
    r.state.external = '100.70.1.2';
    await ports.sync();
    expect(routerStates.get('s1')).toBe('no_public_ip');
    find.mockResolvedValue(null);
    await ports.sync();
    expect(routerStates.get('s1')).toBe('no_router');
  });

  it('Router ohne Ablaufzeit bekommen eine dauerhafte Freigabe', async () => {
    on();
    r.state.permanentOnly = true;
    await ports.sync();
    expect(r.table.get('25565/udp')!.lease).toBe(0);
  });
});

describe('UPnP', () => {
  afterEach(() => vi.unstubAllGlobals());
  const TYPE = 'urn:schemas-upnp-org:service:WANIPConnection:1';
  const desc = (control: string) => `<root><service><serviceType>urn:x:Any:1</serviceType><controlURL>/any</controlURL></service><service><serviceType>${TYPE}</serviceType><controlURL>${control}</controlURL></service></root>`;

  it('spricht nur mit dem Geraet, das geantwortet hat, und nur im privaten Netz', async () => {
    const f = vi.fn(async () => new Response(desc('http://192.168.0.66/c')));
    vi.stubGlobal('fetch', f);
    expect(await openGateway('http://192.168.0.66/d.xml', '192.168.0.1', ME)).toBeNull();
    expect(await openGateway('http://8.8.8.8/d.xml', '8.8.8.8', ME)).toBeNull();
    expect(await openGateway('http://127.0.0.1/d.xml', '127.0.0.1', ME)).toBeNull();
    expect(f).not.toHaveBeenCalled();
    expect(await openGateway('http://192.168.0.1:49000/d.xml', '192.168.0.1', ME)).toBeNull();
  });

  it('liest, legt an und versteht Fehler', async () => {
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (!init.method) return new Response(desc('/ctl'));
      sent.push(`${url} ${String(init.body)}`);
      if (String(init.body).includes('GetSpecific')) return new Response('<e><errorCode>714</errorCode></e>', { status: 500 });
      if (String(init.body).includes('GetExternal')) return new Response('<a><u:NewExternalIPAddress xmlns:u="urn:x">203.0.113.9</u:NewExternalIPAddress></a>');
      return new Response('<e><errorCode>718</errorCode><errorDescription>ConflictInMappingEntry</errorDescription></e>', { status: 500 });
    });
    const g = (await openGateway('http://192.168.0.1:49000/d.xml', '192.168.0.1', ME))!;
    expect(await g.externalAddress()).toBe('203.0.113.9');
    expect(await g.get(25565, 'udp')).toBeNull();
    await expect(g.add(25565, 'udp', 'a<b', 60)).rejects.toMatchObject({ code: 718 });
    expect(sent.at(-1)).toContain('http://192.168.0.1:49000/ctl');
    expect(sent.at(-1)).toContain('a&#60;b');
  });

  it('sucht nicht in Netzen fuer Container und virtuelle Maschinen', () => {
    expect(['docker0', 'br-1a2b3c', 'veth12ab', 'virbr0', 'Tailscale', 'vEthernet (Default Switch)', 'vEthernet (WSL (Hyper-V firewall))'].every((n) => INTERNAL_NIC.test(n))).toBe(true);
    expect(['eth0', 'ens18', 'br0', 'vmbr0', 'WLAN 2', 'Ethernet 4', 'vEthernet (Extern)', 'en0'].some((n) => INTERNAL_NIC.test(n))).toBe(false);
  });

  it('erkennt Anschluesse ohne eigene Adresse', () => {
    expect(['10.0.0.1', '100.64.0.1', '172.16.0.1', '192.168.1.1'].every(isPrivateIpv4)).toBe(true);
    expect(['203.0.113.9', '100.128.0.1', '172.32.0.1', 'x'].some(isPrivateIpv4)).toBe(false);
  });
});

describe('Erlaubnis des Zusatzrechners', () => {
  it('der Hauptrechner darf nur mit --router an einschalten, ausschalten immer', async () => {
    const settings = new Map<string, unknown>([['cluster.servers', ['c1']]]);
    const limits = new NodeLimits({
      registry: { getSetting: (k: string) => settings.get(k), setSetting: (k: string, v: unknown) => void settings.set(k, v), deleteSetting: () => {}, list: () => [{ id: 'c1' }], get: (id: string) => (id === 'c1' ? { id } : undefined), audit: () => {} } as never,
      driver: { listServers: async () => [] } as never, loadEggs: async () => [], canEnforce: () => false,
    });
    const inject = vi.fn(async () => ({ status: 200, body: '{}', headers: {} }));
    const patch = async (routerPorts: boolean) => (await limits.handle({ method: 'PATCH', url: '/core/v1/servers/c1/manage/general', headers: {}, body: JSON.stringify({ routerPorts }) } as never, inject as never)).status;
    const base = { eggs: '*' as const, maxRamMb: 1, maxCpuPercent: 1, allowManage: true };
    limits.set(base);
    expect(await patch(true)).toBe(409);
    expect(await patch(false)).toBe(200);
    expect(inject).toHaveBeenCalledOnce();
    limits.set({ ...base, ...applyShareArgs(base, ['--router', 'an']) });
    expect(await patch(true)).toBe(200);
  });
});
