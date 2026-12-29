import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { intlLocale } from '../lib/i18n';
import { Button, ErrorBox, Spinner } from './ui';

interface View {
  enabled: boolean;
  asked: boolean;
  url: string;
  lastSent: number | null;
  preview: Record<string, unknown>;
  received: { installations: number; groups: Record<string, Record<string, number>> } | null;
}

const TITLES: Record<string, [string, string]> = {
  version: ['Version', 'Version'], os: ['System', 'System'], cores: ['CPU-Kerne', 'CPU cores'], ramGb: ['Arbeitsspeicher (GB)', 'Memory (GB)'],
  country: ['Land', 'Country'], games: ['Server je Spiel', 'Servers per game'], hours: ['Laufstunden je Spiel', 'Running hours per game'],
};

/** Admin-Hub: anonyme Telemetrie. Standard ist aus; hier steht genau, was gesendet wird. */
export function TelemetryCard() {
  const de = String(intlLocale()).startsWith('de');
  const tr = (a: string, b: string): string => (de ? a : b);
  const qc = useQueryClient();
  const view = useQuery({ queryKey: ['telemetry'], queryFn: () => api<View>('/admin/telemetry') });
  const set = useMutation({
    mutationFn: (enabled: boolean) => api('/admin/telemetry', { method: 'PUT', body: { enabled } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['telemetry'] }),
  });
  const download = useMutation({
    mutationFn: () => api<{ markdown: string }>('/admin/telemetry/export'),
    onSuccess: ({ markdown }) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }));
      a.download = 'nexuscore-statistik.md';
      a.click();
      URL.revokeObjectURL(a.href);
    },
  });
  if (view.isLoading) return <Spinner />;
  if (!view.data) return <ErrorBox>{(view.error as Error)?.message}</ErrorBox>;
  const d = view.data;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-seam bg-rack p-5 space-y-3">
        <h2 className="text-lg font-semibold">{tr('Telemetrie', 'Telemetry')}</h2>
        <p className="text-sm text-dim">
          {tr(
            'Hilft bei der Unterstützung und Weiterentwicklung der Software. Gesendet werden höchstens einmal am Tag Version, System, grobe Hardwareklasse und die Spiele – keine Namen, Pfade oder Spieler. Beim Senden sieht der Empfänger deine IP-Adresse; er speichert nur das Land. Die zufällige Kennung wechselt alle 90 Tage.',
            'Helps with support and further development. At most once a day: version, system, rough hardware class and games – no names, paths or players. The receiver sees your IP address while sending; it stores only the country. The random id changes every 90 days.',
          )}
        </p>
        {!d.asked && <p className="text-sm text-amber">{tr('Noch nicht entschieden – bis dahin wird nichts gesendet.', 'Not decided yet – nothing is sent until then.')}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant={d.enabled ? 'quiet' : 'primary'} busy={set.isPending} onClick={() => set.mutate(!d.enabled)}>
            {d.enabled ? tr('Ausschalten', 'Switch off') : tr('Einschalten', 'Switch on')}
          </Button>
          {!d.asked && <Button variant="quiet" busy={set.isPending} onClick={() => set.mutate(false)}>{tr('Nein, danke', 'No, thanks')}</Button>}
          <span className="text-sm text-dim">{d.enabled ? tr('An', 'On') : tr('Aus', 'Off')} · {d.url || tr('keine Zieladresse', 'no target address')}</span>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-ink">{tr('Genau das würde gesendet', 'This is exactly what would be sent')}</summary>
          <pre className="mt-2 overflow-auto rounded-md border border-seam bg-black/40 p-3 text-xs font-mono">{JSON.stringify(d.preview, null, 2)}</pre>
        </details>
        {set.error && <ErrorBox>{(set.error as Error).message}</ErrorBox>}
      </section>

      {d.received && (
        <section className="rounded-xl border border-seam bg-rack p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{tr('Empfangen (30 Tage)', 'Received (30 days)')}: {d.received.installations}</h2>
            <div className="flex gap-2">
              <Button variant="quiet" busy={download.isPending} onClick={() => download.mutate()}>Markdown</Button>
              <Button variant="quiet" onClick={() => window.print()}>PDF</Button>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {Object.entries(d.received.groups).map(([group, values]) => {
              const rows = Object.entries(values).sort((a, b) => b[1] - a[1]).slice(0, 10);
              const max = rows[0]?.[1] || 1;
              return (
                <div key={group} className="space-y-1">
                  <h3 className="text-sm font-semibold">{TITLES[group]?.[de ? 0 : 1] ?? group}</h3>
                  {rows.length === 0 && <p className="text-xs text-dim">–</p>}
                  {rows.map(([name, n]) => (
                    <div key={name} className="text-xs">
                      <div className="flex justify-between"><span>{name}</span><span className="tabular-nums text-dim">{n}</span></div>
                      <div className="h-1.5 rounded bg-rack-2"><div className="h-full rounded bg-amber" style={{ width: `${(n / max) * 100}%` }} /></div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
