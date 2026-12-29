import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { formatMb } from '../lib/status';
import { t } from '../lib/i18n';
import type { HostRow } from '../lib/types';
import { Bar } from './Dashboard';

interface Node { nodeId: string; name: string; online: boolean; rttMs: number | null }

/**
 * Die Zusatzrechner auf der Startseite des Hauptrechners. Erreichbarkeit und Antwortzeit kommen direkt aus dem Tunnel,
 * die Auslastung aus der Host-Abfrage (wird dort jede Minute erneuert).
 */
export function ClusterOverview({ hosts, enabled }: { hosts: HostRow[]; enabled: boolean }) {
  const nodes = useQuery({
    queryKey: ['cluster-nodes'],
    queryFn: () => api<{ nodes: Node[] }>('/admin/cluster/nodes'),
    enabled, retry: false, refetchInterval: 10_000,
  }).data?.nodes ?? [];

  const hostOf = (n: Node) => hosts.find((h) => h.address === `tunnel://${n.nodeId}`);
  const rows = [
    ...nodes.map((n) => ({ key: n.nodeId, name: hostOf(n)?.name ?? n.name, online: n.online, rttMs: n.rttMs, host: hostOf(n) })),
    // Direkt gekoppelte Cores haben keinen Tunnel, also auch keine Antwortzeit
    ...hosts.filter((h) => h.type === 'core').map((h) => ({ key: h.id, name: h.name, online: h.status === 'online', rttMs: null, host: h })),
  ];
  if (!rows.length) return null;

  return (
    <section className="mb-4 rounded-lg border border-seam bg-rack p-4" aria-label={t('clusterOverview.title')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium text-sm">{t('clusterOverview.title')}</h2>
        <Link to="/admin/hosts" className="text-xs text-dim hover:text-amber">
          {t('clusterOverview.online', { online: rows.filter((r) => r.online).length, count: rows.length })}
        </Link>
      </div>
      <ul className="mt-2 divide-y divide-seam">
        {rows.map((r) => {
          const h = r.online ? r.host : undefined;
          return (
            <li key={r.key} className="grid gap-x-4 gap-y-1 py-2 text-xs sm:grid-cols-[minmax(9rem,1.2fr)_6rem_1fr_1fr_6rem] sm:items-center">
              <span className="flex items-center gap-2 min-w-0">
                <span className={`size-2.5 rounded-full shrink-0 ${r.online ? 'bg-led-run' : 'bg-led-stop'}`} aria-hidden />
                <span className="truncate text-sm text-ink">{r.name}</span>
              </span>
              <span className="text-dim font-mono">
                {!r.online ? t('clusterOverview.off') : r.rttMs === null ? t('clusterOverview.on') : `${r.rttMs} ms`}
              </span>
              {h ? (
                <>
                  <span className="text-dim">CPU {Math.round(h.cpuPercent)} %<Bar pct={h.cpuPercent / 100} className="mt-1" /></span>
                  <span className="text-dim">
                    RAM {formatMb(h.ramUsedMb)} / {formatMb(h.ramTotalMb)}
                    <Bar pct={h.ramTotalMb ? h.ramUsedMb / h.ramTotalMb : 0} className="mt-1" />
                  </span>
                  <span className="text-dim sm:text-right">{t('clusterOverview.servers', { count: h.servers })}</span>
                </>
              ) : (
                <span className="text-dim sm:col-span-3">{!r.host ? t('clusterOverview.notLinked') : ''}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
