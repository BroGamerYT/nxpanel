import crypto from 'node:crypto';
import type { ServerRegistry } from '../store/registry.js';
import { TunnelHub, type HubOptions } from './hub.js';

/**
 * Master-Seite des Zugangs (Spezifikation 6, T3): Einladungen und die eingetragenen Knoten.
 *
 * - Einladung: einmaliger Code, 15 Minuten, nur im Speicher (ein Neustart verwirft offene Einladungen).
 * - Knoten: gespeichert wird nur der SHA-256 seines Zugangstokens. Die Knoten-ID vergibt der Master; das Token
 *   bestimmt sie - was der Knoten selbst behauptet, zaehlt nicht.
 * - Fehlversuche je Herkunft; die globale Obergrenze gegen verteiltes Raten sperrt nur neue Einladungen.
 */

export const INVITE_TTL_MS = 15 * 60 * 1000;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_ORIGIN = 5;
/** Erst ab so vielen Fehlversuchen aus vielen Herkuenften: eine einzelne Herkunft traegt hoechstens MAX_PER_ORIGIN bei. */
const MAX_GLOBAL = 200;
const MAX_INVITES = 20;
const MAX_NODES = 100;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 12;
const SETTING = 'cluster.nodes';

interface NodeRecord {
  nodeId: string;
  name: string;
  tokenHash: string;
  createdAt: string;
  lastSeenAt: string | null;
}
export interface NodeInfo {
  nodeId: string;
  name: string;
  /** Erste 12 Zeichen des Token-Hashes: zum Vergleichen, nie das Token selbst. */
  fingerprint: string;
  createdAt: string;
  lastSeenAt: string | null;
}
export interface InviteInfo {
  id: string;
  name: string;
  expiresAt: string;
}
interface Invite {
  id: string;
  name: string;
  codeHash: string;
  expires: number;
}

export type RedeemResult =
  | { ok: true; nodeId: string; token: string; name: string }
  | { ok: false; reason: 'invalid' }
  | { ok: false; reason: 'blocked'; retryAfterSeconds: number }
  | { ok: false; reason: 'full' };

export class AccessError extends Error {
  constructor(message: string, readonly statusCode: number, readonly code: string) {
    super(message);
    this.name = 'AccessError';
  }
}

const sha256 = (value: string): string => crypto.createHash('sha256').update(value, 'utf8').digest('hex');
/** Code ohne Trennzeichen, gross - so darf man ihn mit oder ohne Bindestriche abtippen. */
export const normalizeCode = (code: string): string => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const cleanName = (name: string | undefined): string => (name ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 64);

function newCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
}

export class NodeAccess {
  private readonly invites = new Map<string, Invite>();
  private readonly failures = new Map<string, number[]>();
  private global: number[] = [];

  constructor(
    private readonly registry: ServerRegistry,
    private readonly now: () => number = Date.now,
  ) {}

  private records(): NodeRecord[] {
    return this.registry.getSetting<NodeRecord[]>(SETTING) ?? [];
  }
  private save(list: NodeRecord[]): void {
    this.registry.setSetting(SETTING, list);
  }
  private info(r: NodeRecord): NodeInfo {
    return { nodeId: r.nodeId, name: r.name, fingerprint: r.tokenHash.slice(0, 12), createdAt: r.createdAt, lastSeenAt: r.lastSeenAt };
  }

  private prune(): void {
    const now = this.now();
    for (const [id, i] of this.invites) if (i.expires <= now) this.invites.delete(id);
    this.global = this.global.filter((t) => now - t < WINDOW_MS);
    for (const [origin, list] of this.failures) {
      const kept = list.filter((t) => now - t < WINDOW_MS);
      if (kept.length) this.failures.set(origin, kept);
      else this.failures.delete(origin);
    }
  }

  // ------------------------------------------------------------------ Einladungen

  createInvite(name: string): InviteInfo & { code: string } {
    this.prune();
    if (this.invites.size >= MAX_INVITES) throw new AccessError('Zu viele offene Einladungen. Bitte erst alte widerrufen.', 409, 'too_many_invites');
    const code = newCode();
    const invite: Invite = { id: crypto.randomUUID(), name: cleanName(name), codeHash: sha256(normalizeCode(code)), expires: this.now() + INVITE_TTL_MS };
    this.invites.set(invite.id, invite);
    this.registry.audit('cluster.invite_create', null, 'standalone', { name: invite.name });
    return { id: invite.id, name: invite.name, code, expiresAt: new Date(invite.expires).toISOString() };
  }

  listInvites(): InviteInfo[] {
    this.prune();
    return [...this.invites.values()].map((i) => ({ id: i.id, name: i.name, expiresAt: new Date(i.expires).toISOString() }));
  }

  revokeInvite(id: string): boolean {
    const invite = this.invites.get(id);
    if (!invite) return false;
    this.invites.delete(id);
    this.registry.audit('cluster.invite_revoke', null, 'standalone', { name: invite.name });
    return true;
  }

  /**
   * Loest einen Code ein. Bewusst ohne `await`: zwei gleichzeitige Anfragen koennen denselben Code nicht beide einloesen.
   */
  redeem(code: string, origin: string, nodeName?: string): RedeemResult {
    this.prune();
    const mine = this.failures.get(origin) ?? [];
    const blockedSince = mine.length >= MAX_PER_ORIGIN ? mine[0]! : this.global.length >= MAX_GLOBAL ? this.global[0]! : null;
    // Gesperrte Versuche zaehlen nicht weiter - sonst koennte eine Herkunft allein die globale Grenze erreichen
    if (blockedSince !== null) return { ok: false, reason: 'blocked', retryAfterSeconds: Math.max(1, Math.ceil((blockedSince + WINDOW_MS - this.now()) / 1000)) };

    const hash = sha256(normalizeCode(code));
    const invite = [...this.invites.values()].find((i) => i.codeHash === hash);
    if (!invite) {
      this.failures.set(origin, [...mine, this.now()]);
      this.global.push(this.now());
      this.registry.audit('cluster.join_failed', null, 'core', { origin });
      return { ok: false, reason: 'invalid' };
    }
    const list = this.records();
    if (list.length >= MAX_NODES) return { ok: false, reason: 'full' };
    this.invites.delete(invite.id);
    const token = crypto.randomBytes(32).toString('base64url');
    const nodeId = `node-${crypto.randomBytes(8).toString('hex')}`;
    const name = invite.name || cleanName(nodeName) || nodeId;
    this.save([...list, { nodeId, name, tokenHash: sha256(token), createdAt: new Date(this.now()).toISOString(), lastSeenAt: null }]);
    this.registry.audit('cluster.node_joined', null, 'core', { nodeId, name, origin });
    return { ok: true, nodeId, token, name };
  }

  // ------------------------------------------------------------------ Knoten

  /** Die Knoten-ID zu einem Zugangstoken, sonst null. */
  authenticate(token: string): string | null {
    if (!token) return null;
    const hash = sha256(token);
    return this.records().find((r) => r.tokenHash === hash)?.nodeId ?? null;
  }

  list(): NodeInfo[] {
    return this.records().map((r) => this.info(r));
  }

  touch(nodeId: string): void {
    const list = this.records();
    if (!list.some((r) => r.nodeId === nodeId)) return;
    this.save(list.map((r) => (r.nodeId === nodeId ? { ...r, lastSeenAt: new Date(this.now()).toISOString() } : r)));
  }

  /** Entzieht einem Knoten den Zugang. Die laufende Verbindung trennt der Aufrufer (`TunnelHub.disconnect`). */
  revoke(nodeId: string, by: 'admin' | 'node' = 'admin'): boolean {
    const list = this.records();
    const rec = list.find((r) => r.nodeId === nodeId);
    if (!rec) return false;
    this.save(list.filter((r) => r.nodeId !== nodeId));
    this.registry.audit('cluster.node_revoked', null, by === 'admin' ? 'standalone' : 'core', { nodeId, name: rec.name, by });
    return true;
  }
}

/** Hub und Zugang zusammen: so nimmt der Master Knoten an. */
export function createMasterTunnel(registry: ServerRegistry, options: Partial<Omit<HubOptions, 'authenticate' | 'precheck'>> = {}): { access: NodeAccess; hub: TunnelHub } {
  const access = new NodeAccess(registry);
  const hub = new TunnelHub({
    ...options,
    precheck: (token) => access.authenticate(token) !== null,
    authenticate: (token) => access.authenticate(token),
    onChange: (e) => {
      try {
        access.touch(e.nodeId);
      } catch {
        // Beim Herunterfahren kann die Datenbank schon zu sein
      }
      options.onChange?.(e);
    },
  });
  return { access, hub };
}
