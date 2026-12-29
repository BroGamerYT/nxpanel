import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { t } from '../lib/i18n';

export type Role = { kind: 'main' } | { kind: 'extra'; main: string } | null;

/** Welche Aufgabe hat dieser Rechner im Verbund? Ohne Verbund: keine, dann wird auch nichts angezeigt. */
export function useClusterRole(): Role {
  const enabled = useAuth().me?.user.role === 'admin';
  const membership = useQuery({
    queryKey: ['cluster-membership'],
    queryFn: () => api<{ membership: { joined: boolean; masterUrl: string | null } }>('/admin/cluster/membership'),
    enabled, retry: false, refetchInterval: 60_000,
  });
  const nodes = useQuery({
    queryKey: ['cluster-nodes'],
    queryFn: () => api<{ nodes: unknown[] }>('/admin/cluster/nodes'),
    enabled, retry: false, refetchInterval: 60_000,
  });
  const m = membership.data?.membership;
  if (m?.joined) return { kind: 'extra', main: (m.masterUrl ?? '').replace(/^https?:\/\//, '') };
  return nodes.data?.nodes?.length ? { kind: 'main' } : null;
}

/** Kurze Zeile in der Seitenleiste. */
export function ClusterRoleNote({ mobile = false }: { mobile?: boolean }) {
  const role = useClusterRole();
  if (!role) return null;
  return (
    <Link to="/admin/hosts" className={`${mobile ? 'block' : 'hidden lg:block'} px-3 py-1 text-xs text-dim hover:text-ink`}>
      <span className="font-medium text-ink">{role.kind === 'main' ? t('clusterRole.main') : t('clusterRole.extra')}</span>
      {role.kind === 'extra' && <span className="block truncate">{t('clusterRole.connectedTo', { host: role.main })}</span>}
    </Link>
  );
}
