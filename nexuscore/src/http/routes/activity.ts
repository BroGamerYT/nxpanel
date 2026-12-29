import { canSeeServer } from '../authz.js';
import type { ApiContext } from './api-context.js';

interface PresenceEntry {
  userId: string;
  username: string;
  role: string;
  path: string;
  serverId: string | null;
  locationLabel: string;
  lastSeen: number;
}

interface HistoryPoint {
  t: number;
  cpu: number;
  mem: number;
  rx: number;
  tx: number;
}

const PRESENCE_TTL_MS = 60_000;
const HISTORY_STEP_MS = 10_000;
const HISTORY_MAX_POINTS = 360; // 1 Stunde bei 10s Intervall

function describeLocation(pathname: string, serverName?: string): string {
  if (serverName) return `Server: ${serverName}`;
  if (pathname.startsWith('/admin/audit')) return 'Audit-Protokoll';
  if (pathname.startsWith('/admin/users')) return 'Benutzerverwaltung';
  if (pathname.startsWith('/admin')) return 'Admin-Hub';
  if (pathname.startsWith('/netzwerk')) return 'Netzwerk';
  if (pathname.startsWith('/community')) return 'Community';
  if (pathname.startsWith('/hilfe')) return 'Hilfe & Doku';
  if (pathname.startsWith('/konto')) return 'Konto';
  if (pathname.startsWith('/neu')) return 'Neuer Server';
  return 'Dashboard';
}

function describeAuditEvent(
  action: string,
  detail: Record<string, unknown> | null,
  actorName?: string | null,
): { kind: string; severity: 'info' | 'warn' | 'error'; summary: string; notify?: boolean } | null {
  const named = (what: string) => (typeof detail?.['name'] === 'string' ? `${what}: ${detail['name'] as string}` : what);
  const errSuffix = typeof detail?.['error'] === 'string' ? `: ${(detail['error'] as string).slice(0, 140)}` : '';
  switch (action) {
    case 'server.start': return { kind: 'server_started', severity: 'info', summary: 'Server gestartet' };
    case 'server.stop': return { kind: 'server_stopped', severity: 'info', summary: 'Server gestoppt' };
    case 'server.restart': return { kind: 'server_restarted', severity: 'info', summary: 'Server neu gestartet' };
    case 'server.kill': return { kind: 'server_killed', severity: 'warn', summary: 'Server abgewürgt', notify: true };
    case 'server.power_failed': return { kind: 'power_failed', severity: 'error', summary: `Power-Aktion fehlgeschlagen${errSuffix}`, notify: true };
    case 'server.crash': return { kind: 'server_crashed', severity: 'error', summary: `Server abgestürzt${detail?.['exitCode'] != null ? ` (Code ${String(detail['exitCode'])})` : ''}`, notify: true };
    case 'server.crash_loop': return { kind: 'crash_loop', severity: 'error', summary: 'Crash-Schleife erkannt – Auto-Neustart gestoppt', notify: true };
    case 'router.port_open': return { kind: 'router_port_open', severity: 'info', summary: 'Port am Router freigegeben', notify: false };
    case 'router.port_close': return { kind: 'router_port_close', severity: 'info', summary: 'Portfreigabe am Router entfernt', notify: false };
    case 'server.auto_start': return { kind: 'auto_start', severity: 'info', summary: 'Autostart nach Neustart des Rechners', notify: false };
    case 'server.auto_start_failed': return { kind: 'auto_start_failed', severity: 'error', summary: `Autostart fehlgeschlagen${errSuffix}`, notify: true };
    case 'server.auto_restart': return { kind: 'auto_restart', severity: 'warn', summary: 'Automatischer Neustart nach Absturz', notify: true };
    case 'server.auto_restart_failed': return { kind: 'auto_restart_failed', severity: 'error', summary: `Auto-Neustart fehlgeschlagen${errSuffix}`, notify: true };
    case 'server.create': return { kind: 'server_created', severity: 'info', summary: 'Server angelegt' };
    case 'server.delete': return { kind: 'server_deleted', severity: 'warn', summary: 'Server gelöscht' };
    case 'server.reinstall': return { kind: 'reinstall', severity: 'info', summary: 'Neuinstallation gestartet' };
    case 'server.install': return { kind: 'install_done', severity: 'info', summary: 'Installation abgeschlossen', notify: true };
    case 'server.install_failed': return { kind: 'install_failed', severity: 'error', summary: `Installation fehlgeschlagen${errSuffix}`, notify: true };
    case 'server.update_game': return { kind: 'update_started', severity: 'info', summary: '1-Klick-Update gestartet' };
    case 'server.update_game_done': return { kind: 'update_done', severity: 'info', summary: '1-Klick-Update abgeschlossen', notify: true };
    case 'server.update_game_failed': return { kind: 'update_failed', severity: 'error', summary: `1-Klick-Update fehlgeschlagen${errSuffix}`, notify: true };
    case 'server.command': return { kind: 'command', severity: 'info', summary: `Konsolenbefehl: ${typeof detail?.['command'] === 'string' ? (detail['command'] as string).slice(0, 80) : ''}` };
    case 'backup.create': return { kind: 'backup_done', severity: 'info', summary: named('Backup erstellt'), notify: true };
    case 'backup.failed': return { kind: 'backup_failed', severity: 'error', summary: `Backup fehlgeschlagen${errSuffix}`, notify: true };
    case 'backup.restore': return { kind: 'backup_restored', severity: 'warn', summary: named('Backup wiederhergestellt'), notify: true };
    case 'backup.delete': return { kind: 'backup_deleted', severity: 'info', summary: named('Backup gelöscht') };
    case 'schedule.run':
      return detail?.['ok'] === false
        ? { kind: 'schedule_failed', severity: 'error', summary: named('Zeitplan fehlgeschlagen') + errSuffix, notify: true }
        : { kind: 'schedule_run', severity: 'info', summary: named('Zeitplan ausgeführt') };
    case 'schedule.skipped': return { kind: 'schedule_skipped', severity: 'warn', summary: named('Zeitplan übersprungen (Core war aus)'), notify: true };
    case 'player.kick': return { kind: 'player_kicked', severity: 'info', summary: named('Spieler gekickt') };
    case 'player.ban': return { kind: 'player_banned', severity: 'warn', summary: named('Spieler gebannt') };
    case 'core.update_available': return { kind: 'core_update_available', severity: 'info', summary: `Update ${typeof detail?.['to'] === 'string' ? (detail['to'] as string) : ''} ist verfügbar`, notify: true };
    case 'core.update': return { kind: 'core_update', severity: 'info', summary: `Core-Update auf ${typeof detail?.['to'] === 'string' ? (detail['to'] as string) : 'neue Version'} gestartet`, notify: true };
    case 'core.update_failed': return { kind: 'core_update_failed', severity: 'error', summary: `Core-Update fehlgeschlagen${errSuffix}`, notify: true };
    case 'core.backup_failed': return { kind: 'core_backup_failed', severity: 'error', summary: `Core-Sicherung fehlgeschlagen${errSuffix}`, notify: true };
    case 'core.restore_failed': return { kind: 'core_restore_failed', severity: 'error', summary: `Core-Wiederherstellung fehlgeschlagen${errSuffix}`, notify: true };
    case 'auth.login':
    case 'auth.steam_login': {
      const who = actorName || 'Benutzer';
      const ip = typeof detail?.['origin'] === 'string' ? ` (IP ${detail['origin'] as string})` : '';
      const via = action === 'auth.steam_login' ? ' via Steam' : typeof detail?.['via'] === 'string' ? ` via ${detail['via'] as string}` : '';
      return { kind: 'auth_login', severity: 'info', summary: `${who} hat sich angemeldet${via}${ip}`, notify: true };
    }
    case 'auth.login_failed': {
      const ip = typeof detail?.['origin'] === 'string' ? ` (IP ${detail['origin'] as string})` : '';
      return { kind: 'auth_login_failed', severity: 'warn', summary: `Fehlgeschlagene Anmeldung${ip}`, notify: true };
    }
    case 'auth.login_locked': return { kind: 'auth_locked', severity: 'warn', summary: `Anmeldung gesperrt (zu viele Fehlversuche${typeof detail?.['origin'] === 'string' ? `, IP ${detail['origin'] as string}` : ''})`, notify: true };
    default: return null;
  }
}

/**
 * Aufgaben, Live-Präsenz, Benachrichtigungen, Server-Verlauf und Aktivitäts-Endpunkte.
 */
export function registerActivityRoutes(ctx: ApiContext): void {
  const { server, registry, driver, backups, findServer, stateOf, toActiveTask } = ctx;

  // In-Memory Live-Präsenz (TTL 60s)
  const presence = new Map<string, PresenceEntry>();
  const activePresence = (): PresenceEntry[] => {
    const cutoff = Date.now() - PRESENCE_TTL_MS;
    const out: PresenceEntry[] = [];
    for (const [uid, entry] of presence) {
      if (entry.lastSeen < cutoff) presence.delete(uid);
      else out.push(entry);
    }
    return out;
  };

  // In-Memory Ressourcen-Verlauf je Server (1 Stunde, 10s Intervall)
  const history = new Map<string, HistoryPoint[]>();
  const sampleTimer = setInterval(async () => {
    const now = Date.now();
    for (const c of registry.list()) {
      try {
        const st = await stateOf(c.id);
        if (!st || st.status !== 'running') continue;
        const stats = await driver.getServerStats(c.id);
        let pts = history.get(c.id);
        if (!pts) {
          pts = [];
          history.set(c.id, pts);
        }
        pts.push({ t: now, cpu: stats.cpuPercent, mem: stats.memoryMb, rx: 0, tx: 0 });
        if (pts.length > HISTORY_MAX_POINTS) pts.splice(0, pts.length - HISTORY_MAX_POINTS);
      } catch {
        // Ignorieren, falls Treiber gerade nicht antwortet
      }
    }
  }, HISTORY_STEP_MS);
  sampleTimer.unref();
  server.addHook('onClose', async () => {
    clearInterval(sampleTimer);
  });

  // Benachrichtigungen (Glocke im Panel): wichtige Server- und Core-Ereignisse aus dem Audit-Log
  server.get('/api/v1/notifications', async (req) => {
    const actor = req.actor!;
    const isAdmin = actor.master || actor.role !== 'user';
    const names = new Map(registry.list().map((c) => [c.id, c.name]));
    const items = [];
    for (const row of registry.queryAudit({ limit: 250 })) {
      const info = describeAuditEvent(row.action, row.detail, row.actorName);
      if (!info?.notify) continue;
      if (row.serverId) {
        if (names.has(row.serverId) ? !canSeeServer(registry, row.serverId, actor) : !isAdmin) continue;
      } else if (!isAdmin) {
        continue;
      }
      items.push({
        id: row.id,
        serverId: row.serverId ?? '',
        serverName: row.serverId ? (names.get(row.serverId) ?? row.serverId.slice(0, 8)) : 'NexusCore',
        shortId: row.serverId ? row.serverId.slice(0, 8) : '',
        ts: row.ts,
        kind: info.kind,
        severity: info.severity,
        summary: info.summary,
      });
      if (items.length >= 30) break;
    }
    return { items };
  });

  // Live-Präsenz: meldet alle 20s, wo sich der Benutzer gerade aufhält
  server.post<{ Body?: { path?: unknown; serverId?: unknown } }>('/api/v1/presence/ping', async (req) => {
    const actor = req.actor;
    if (actor && !actor.master) {
      const p = typeof req.body?.path === 'string' ? req.body.path.slice(0, 200) : '/';
      const rawSid = typeof req.body?.serverId === 'string' ? req.body.serverId : null;
      const srv = rawSid ? findServer(rawSid) : undefined;
      presence.set(actor.id, {
        userId: actor.id,
        username: actor.username,
        role: actor.role,
        path: p,
        serverId: srv ? srv.id : null,
        locationLabel: describeLocation(p, srv?.name),
        lastSeen: Date.now(),
      });
    }
    return { ok: true };
  });

  server.get('/api/v1/presence', async () => {
    const online = activePresence();
    return { online, total: online.length };
  });

  server.get<{ Params: { id: string } }>('/api/v1/servers/:id/presence', async (req, reply) => {
    const c = findServer(req.params.id);
    if (!c) return reply.status(404).send({ error: 'Server nicht gefunden', code: 'not_found' });
    const users = activePresence()
      .filter((e) => e.serverId === c.id)
      .map(({ userId, username, role, locationLabel }) => ({ userId, username, role, locationLabel }));
    return { users };
  });

  // Ressourcen-Verlauf (letzte Stunde)
  server.get<{ Params: { id: string } }>('/api/v1/servers/:id/history', async (req, reply) => {
    const c = findServer(req.params.id);
    if (!c) return reply.status(404).send({ error: 'Server nicht gefunden', code: 'not_found' });
    return { step: HISTORY_STEP_MS, points: history.get(c.id) ?? [] };
  });

  // Server-Ereignisse (Timeline-Tab)
  server.get<{ Params: { id: string }; Querystring: { limit?: string } }>('/api/v1/servers/:id/events', async (req, reply) => {
    const c = findServer(req.params.id);
    if (!c) return reply.status(404).send({ error: 'Server nicht gefunden', code: 'not_found' });
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const events = [];
    for (const row of registry.queryAudit({ serverId: c.id, limit: limit * 2 })) {
      const info = describeAuditEvent(row.action, row.detail);
      if (!info) continue;
      events.push({
        id: row.id,
        ts: row.ts,
        kind: info.kind,
        severity: info.severity,
        summary: info.summary,
        actor: row.actorName ?? row.actor,
        payload: row.detail,
      });
      if (events.length >= limit) break;
    }
    return { events };
  });

  // Server-Aktivitätsprotokoll (Activity-Tab)
  server.get<{ Params: { id: string }; Querystring: { limit?: string } }>('/api/v1/servers/:id/activity', async (req, reply) => {
    const c = findServer(req.params.id);
    if (!c) return reply.status(404).send({ error: 'Server nicht gefunden', code: 'not_found' });
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const activity = registry.queryAudit({ serverId: c.id, limit }).map((row) => ({
      id: row.id,
      ts: row.ts,
      action: row.action,
      actor: row.actorName ?? row.actor,
      metadata: row.detail,
      ip: typeof row.detail?.['origin'] === 'string' ? (row.detail['origin'] as string) : null,
    }));
    return { activity };
  });

  server.get('/api/v1/tasks/active', async (req) => {
    const actor = req.actor!;
    const all = [...registry.listTasks({ active: true }).map(toActiveTask), ...backups.activeTasks()];
    // Aufgaben ohne Server (Core-weit) sehen nur Verwalter
    return { tasks: all.filter((t) => (t.serverId ? canSeeServer(registry, t.serverId, actor) : actor.master || actor.role !== 'user')) };
  });

  server.get<{ Params: { id: string } }>('/api/v1/servers/:id/tasks/active', async (req, reply) => {
    const c = findServer(req.params.id);
    if (!c) return reply.status(404).send({ error: 'Server nicht gefunden', code: 'not_found' });
    return { tasks: [...registry.listTasks({ active: true, serverId: c.id }).map(toActiveTask), ...backups.activeTasks(c.id)] };
  });

  // 5. Hosts: siehe routes/hosts.ts
}
