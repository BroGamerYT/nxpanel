import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Lock } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { t } from '../lib/i18n';
import { Button, ErrorBox } from './ui';

interface Entry { kind: 'login' | 'connection'; address: string; usernames: string[]; attempts: number; lastAt: string; lockedSeconds: number }

/** Fehlgeschlagene Anmeldungen und Sperren (nur Administratoren), mit Entsperren. */
export function LockoutsCard() {
  const qc = useQueryClient();
  const list = useQuery<{ entries: Entry[] }>({ queryKey: ['lockouts'], queryFn: () => api('/admin/lockouts'), refetchInterval: 10_000 });
  const unlock = useMutation({
    mutationFn: (e: Entry) => api('/admin/lockouts/unlock', { method: 'POST', body: { kind: e.kind, address: e.address } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['lockouts'] }),
  });
  const entries = list.data?.entries ?? [];

  return (
    <section className="bg-rack border border-seam rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-base font-semibold text-ink flex items-center gap-2"><Lock className="size-4 text-amber" />{t('lockouts.title')}</h2>
        <Link to="/admin/audit" className="text-xs text-dim hover:text-amber">{t('lockouts.history')}</Link>
      </div>
      {unlock.error && <ErrorBox>{unlock.error instanceof ApiError ? unlock.error.message : String(unlock.error)}</ErrorBox>}
      {entries.length === 0 ? (
        <p className="text-sm text-dim">{t('lockouts.none')}</p>
      ) : (
        <ul className="divide-y divide-seam">
          {entries.map((e) => (
            <li key={`${e.kind}:${e.address}`} className="py-2 flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0 text-sm">
                <div className="font-mono text-ink break-all">{e.address}</div>
                <div className="text-xs text-dim">
                  {e.usernames.length > 0 && <>{t('lockouts.user')}: {e.usernames.join(', ')} · </>}
                  {t('lockouts.attempts')}: {e.attempts} · {t('lockouts.last')}: {new Date(e.lastAt).toLocaleString()}
                  {e.kind === 'connection' && <> · {t('lockouts.connection')}</>}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className={`text-xs ${e.lockedSeconds > 0 ? 'text-rose-400' : 'text-dim'}`}>
                  {e.lockedSeconds > 0 ? `${t('lockouts.locked')} ${Math.ceil(e.lockedSeconds / 60)} min` : t('lockouts.open')}
                </span>
                <Button onClick={() => unlock.mutate(e)} disabled={unlock.isPending}>{e.lockedSeconds > 0 ? t('lockouts.unlock') : t('lockouts.reset')}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
