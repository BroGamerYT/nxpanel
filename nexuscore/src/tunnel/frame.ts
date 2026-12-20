/**
 * Binaerrahmen des Tunnels (Spezifikation 4.1):
 *
 *   [ Typ: 1 Byte ][ Strom-ID: 4 Byte ][ Laenge: 4 Byte ][ Nutzdaten ]
 *
 * Ein WebSocket-Nachricht = genau ein Rahmen. Zahlen sind Big Endian. Ein fehlerhafter Rahmen ist ein Protokollfehler
 * und fuehrt zum Schliessen der Verbindung - nie dazu, dass etwas "so gut wie moeglich" gelesen wird.
 */

export const FrameType = {
  HELLO: 1,
  HELLO_OK: 2,
  PING: 3,
  PONG: 4,
  REQ: 5,
  RES: 6,
  OPEN: 7,
  DATA: 8,
  CLOSE: 9,
  DGRAM: 10,
  WINDOW: 11,
} as const;
export type FrameTypeValue = (typeof FrameType)[keyof typeof FrameType];

const KNOWN = new Set<number>(Object.values(FrameType));
export const HEADER_BYTES = 9;
/** Groesste Nutzlast eines Rahmens. Steuerrahmen (REQ/RES) bleiben weit darunter. */
export const MAX_PAYLOAD_BYTES = 1024 * 1024;

export class TunnelProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TunnelProtocolError';
  }
}

export interface Frame {
  type: FrameTypeValue;
  streamId: number;
  payload: Buffer;
}

export function encodeFrame(type: FrameTypeValue, streamId: number, payload: Buffer | string = Buffer.alloc(0)): Buffer {
  const body = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload;
  if (!KNOWN.has(type)) throw new TunnelProtocolError(`Unbekannter Rahmentyp ${type}`);
  if (!Number.isInteger(streamId) || streamId < 0 || streamId > 0xffffffff) throw new TunnelProtocolError('Ungueltige Strom-ID');
  if (body.length > MAX_PAYLOAD_BYTES) throw new TunnelProtocolError('Nutzlast zu gross');
  const out = Buffer.allocUnsafe(HEADER_BYTES + body.length);
  out.writeUInt8(type, 0);
  out.writeUInt32BE(streamId, 1);
  out.writeUInt32BE(body.length, 5);
  body.copy(out, HEADER_BYTES);
  return out;
}

export function decodeFrame(data: Buffer): Frame {
  if (data.length < HEADER_BYTES) throw new TunnelProtocolError('Rahmen zu kurz');
  const type = data.readUInt8(0);
  if (!KNOWN.has(type)) throw new TunnelProtocolError(`Unbekannter Rahmentyp ${type}`);
  const length = data.readUInt32BE(5);
  if (length > MAX_PAYLOAD_BYTES) throw new TunnelProtocolError('Nutzlast zu gross');
  if (data.length !== HEADER_BYTES + length) throw new TunnelProtocolError('Laenge passt nicht zum Rahmen');
  return { type: type as FrameTypeValue, streamId: data.readUInt32BE(1), payload: data.subarray(HEADER_BYTES) };
}

/** Steuerrahmen tragen JSON. Liefert null statt zu werfen, damit der Aufrufer selbst entscheidet. */
export function parseJson<T>(payload: Buffer): T | null {
  try {
    const v = JSON.parse(payload.toString('utf8')) as unknown;
    return v !== null && typeof v === 'object' ? (v as T) : null;
  } catch {
    return null;
  }
}

/** Feste Schliesscodes (4000-4999 sind fuer Anwendungen frei). */
export const CloseCode = {
  PROTOCOL: 4400,
  /** Zugangstoken ungueltig oder widerrufen: der Knoten versucht es nicht erneut. */
  UNAUTHORIZED: 4401,
  /** Eine neuere Verbindung desselben Knotens hat diese ersetzt. */
  REPLACED: 4409,
  /** Master faehrt herunter oder Lebenszeichen blieben aus: erneut verbinden. */
  GOING_AWAY: 1001,
} as const;

export const PROTOCOL_VERSION = 1;
