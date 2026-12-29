import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { t } from '../lib/i18n';
import type { HostRow } from '../lib/types';
import { Button, ErrorBox } from './ui';

interface Node { nodeId: string; online: boolean; coreVersion: string | null }

/** Welche Version ein Zusatzrechner hat und ob er vom Hauptrechner aus aktualisiert werden kann. */
export function useNodeVersions() {
  const nodes = useQuery({ queryKey: ['cluster-nodes'], queryFn: () => api<{ nodes: Node[] }>('/admin/cluster/nodes'), retry: false, refetchInterval: 10_000 });
  const own = useQuery({ queryKey: ['core-version'], queryFn: () => api<{ current: string }>('/admin/core-update'), retry: false });
  return (host: HostRow) => {
    const node = nodes.data?.nodes?.find((n) => host.address === `tunnel://${n.nodeId}`);
    const version = node?.coreVersion ?? null;
    const target = own.data?.current ?? null;
    const older = !!version && !!target && version.localeCompare(target, undefined, { numeric: true }) < 0;
    return { version, target, manual: older && node!.online && host.offer?.update !== true, outdated: older && node!.online && host.offer?.update === true };
  };
}

/** Update anstossen; laufen dort Server, wird vorher gefragt. false: abgebrochen. */
async function start(host: HostRow): Promise<boolean> {
  const call = (force: boolean) => api(`/admin/hosts/${host.id}/update`, { method: 'POST', body: { force } });
  try {
    await call(false);
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== 'servers_running') throw err;
    if (!window.confirm(t('nodeUpdate.force', { name: host.name, message: err.message }))) return false;
    await call(true);
  }
  return true;
}

/** Was der Zusatzrechner zum laufenden Update meldet - auch ein Fehlschlag, sonst bliebe er am Hauptrechner unsichtbar. */
export function NodeUpdateStatus({ host }: { host: HostRow }) {
  const q = useQuery({
    queryKey: ['node-update', host.id],
    queryFn: () => api<{ state: string; message: string | null }>(`/admin/hosts/${host.id}/update`),
    retry: false,
    refetchInterval: 4000,
  });
  const s = q.data;
  if (!s || s.state === 'idle') return null;
  if (s.state === 'failed') return <ErrorBox>{t('nodeUpdate.failed', { message: s.message ?? '' })}</ErrorBox>;
  return <p className="text-xs text-dim">{s.message ?? t('nodeUpdate.running')}</p>;
}

export function NodeUpdateButton({ hosts, label }: { hosts: HostRow[]; label: string }) {
  const qc = useQueryClient();
  const run = useMutation({
    mutationFn: async () => {
      const failed: string[] = [];
      let started = 0;
      for (const host of hosts) {
        await start(host).then((ok) => (started += ok ? 1 : 0), (e: Error) => failed.push(`${host.name}: ${e.message}`));
      }
      if (failed.length) throw new Error(failed.join(' · '));
      return started;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['cluster-nodes'] }),
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button variant="quiet" busy={run.isPending} onClick={() => run.mutate()}>
        <Download className="size-3.5" /> {label}
      </Button>
      {run.isSuccess && run.data > 0 && <span className="text-xs text-dim">{t('nodeUpdate.running')}</span>}
      {run.error && <ErrorBox>{(run.error as Error).message}</ErrorBox>}
    </span>
  );
}
