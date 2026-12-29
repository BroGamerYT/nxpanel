import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import type { HostRow } from '../lib/types';
import { RemoteServerRow, useHostServers } from './HostServers';
import { ErrorBox } from './ui';

/** Die anderen Rechner (nur fuer Administratoren abfragen). */
export function useRemoteHosts(enabled: boolean): HostRow[] {
  const q = useQuery({ queryKey: ['hosts'], queryFn: () => api<{ hosts: HostRow[] }>('/admin/hosts'), enabled, refetchInterval: 30_000 });
  return q.data?.hosts.filter((h) => h.type !== 'local') ?? [];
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
  return (
    <div className="px-3 py-2.5 space-y-2">
      {list.data?.servers.map((s) => <RemoteServerRow key={s.id} host={host} s={s} badge={host.name} />)}
      {list.data?.servers.length === 0 && <p className="text-sm text-dim">{t('remoteServers.none', { name: host.name })}</p>}
      {list.error && <ErrorBox>{host.name}: {(list.error as Error).message}</ErrorBox>}
    </div>
  );
}
