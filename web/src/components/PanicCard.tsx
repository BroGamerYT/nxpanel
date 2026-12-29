import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { OctagonAlert } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { t } from '../lib/i18n';
import { Button, ErrorBox } from './ui';

interface State {
  active: { since: string; blockExternal: boolean; disconnectNodes: boolean; allowLan: boolean; allow: string[] } | null;
  yourAddress: string;
}

const actions = ['blockExternal', 'logoutOthers', 'disconnectNodes', 'stopServers'] as const;

/** Not-Aus (nur Administratoren): per Haken waehlen, was passiert. */
export function PanicCard() {
  const qc = useQueryClient();
  const [picked, setPicked] = useState<Record<string, boolean>>({ blockExternal: true, logoutOthers: true });
  const [allowLan, setAllowLan] = useState(true);
  const [allow, setAllow] = useState('');
  const state = useQuery<State>({ queryKey: ['panic'], queryFn: () => api('/admin/panic'), refetchInterval: 15_000 });
  const reload = () => qc.invalidateQueries({ queryKey: ['panic'] });
  const on = useMutation({
    mutationFn: () => api('/admin/panic', { method: 'POST', body: { ...picked, allowLan, allow: allow.split(/[\s,;]+/).filter(Boolean) } }),
    onSettled: reload,
  });
  const off = useMutation({ mutationFn: () => api('/admin/panic', { method: 'DELETE' }), onSettled: reload });
  const error = on.error ?? off.error;
  const active = state.data?.active;

  return (
    <section className={`bg-rack border rounded-xl p-4 space-y-3 ${active ? 'border-rose-500' : 'border-seam'}`}>
      <h2 className="text-base font-semibold text-ink flex items-center gap-2"><OctagonAlert className="size-4 text-rose-400" />{t('panic.title')}</h2>
      {error && <ErrorBox>{error instanceof ApiError ? error.message : String(error)}</ErrorBox>}
      {active ? (
        <>
          <p className="text-sm text-rose-400">{t('panic.active')} {new Date(active.since).toLocaleString()}</p>
          <ul className="text-sm text-dim list-disc pl-5">
            {active.blockExternal && <li>{t('panic.blockExternal')}{active.allowLan && ` (${t('panic.lanAllowed')})`}{active.allow.length > 0 && `: ${active.allow.join(', ')}`}</li>}
            {active.disconnectNodes && <li>{t('panic.disconnectNodes')}</li>}
          </ul>
          <Button onClick={() => off.mutate()} busy={off.isPending}>{t('panic.off')}</Button>
        </>
      ) : (
        <>
          <p className="text-sm text-dim">{t('panic.hint')}</p>
          {actions.map((a) => (
            <label key={a} className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={picked[a] ?? false} onChange={(e) => setPicked({ ...picked, [a]: e.target.checked })} />
              {t(`panic.${a}`)}
            </label>
          ))}
          {picked.blockExternal && (
            <div className="border-l-2 border-seam pl-3 space-y-2">
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={allowLan} onChange={(e) => setAllowLan(e.target.checked)} />
                {t('panic.allowLan')}
              </label>
              <label className="block text-sm text-dim">
                {t('panic.allow')}
                <input value={allow} onChange={(e) => setAllow(e.target.value)} className="mt-1 w-full rounded-md bg-rack-2 border border-seam px-2 py-1 text-ink font-mono" />
              </label>
              <p className="text-xs text-dim">{t('panic.yourAddress')}: <span className="font-mono">{state.data?.yourAddress}</span>. {t('panic.proxy')}</p>
            </div>
          )}
          <Button onClick={() => { if (window.confirm(t('panic.confirm'))) on.mutate(); }} busy={on.isPending}>{t('panic.on')}</Button>
        </>
      )}
    </section>
  );
}
