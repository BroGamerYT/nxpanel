import { z } from 'zod';

/**
 * Was gemeldet wird - die ganze Liste. Keine Namen, Adressen, Pfade oder Servernamen.
 * Der Empfaenger nimmt nur genau diese Felder an (strict).
 */
export const reportSchema = z
  .object({
    v: z.literal(1),
    /** Zufaellig, nicht aus der Hardware abgeleitet, wird alle 90 Tage neu gewuerfelt. */
    id: z.string().regex(/^[0-9a-f]{32}$/),
    version: z.string().regex(/^\d{1,3}\.\d{1,3}\.\d{1,4}$/),
    os: z.enum(['windows', 'linux', 'macos']),
    arch: z.enum(['x64', 'arm64', 'other']),
    runtime: z.enum(['windows-native', 'docker', 'mock']),
    cores: z.enum(['1-4', '5-8', '9-16', '17-32', '33+']),
    ramGb: z.enum(['bis 8', '9-16', '17-32', '33-64', '65-128', 'ueber 128']),
    /** Je Spiel: Anzahl Server und Stunden, die sie seit der letzten Meldung liefen. Eigene Spiele heissen "custom". */
    games: z.record(z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/), z.object({ servers: z.number().int().min(0).max(10_000), hours: z.number().int().min(0).max(100_000) }).strict()),
  })
  .strict();

export type Report = z.infer<typeof reportSchema>;

export function coreBucket(n: number): Report['cores'] {
  return n <= 4 ? '1-4' : n <= 8 ? '5-8' : n <= 16 ? '9-16' : n <= 32 ? '17-32' : '33+';
}

/** Aufgerundet auf GB: ein "16 GB"-Rechner meldet etwas weniger als 16 GiB. */
export function ramBucket(bytes: number): Report['ramGb'] {
  const gb = Math.round(bytes / 1024 ** 3);
  return gb <= 8 ? 'bis 8' : gb <= 16 ? '9-16' : gb <= 32 ? '17-32' : gb <= 64 ? '33-64' : gb <= 128 ? '65-128' : 'ueber 128';
}
