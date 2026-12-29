import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

/** Akzentfarben: [Farbe, Text darauf]. Gelb ist die Vorgabe aus index.css. */
export const ACCENTS = {
  amber: ['#F2A93B', '#1F1606'],
  blue: ['#4AA8FF', '#06182B'],
  green: ['#3CCB8C', '#04200F'],
  red: ['#F0696E', '#2A0708'],
  violet: ['#A78BFA', '#160B30'],
  white: ['#E4E8EF', '#121822'],
} as const;
export type Accent = keyof typeof ACCENTS;

const STANDARD: Record<string, Accent> = { windows: 'blue', linux: 'amber', macos: 'white' };

export function useAccentChoice() {
  const about = useQuery({ queryKey: ['about'], queryFn: () => api<{ platform?: { id: string; label: string } }>('/about'), staleTime: 5 * 60_000 });
  // Das alte Panel kennt die Route nicht: dann bleibt es beim Standard
  const own = useQuery({ queryKey: ['preferences'], queryFn: () => api<{ accent: Accent | null }>('/auth/preferences'), retry: false, staleTime: 60_000 });
  const standard: Accent = STANDARD[about.data?.platform?.id ?? ''] ?? 'amber';
  return { own: own.data?.accent ?? null, standard };
}

function paint(accent: Accent): void {
  const [color, ink] = ACCENTS[accent];
  document.documentElement.style.setProperty('--color-amber', color);
  document.documentElement.style.setProperty('--color-amber-ink', ink);
}

/** Anmeldeseite: Standard des Systems, nie die Farbe des zuletzt Angemeldeten. */
export function useLoginAccent(): void {
  useEffect(() => {
    paint('amber');
    void fetch('/core/v1/info')
      .then((r) => r.json())
      .then((i: { host?: { platform?: string } }) => paint(i.host?.platform === 'win32' ? 'blue' : i.host?.platform === 'darwin' ? 'white' : 'amber'))
      .catch(() => {});
  }, []);
}

/** Setzt die gewaehlte Farbe auf die ganze Oberflaeche. */
export function useApplyAccent(): void {
  const { own, standard } = useAccentChoice();
  const accent = own && own in ACCENTS ? own : standard;
  useEffect(() => paint(accent), [accent]);
}
