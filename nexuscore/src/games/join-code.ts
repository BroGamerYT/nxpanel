import type { EventBus } from '../protocol/events.js';
import { loadEggs, type LoadedEgg } from '../eggs/loader.js';
import type { ServerRegistry } from '../store/registry.js';
import type { ServerInstanceConfig, ServerState } from '../types.js';

/**
 * Beitrittskennung: Manche Spiele finden einen Server nicht ueber IP und Port, sondern ueber eine Kennung,
 * die das Spiel beim Start in die Konsole schreibt. Das Egg nennt das Muster (`join_code`), der Core merkt sich
 * den Fund auch ueber eigene Neustarts hinweg. Er gilt nur fuer den Lauf des Spiels, in dem er gemeldet wurde.
 */

const SAFE = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,99}$/;
interface Seen { game: string | undefined; value: string; at: number }
const setting = (serverId: string): string => `joincode.${serverId}`;
const ruleOf = (c: ServerInstanceConfig, eggs: LoadedEgg[]): { regex: string } | undefined => eggs.find((e) => e.id === c.game || e.name === c.game)?.raw.join_code;

/** Kennungen stammen aus Spielausgaben oder von anderen Rechnern: nur harmlose Zeichen. */
export function cleanJoinCode(raw: unknown): string | null {
  return typeof raw === 'string' && SAFE.test(raw) ? raw : null;
}

/** `undefined`: das Spiel nutzt eine normale Adresse. `null`: Kennung (noch) nicht bekannt oder Server aus. */
export function joinCodeOf(registry: ServerRegistry, c: ServerInstanceConfig, eggs: LoadedEgg[], state: Pick<ServerState, 'status' | 'startedAt'> | undefined): string | null | undefined {
  if (!ruleOf(c, eggs)) return undefined;
  if (state?.status !== 'running') return null;
  const seen = registry.getSetting<Seen>(setting(c.id));
  if (!seen || seen.game !== c.game) return null;
  // Vor dem jetzigen Start gemeldet: gehoert zum vorigen Lauf
  if (state.startedAt && seen.at < Date.parse(state.startedAt)) return null;
  return cleanJoinCode(seen.value);
}

export function forgetJoinCode(registry: ServerRegistry, serverId: string): void {
  if (registry.getSetting(setting(serverId))) registry.deleteSetting(setting(serverId));
}

export function noteJoinCode(registry: ServerRegistry, eggs: LoadedEgg[], serverId: string, line: string, at = Date.now()): void {
  const c = registry.get(serverId);
  const rule = c && ruleOf(c, eggs);
  if (!c || !rule) return;
  try {
    const value = cleanJoinCode(new RegExp(rule.regex).exec(line.slice(0, 500))?.[1]?.trim());
    if (value) registry.setSetting(setting(serverId), { game: c.game, value, at } satisfies Seen);
  } catch {
    // Ungueltiges Muster im Egg
  }
}

export function watchJoinCodes(bus: EventBus, registry: ServerRegistry): () => void {
  return bus.on((event) => {
    if (event.type !== 'console') return;
    void loadEggs().then((eggs) => noteJoinCode(registry, eggs, event.serverId, event.line)).catch(() => {});
  });
}
