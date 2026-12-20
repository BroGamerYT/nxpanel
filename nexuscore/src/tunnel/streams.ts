import type { EventBus } from '../protocol/events.js';

/**
 * Datenstroeme ueber den Tunnel (Spezifikation 4.1/4.5): Konsole und Live-Strom eines Servers.
 *
 * Gemeinsame Regeln beider Seiten:
 *  - Jeder Strom beginnt mit einem Fenster von STREAM_WINDOW Bytes. Der Sender darf nie mehr unbestaetigte Bytes
 *    unterwegs haben; der Empfaenger gibt mit WINDOW wieder frei, sobald er die Daten verarbeitet hat.
 *  - Wartet beim Sender mehr als MAX_QUEUE auf Freigabe, wird NUR dieser Strom beendet (Grund "slow"), nie der Tunnel.
 *  - Je Knoten gibt es hoechstens MAX_STREAMS offene Stroeme.
 */
export const STREAM_WINDOW = 64 * 1024;
export const MAX_QUEUE = 256 * 1024;
export const MAX_STREAMS = 16;
/** Groesse eines DATA-Rahmens: klein genug, dass ein Strom die anderen nicht lange blockiert. */
export const CHUNK_BYTES = 16 * 1024;

export type StreamCloseReason = 'ended' | 'slow' | 'unknown_kind' | 'bad_params' | 'not_found' | 'too_many' | 'tunnel_closed' | 'closed';

/** Wohin eine Quelle am Knoten ihre Daten schreibt. */
export interface StreamSink {
  push(data: string | Buffer): void;
  end(reason?: StreamCloseReason): void;
}
/** Eine Quelle liefert Daten an die Senke und gibt eine Funktion zum Aufraeumen zurueck - oder null (abgelehnt). */
export type StreamOpener = (params: Record<string, unknown>, sink: StreamSink) => Promise<(() => void) | StreamCloseReason> | (() => void) | StreamCloseReason;
export type StreamOpeners = Record<string, StreamOpener>;

const SERVER_ID = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Die Quellen, die ein Knoten anbietet. Alles andere wird mit "unknown_kind" abgewiesen.
 * `console`: letzte Zeilen, dann jede neue Zeile und jeder Zustandswechsel eines Servers, je eine JSON-Zeile.
 */
export function consoleOpeners(bus: EventBus, exists: (serverId: string) => Promise<boolean>): StreamOpeners {
  return {
    console: async (params, sink) => {
      const id = params.serverId;
      if (typeof id !== 'string' || !SERVER_ID.test(id)) return 'bad_params';
      if (!(await exists(id))) return 'not_found';
      const send = (o: unknown): void => sink.push(`${JSON.stringify(o)}\n`);
      const history = bus.logsFor(id, 50);
      if (history.length > 0) send({ t: 'log', lines: history.map((l) => l.line), history: true });
      return bus.on((e) => {
        if (!('serverId' in e) || e.serverId !== id) return;
        if (e.type === 'console') send({ t: 'log', lines: [e.line] });
        else if (e.type === 'state') send({ t: 'status', status: e.state.status });
      });
    },
  };
}
