/**
 * Welche Ports eines Servers ueberhaupt fuer Spieler freigegeben werden duerfen. Verwaltungszugaenge (RCON, Web-Oberflaeche,
 * ServerQuery) kommen nie ins Internet - auch nicht versehentlich. Knoten und Hauptrechner pruefen beide mit dieser Liste.
 */
export type PublicProtocol = 'tcp' | 'udp';
export interface PublicPort { port: number; protocol: PublicProtocol }

const BY_NAME: Record<string, PublicProtocol[]> = {
  game: ['tcp', 'udp'],
  voice: ['tcp', 'udp'],
  query: ['udp'],
  steam: ['udp'],
  tv: ['udp'],
  udp: ['udp'],
  files: ['tcp'],
  filetransfer: ['tcp'],
};

export function publicPorts(ports: ReadonlyArray<{ name: string; hostPort: number; protocol: PublicProtocol }>): PublicPort[] {
  return ports.filter((p) => Object.hasOwn(BY_NAME, p.name) && BY_NAME[p.name]!.includes(p.protocol)).map((p) => ({ port: p.hostPort, protocol: p.protocol }));
}
