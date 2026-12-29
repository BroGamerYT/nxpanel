import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

const COLORS: Record<string, string> = {
  linux: 'text-yellow-300 border-yellow-400/40 bg-yellow-400/10',
  windows: 'text-sky-300 border-sky-500/40 bg-sky-500/10',
  macos: 'text-white border-white/40 bg-white/10',
};

/** Auf welchem System dieser Rechner laeuft - damit man Fenster mehrerer Rechner auseinanderhaelt. */
export function OsBadge({ mobile = false }: { mobile?: boolean }) {
  const { data } = useQuery({ queryKey: ['about'], queryFn: () => api<{ platform?: { id: string; label: string } }>('/about'), staleTime: 5 * 60_000 });
  const os = data?.platform;
  if (!os) return null;
  return (
    <div className={`flex ${mobile ? 'justify-start' : 'justify-center lg:justify-start lg:px-2'}`}>
      <span title={os.label} className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium ${COLORS[os.id] ?? COLORS['macos']}`}>
        <OsIcon id={os.id} />
        <span className={mobile ? '' : 'hidden lg:inline'}>{os.label}</span>
      </span>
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
