import type { FastifyInstance } from 'fastify';
import type { TunnelHub } from '../../tunnel/hub.js';

/**
 * Master-Seite des Tunnels. `GET /core/v1/tunnel` ist die Verbindung der Knoten (WebSocket); sie steht ausserhalb der
 * gemeinsamen Anmeldung (siehe isPublicRoute), weil sie ein eigenes Zugangstoken je Knoten prueft - nicht das
 * Administrator-Token dieses Cores. `GET /core/v1/tunnel/nodes` ist normaler Admin-Zugriff.
 */
export function registerTunnelRoutes(server: FastifyInstance, hub: TunnelHub): void {
  server.get('/core/v1/tunnel', { websocket: true }, (socket, req) => {
    hub.accept(socket, typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined);
  });
  server.get('/core/v1/tunnel/nodes', async () => ({ nodes: hub.list() }));
}
