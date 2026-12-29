import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import type { HostRow } from '../lib/types';
import { RemoteServerRow, useHostServers } from './HostServers';
import { ErrorBox } from './ui';

/** Die anderen Rechner (nur fuer Administratoren abfragen). */
export function useRemoteHosts(enabled: boolean): HostRow[] {
  const q = useQuery({ queryKey: ['hosts'], queryFn: () => api<{ hosts: HostRow[] }>('/admin/hosts'), enabled, refetchInterval: 30_000 });
  // Bei Knoten weiss der Tunnel sofort, ob sie da sind - die Host-Abfrage hinkt bis zu einer Minute hinterher
  const nodes = useQuery({ queryKey: ['cluster-nodes'], queryFn: () => api<{ nodes: Array<{ nodeId: string; online: boolean }> }>('/admin/cluster/nodes'), enabled, retry: false, refetchInterval: 10_000 });
  return (q.data?.hosts.filter((h) => h.type !== 'local') ?? []).map((h) => {
    const node = nodes.data?.nodes?.find((n) => h.address === `tunnel://${n.nodeId}`);
    return node && !node.online ? { ...h, status: 'offline' as const } : h;
  });
}

/**
 * Server auf anderen Rechnern, unter der eigenen Liste. Bewusst getrennt: dieselbe Kennung kann es hier und dort geben,
 * und ein nicht erreichbarer Knoten darf die eigene Liste nicht aufhalten - deshalb je Rechner eine eigene Abfrage.
 */
export function RemoteServerList({ hosts }: { hosts: HostRow[] }) {
  if (!hosts.length) return null;
  return (
    <section className="mt-8 space-y-3" aria-label={t('remoteServers.title')}>
      <h2 className="text-sm font-semibold text-dim">{t('remoteServers.title')}</h2>
      <div className="rounded-lg border border-seam divide-y divide-seam">
        {hosts.map((h) => <HostGroup key={h.id} host={h} />)}
      </div>
    </section>
  );
}

function HostGroup({ host }: { host: HostRow }) {
  const list = useHostServers(host.id);
  // Ein ausgeschalteter Heimrechner ist kein Fehler: ruhig anzeigen statt rot
  if (host.status !== 'online') return <p className="px-3 py-2.5 text-sm text-dim">{t('remoteServers.offline', { name: host.name })}</p>;
  return (
    <div className="px-3 py-2.5 space-y-2">
      {list.data?.servers.map((s) => <RemoteServerRow key={s.id} host={host} s={s} badge={host.name} publicHost={list.data?.publicHost} />)}
      {list.data?.servers.length === 0 && <p className="text-sm text-dim">{t('remoteServers.none', { name: host.name })}</p>}
      {list.error && <ErrorBox>{host.name}: {(list.error as Error).message}</ErrorBox>}
    </div>
  );
}
