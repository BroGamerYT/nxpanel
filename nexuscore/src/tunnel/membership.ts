import os from 'node:os';
import type { ServerRegistry } from '../store/registry.js';
import type { SecretStore } from '../store/secrets.js';
import { RelayClient } from './relay.js';
import { transfer, type LocalCore, type TransferJob } from './transfer.js';
import { TunnelClient, type TunnelClientOptions, type TunnelClientState } from './client.js';
import { NODE_ID } from './hub.js';
import { AccessError } from './access.js';
import type { ClusterLimits, NodeLimits } from './limits.js';

/**
 * Knoten-Seite der Kopplung (Spezifikation 6.1): mit Einladungscode beitreten, Zugangstoken verschluesselt ablegen,
 * den Tunnel aufbauen und den Cluster wieder verlassen - alles ohne Neustart.
 */

const SETTING = 'cluster.membership';
const SECRET = 'cluster.node-token';

interface Membership {
  masterUrl: string;
  nodeId: string;
  joinedAt: string;
}
export interface ClusterStatus {
  joined: boolean;
  masterUrl: string | null;
  nodeId: string | null;
  joinedAt: string | null;
  state: TunnelClientState | null;
  detail: string | null;
}

export interface ClusterOptions {
  registry: ServerRegistry;
  secrets: SecretStore;
  coreVersion: string;
  inject: TunnelClientOptions['inject'];
  /** Was dieser Rechner dem Cluster hergibt - `inject` laeuft bereits durch diese Schranke. */
  limits: NodeLimits;
  streams?: TunnelClientOptions['streams'];
  /** Ohne eigenes Token kann der Core Anfragen aus dem Tunnel nicht anmelden. */
  canServe: () => boolean;
  fetchImpl?: typeof fetch;
  onState?: (state: TunnelClientState, detail?: string) => void;
  /** Nur fuer Tests: kurze Zeiten. */
  clientDefaults?: Partial<TunnelClientOptions>;
}

/** Adresse des Masters: nur https, http allein zum eigenen Rechner; ohne Zugangsdaten, Abfrage und Anker. */
export function normalizeMasterUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim().includes('://') ? input.trim() : `https://${input.trim()}`);
  } catch {
    throw new AccessError('Die Adresse des Masters ist ungültig.', 400, 'invalid_address');
  }
  const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new AccessError('Die Adresse muss mit https:// beginnen (http nur zum eigenen Rechner).', 400, 'insecure_address');
  }
  if (url.username || url.password || url.search || url.hash) throw new AccessError('Die Adresse darf nur Rechnername, Port und Pfad enthalten.', 400, 'invalid_address');
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

export class ClusterMembership {
  private client: TunnelClient | null = null;
  private state: TunnelClientState | null = null;
  private detail: string | null = null;
  private busy = false;

  constructor(private readonly o: ClusterOptions) {}

  private get fetch(): typeof fetch {
    return this.o.fetchImpl ?? fetch;
  }
  private membership(): Membership | null {
    return this.o.registry.getSetting<Membership>(SETTING) ?? null;
  }

  status(): ClusterStatus {
    const m = this.membership();
    return { joined: m !== null, masterUrl: m?.masterUrl ?? null, nodeId: m?.nodeId ?? null, joinedAt: m?.joinedAt ?? null, state: m ? this.state : null, detail: m ? this.detail : null };
  }

  private readonly relays = new RelayClient();

  /** Eine Spielerverbindung zum Hauptrechner aufbauen (Auftrag kommt ueber den Tunnel und ist schon geprueft). */
  async dialRelay(d: { ticket: string; port: number; protocol: 'tcp' | 'udp' }): Promise<void> {
    const m = this.membership();
    const token = m ? this.o.secrets.get(SECRET) : null;
    if (!m || !token) throw new Error('Dieser Rechner gehört zu keinem Verbund.');
    await this.relays.dial({ ...d, url: `${m.masterUrl.replace(/^http/, 'ws')}/core/v1/tunnel/data`, token });
  }

  /** Eine Datei ueber eine eigene Verbindung uebertragen (Auftrag ist schon geprueft). */
  async transferFile(job: TransferJob, local: LocalCore): Promise<void> {
    const m = this.membership();
    const token = m ? this.o.secrets.get(SECRET) : null;
    if (!m || !token) throw new Error('Dieser Rechner gehört zu keinem Verbund.');
    await transfer({ url: `${m.masterUrl.replace(/^http/, 'ws')}/core/v1/tunnel/data`, token }, local, job);
  }

  /** Beim Start des Cores: besteht eine Mitgliedschaft, den Tunnel aufbauen. */
  start(): void {
    const m = this.membership();
    if (!m || this.client) return;
    const token = this.o.secrets.get(SECRET);
    if (!token) {
      this.state = 'revoked';
      this.detail = 'Das gespeicherte Zugangstoken ist nicht lesbar - bitte den Cluster verlassen und neu beitreten.';
      return;
    }
    this.client = new TunnelClient({
      ...this.o.clientDefaults,
      url: `${m.masterUrl.replace(/^http/, 'ws')}/core/v1/tunnel`,
      token,
      nodeId: m.nodeId,
      coreVersion: this.o.coreVersion,
      inject: this.o.inject,
      ...(this.o.streams ? { streams: this.o.streams } : {}),
      onState: (state, detail) => {
        this.state = state;
        this.detail = detail ?? null;
        this.o.onState?.(state, detail);
      },
    });
    this.client.start();
  }

  stop(): void {
    this.relays.close();
    this.client?.stop();
    this.client = null;
  }

  async join(input: { address: string; code: string; name?: string | undefined; limits?: ClusterLimits | undefined }): Promise<ClusterStatus> {
    if (this.busy) throw new AccessError('Es läuft schon ein Beitritt.', 409, 'busy');
    if (this.membership()) throw new AccessError('Dieser Core gehört schon zu einem Cluster. Bitte erst verlassen.', 409, 'already_joined');
    if (!this.o.canServe()) throw new AccessError('Dieser Core hat kein eigenes Zugriffstoken (NEXUSCORE_TOKEN) und kann deshalb keine Aufträge aus dem Tunnel annehmen.', 409, 'no_local_token');
    const masterUrl = normalizeMasterUrl(input.address);
    this.busy = true;
    try {
      let res: Response;
      try {
        res = await this.fetch(`${masterUrl}/core/v1/join`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: input.code, name: (input.name?.trim() || os.hostname()).slice(0, 64), coreVersion: this.o.coreVersion }),
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new AccessError('Der Master ist nicht erreichbar. Adresse und Zertifikat prüfen.', 502, 'master_unreachable');
      }
      const body = (await res.json().catch(() => null)) as { nodeId?: unknown; token?: unknown; code?: unknown } | null;
      if (res.status === 429) throw new AccessError('Zu viele Fehlversuche. Bitte in einigen Minuten erneut versuchen.', 429, 'too_many_attempts');
      if (res.status === 400 && body?.code === 'invalid_code') throw new AccessError('Der Code ist falsch, abgelaufen oder schon benutzt.', 400, 'invalid_code');
      if (!res.ok || typeof body?.nodeId !== 'string' || !NODE_ID.test(body.nodeId) || typeof body.token !== 'string' || body.token.length < 24) {
        throw new AccessError(`Der Master hat den Beitritt abgelehnt (HTTP ${res.status}).`, 502, 'join_rejected');
      }
      // Erst die Grenzen, dann der Tunnel: ohne Angabe ist nichts erlaubt
      this.o.limits.clear();
      if (input.limits) this.o.limits.set(input.limits);
      this.o.secrets.set(SECRET, body.token);
      this.o.registry.setSetting(SETTING, { masterUrl, nodeId: body.nodeId, joinedAt: new Date().toISOString() } satisfies Membership);
      this.o.registry.audit('cluster.join', null, 'standalone', { master: masterUrl, nodeId: body.nodeId });
      this.start();
      return this.status();
    } finally {
      this.busy = false;
    }
  }

  /** Cluster verlassen: Master benachrichtigen (wenn erreichbar), Tunnel beenden, Zugang loeschen. */
  async leave(): Promise<{ masterInformed: boolean }> {
    const m = this.membership();
    if (!m) throw new AccessError('Dieser Core gehört zu keinem Cluster.', 409, 'not_joined');
    const token = this.o.secrets.get(SECRET);
    // Erst lokal trennen: ab hier kann der Master nichts mehr ausfuehren, auch wenn er nicht antwortet
    this.stop();
    this.o.secrets.delete(SECRET);
    this.o.registry.deleteSetting(SETTING);
    this.o.limits.clear();
    this.state = this.detail = null;
    let masterInformed = false;
    if (token) {
      try {
        const res = await this.fetch(`${m.masterUrl}/core/v1/leave`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(5000) });
        masterInformed = res.ok;
      } catch {
        /* Der Master entzieht den Zugang dann von Hand */
      }
    }
    this.o.registry.audit('cluster.leave', null, 'standalone', { nodeId: m.nodeId, masterInformed });
    return { masterInformed };
  }
}
