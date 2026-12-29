import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { t } from '../lib/i18n';

const COLORS: Record<string, string> = {
  yellow: 'text-yellow-300 border-yellow-400/40 bg-yellow-400/10',
  blue: 'text-sky-300 border-sky-500/40 bg-sky-500/10',
  white: 'text-white border-white/40 bg-white/10',
  green: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10',
  red: 'text-red-300 border-red-500/40 bg-red-500/10',
  violet: 'text-violet-300 border-violet-500/40 bg-violet-500/10',
};
const DOTS: Record<string, string> = { yellow: 'bg-yellow-300', blue: 'bg-sky-400', white: 'bg-white', green: 'bg-emerald-400', red: 'bg-red-400', violet: 'bg-violet-400' };
const STANDARD: Record<string, string> = { linux: 'yellow', windows: 'blue', macos: 'white' };

/** Eigene Farbwahl je System, nur in diesem Browser. */
const key = (id: string): string => `nxp-os-color-${id}`;
function stored(id: string): string | null {
  const v = localStorage.getItem(key(id));
  return v && v in COLORS ? v : null;
}

/** Auf welchem System dieser Rechner laeuft - damit man Fenster mehrerer Rechner auseinanderhaelt. */
export function OsBadge({ mobile = false }: { mobile?: boolean }) {
  const { data } = useQuery({ queryKey: ['about'], queryFn: () => api<{ platform?: { id: string; label: string } }>('/about'), staleTime: 5 * 60_000 });
  const [open, setOpen] = useState(false);
  const [, setChanged] = useState(0);
  const os = data?.platform;
  if (!os) return null;
  const color = stored(os.id) ?? STANDARD[os.id] ?? 'white';
  const choose = (name: string): void => {
    localStorage.setItem(key(os.id), name);
    setChanged((n) => n + 1);
    setOpen(false);
  };
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${mobile ? 'justify-start' : 'justify-center lg:justify-start lg:px-2'}`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} title={`${os.label} – ${t('osBadge.color')}`} className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium ${COLORS[color]}`}>
        <OsIcon id={os.id} />
        <span className={mobile ? '' : 'hidden lg:inline'}>{os.label}</span>
      </button>
      {open && (
        <span className="flex flex-wrap gap-1">
          {Object.keys(COLORS).map((name) => (
            <button key={name} type="button" onClick={() => choose(name)} aria-label={t(`osBadge.${name}`)} title={t(`osBadge.${name}`)} className={`size-4 rounded-full border ${name === color ? 'border-ink' : 'border-transparent'} ${DOTS[name]}`} />
          ))}
        </span>
      )}
    </div>
  );
}

/** Eigene einfache Zeichen: Fenster aus vier Feldern, Pinguin; alles andere als Bildschirm. */
function OsIcon({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 16 16" className="size-3 shrink-0" fill="currentColor" aria-hidden>
      {id === 'windows' ? (
        <path d="M1 1h6.5v6.5H1zM8.5 1H15v6.5H8.5zM1 8.5h6.5V15H1zM8.5 8.5H15V15H8.5z" />
      ) : id === 'linux' ? (
        <path fillRule="evenodd" d="M8 1C5.8 1 5 2.6 5 4.5V6c0 1.5-2.5 3.5-2.5 6 0 .5.2 1 .5 1.3L2 15h4.2a5 5 0 003.6 0H14l-1-1.7c.3-.3.5-.8.5-1.3 0-2.500-2.500-4.500-2.500-6V4.5C11 2.6 10.2 1 8 1zM6.7 3.6a.8.9 0 110 1.8.8.9 0 010-1.8zm2.6 0a.8.9 0 110 1.8.8.9 0 010-1.8zM8 7.500c1.400 0 2.800 2.200 2.800 4S9.600 13.800 8 13.800s-2.800-.5-2.800-2.3S6.600 7.500 8 7.500z" />
      ) : (
        <path d="M1 2h14v9H9.5v1.500H12V14H4v-1.500h2.500V11H1z" />
      )}
    </svg>
  );
}
