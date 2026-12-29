import type { FastifyInstance } from 'fastify';
import type { TunnelHub } from '../../tunnel/hub.js';
import type { PlayerIngress } from '../../tunnel/ingress.js';

/**
 * Master-Seite des Tunnels. `GET /core/v1/tunnel` ist die Verbindung der Knoten (WebSocket); sie steht ausserhalb der
 * gemeinsamen Anmeldung (siehe isPublicRoute), weil sie ein eigenes Zugangstoken je Knoten prueft - nicht das
 * Administrator-Token dieses Cores. `GET /core/v1/tunnel/nodes` ist normaler Admin-Zugriff.
 */
export function registerTunnelRoutes(server: FastifyInstance, hub: TunnelHub, ingress?: PlayerIngress): void {
  // Spielerverkehr: der Knoten meldet sich je Spieler mit seinem Token und der Einmal-Kennung
  server.get('/core/v1/tunnel/data', { websocket: true }, (socket, req) => {
    const header = (name: string): string | undefined => (typeof req.headers[name] === 'string' ? (req.headers[name] as string) : undefined);
    if (!ingress) return socket.close(4401, 'Abgewiesen');
    ingress.attach(socket, header('authorization'), header('x-relay-ticket'));
  });
  server.get('/core/v1/tunnel', { websocket: true }, (socket, req) => {
    hub.accept(socket, typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined);
  });
  server.get('/core/v1/tunnel/nodes', async () => ({ nodes: hub.list() }));
}
