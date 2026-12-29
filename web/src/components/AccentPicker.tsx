import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ACCENTS, useAccentChoice, type Accent } from '../lib/accent';
import { api } from '../lib/api';
import { t } from '../lib/i18n';

/** Profil: jeder Benutzer waehlt seine eigene Akzentfarbe. */
export function AccentPicker() {
  const qc = useQueryClient();
  const { own, standard } = useAccentChoice();
  const save = useMutation({
    mutationFn: (accent: Accent | null) => api('/auth/preferences', { method: 'PUT', body: { accent } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['preferences'] }),
  });
  return (
    <div className="p-6 rounded-2xl border border-seam bg-rack space-y-3">
      <div>
        <h2 className="text-lg font-bold text-ink">{t('accent.title')}</h2>
        <p className="text-xs text-dim mt-1">{t('accent.hint')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {(Object.keys(ACCENTS) as Accent[]).map((name) => (
          <button key={name} type="button" onClick={() => save.mutate(name)} aria-pressed={own === name} aria-label={t(`accent.${name}`)} title={t(`accent.${name}`)}
            className={`size-8 rounded-full border-2 ${(own ?? standard) === name ? 'border-ink' : 'border-transparent'}`} style={{ background: ACCENTS[name][0] }} />
        ))}
        <button type="button" onClick={() => save.mutate(null)} className={`text-sm rounded-md border px-3 h-8 ${own === null ? 'border-ink text-ink' : 'border-seam text-dim hover:text-ink'}`}>{t('accent.standard')}</button>
      </div>
    </div>
  );
}
