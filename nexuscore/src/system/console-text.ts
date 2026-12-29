import { platformFor } from '../platform/index.js';

/**
 * Ausgabe fremder Programme in Text wandeln.
 *
 * Die meisten Spiele schreiben UTF-8. Windows-Werkzeuge und viele aeltere Programme nutzen dagegen die Zeichensaetze
 * aus DOS-Zeiten (850) oder von Windows (1252): als UTF-8 gelesen wuerde aus jedem Umlaut ein Ersatzzeichen.
 */

const CP850 =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0';
const utf8 = new TextDecoder('utf-8', { fatal: true });
const windows1252 = new TextDecoder('windows-1252');

/** In 850 liegen die ueblichen Buchstaben auf 0x80-0xA5 (und ß auf 0xE1), in 1252 ab 0xC0. */
const looksLike850 = (bytes: Uint8Array): boolean => {
  let low = 0;
  let high = 0;
  for (const b of bytes) {
    if ((b >= 0x80 && b <= 0xa5) || b === 0xe1) low++;
    else if (b >= 0xc0) high++;
  }
  return low > high;
};

export function decodeConsole(bytes: Uint8Array, platform?: NodeJS.Platform): string {
  try {
    return utf8.decode(bytes);
  } catch {
    if (!platformFor(platform).legacyConsoleText) return Buffer.from(bytes).toString('utf8');
    if (!looksLike850(bytes)) return windows1252.decode(bytes);
    let text = '';
    for (const b of bytes) text += b < 0x80 ? String.fromCharCode(b) : CP850[b - 0x80]!;
    return text;
  }
}

/** Sammelt Ausgabe und gibt ganze Zeilen heraus. Zerlegt wird vor dem Umwandeln, damit kein Zeichen an einer Paketgrenze zerbricht. */
export class ConsoleLines {
  private rest: Buffer = Buffer.alloc(0);

  /** `carriageReturn`: auch ein einzelnes \r beendet eine Zeile (Fortschrittsanzeigen). */
  constructor(private readonly o: { carriageReturn?: boolean; platform?: NodeJS.Platform } = {}) {}

  push(chunk: Buffer): string[] {
    const data = this.rest.length ? Buffer.concat([this.rest, chunk]) : chunk;
    const lines: string[] = [];
    let from = 0;
    for (let i = 0; i < data.length; i++) {
      if (data[i] !== 0x0a && !(this.o.carriageReturn && data[i] === 0x0d)) continue;
      const end = data[i] === 0x0a && i > from && data[i - 1] === 0x0d ? i - 1 : i;
      if (end > from) lines.push(decodeConsole(data.subarray(from, end), this.o.platform));
      from = i + 1;
    }
    this.rest = Buffer.from(data.subarray(from));
    return lines;
  }

  flush(): string | null {
    const rest = this.rest;
    this.rest = Buffer.alloc(0);
    return rest.length > 0 ? decodeConsole(rest, this.o.platform) : null;
  }
}
