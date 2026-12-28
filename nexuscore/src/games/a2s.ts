import { createSocket } from 'node:dgram';

/**
 * Valve-Serverabfrage (A2S_INFO) ueber UDP, nur die Version - wie im Panel.
 * Die meisten Server verlangen vorher eine "Challenge"-Nummer; die wird nachgereicht.
 */
const HEAD = Buffer.from([0xff, 0xff, 0xff, 0xff]);
const QUERY = Buffer.concat([HEAD, Buffer.from('TSource Engine Query\0', 'latin1')]);

export function a2sVersion(host: string, port: number, timeoutMs = 2000): Promise<string | null> {
  return new Promise((resolve) => {
    const sock = createSocket('udp4');
    let tries = 0;
    let finished = false;
    const done = (value: string | null): void => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      sock.close();
      resolve(value);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    const send = (data: Buffer): void => sock.send(data, port, host, (err) => err && done(null));
    sock.on('error', () => done(null));
    sock.on('message', (msg) => {
      if (msg.length < 6 || msg.readInt32LE(0) !== -1) return;
      if (msg[4] === 0x41 && tries++ < 3) return send(Buffer.concat([QUERY, msg.subarray(5, 9)]));
      if (msg[4] === 0x49) done(parseVersion(msg.subarray(5)));
    });
    send(QUERY);
  });
}

function parseVersion(data: Buffer): string | null {
  let p = 1; // Protokoll-Byte
  const skip = (): void => {
    const end = data.indexOf(0, p);
    p = end < 0 ? data.length : end + 1;
  };
  for (let i = 0; i < 4; i++) skip(); // Name, Karte, Ordner, Spiel
  p += 2 + 7; // App-Id; Spieler, Plaetze, Bots, Art, System, Sichtbarkeit, VAC
  if (p >= data.length) return null;
  const end = data.indexOf(0, p);
  const version = data.toString('utf8', p, end < 0 ? data.length : end).trim().slice(0, 40);
  // Platzhalter, den viele Spiele unveraendert lassen
  return version && version !== '1.0.0.0' ? version : null;
}
