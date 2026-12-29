import crypto from 'node:crypto';
import path from 'node:path';
import { existsSync } from 'node:fs';
import type { ApiOptions } from './routes/api-context.js';
import Fastify, { type FastifyInstance } from 'fastify';
import websocket from '@fastify/websocket';
import multipart from '@fastify/multipart';
import cors from '@fastify/cors';
import { config } from '../config/index.js';
import { logger } from '../logger.js';
import {
  validateRequestToken,
  normalizeRequestPath,
  isPublicRoute,
  parseCookie,
  isAllowedHost,
  isAllowedOrigin,
  isWriteMethod,
  SECURITY_HEADERS,
  CONTENT_SECURITY_POLICY,
  urlForLog,
  revokeUserSessions,
} from '../protocol/security.js';
import type { EventBus } from '../protocol/events.js';
import type { HostDriver } from '../drivers/interface.js';
import type { ServerRegistry } from '../store/registry.js';
import type { CoreEvent, LogLine } from '../types.js';
import { registerInfoRoutes } from './routes/info.js';
import { registerPairRoutes } from './routes/pair.js';
import { registerServerRoutes } from './routes/servers.js';
import { registerActionRoutes } from './routes/actions.js';
import { registerStatsRoutes } from './routes/stats.js';
import { registerLogRoutes } from './routes/logs.js';
import { registerStandaloneRoutes } from './routes/standalone.js';
import { registerApiV1Routes } from './routes/api-v1.js';
import type { SlpResult } from '../games/minecraft.js';
import { registerWebRoutes } from './routes/web.js';
import { registerTunnelRoutes } from './routes/tunnel.js';
import { PlayerIngress } from '../tunnel/ingress.js';
import { getNetwork } from '../network.js';
import type { TunnelHub } from '../tunnel/hub.js';
import type { NodeAccess } from '../tunnel/access.js';
import { ClusterMembership } from '../tunnel/membership.js';
import { NodeLimits } from '../tunnel/limits.js';
import { SelfCheck, clusterProbe, diskProbe, driverProbe, registerSelfCheckRoutes, secretsProbe, serversProbe, sitesProbe, storageProbe } from '../system/self-check.js';
import { runChecks } from './routes/core-backups.js';
import { watchConsoleVersions } from '../games/detect-version.js';
import { watchJoinCodes } from '../games/join-code.js';
import { watchQueryVersions } from '../games/query-version.js';
import { Sites } from '../sites/sites.js';
import { registerSiteRoutes } from './routes/sites.js';
import { CoreBackups } from '../backups/core-backup.js';
import { StorageTargets } from '../store/storage-targets.js';
import { DiscordNotifier } from '../notifications/discord.js';
import { loadEggs } from '../eggs/loader.js';
import { consoleOpeners } from '../tunnel/streams.js';
import { registerClusterRoutes } from './routes/cluster.js';
import { serverExists } from './routes/actions.js';
import { SecretStore } from '../store/secrets.js';
import { CORE_VERSION } from '../version.js';
import { registerPeerGuard } from './peer-guard.js';
import { restrictDataDir, runsAsSystem } from '../platform/restrict-file.js';
import { Panic } from './panic.js';
import { registerPanicRoutes } from './routes/panic.js';
import { registerLockoutRoutes } from './routes/lockouts.js';
import { registerTelemetryRoutes } from './routes/telemetry.js';
import { Telemetry } from '../telemetry/client.js';
import { Receiver } from '../telemetry/receiver.js';
import { LocalAccount } from '../store/account.js';
import { applyPasswordReset } from '../password-reset.js';
import { startSftp } from '../sftp/server.js';
import type { FirewallManager } from '../system/firewall.js';
import { MASTER_ACTOR, accessPolicyFor, authorize, classify } from './authz.js';
import { setIdentity } from '../store/identity.js';
import { findInstance } from '../store/find.js';
import { InstallManager, runtimesDirFor } from '../install/manager.js';
import type { Fetcher } from './covers.js';

declare module 'fastify' {
  interface FastifyInstance {
    /** Mitgliedschaft dieses Cores in einem Cluster (Knoten-Seite). */
    cluster: ClusterMembership;
  }
}

export async function createCoreServer(
  driver: HostDriver,
  bus: EventBus,
  registry: ServerRegistry,
  options: { installs?: InstallManager | null; fetchImpl?: Fetcher; ping?: (host: string, port: number) => Promise<SlpResult>;
    /** SFTP: aus = null; ohne Angabe gilt die Einstellung NEXUSCORE_SFTP_ENABLED (Tests geben Port 0 an). */
    sftp?: { host: string; port: number } | null;
    /** Firewall-Verwaltung; Tests geben eine mit Attrappe statt netsh an. */
    firewall?: FirewallManager;
    /** Tests: Netzzugriff und Adresse des DNS-Abgleichs ersetzen. */
    dns?: ApiOptions['dns'];
    steam?: ApiOptions['steam'];
    hosts?: ApiOptions['hosts'];
    /** Master: nimmt Tunnelverbindungen der Knoten an. Ohne Angabe gibt es die Route nicht. */
    tunnel?: TunnelHub;
    /** Master: Einladungen und Knoten-Zugaenge (gehoert zu `tunnel`). */
    nodeAccess?: NodeAccess;
  } = {},
): Promise<FastifyInstance> {
  // Fastify loggt nicht selbst: der Core bringt seinen eigenen pino-Logger
  // mit, damit Request-Log und Anwendungslog dasselbe Format und dieselbe
  // Redaction haben.
  const server = Fastify({
    logger: false,
    bodyLimit: 1024 * 1024,
    // Lokale/LAN-Reverse-Proxys (z. B. 127.0.0.1, 10.x, 172.16-31.x, 192.168.x) vertrauen,
    // damit req.ip die echte Client-IP statt der Proxy-IP liefert (direkte Clients koennen nicht spoofen).
    trustProxy: ['loopback', 'linklocal', 'uniquelocal'],
  });

  // Die Benutzer gibt es nur im Standalone-Modus - im Knoten-Modus
  // steuert ausschliesslich das Panel ueber /core/v1.
  const account = config.role === 'standalone' ? await LocalAccount.open(registry.dir) : null;
  if (runsAsSystem() && !registry.getSetting<boolean>('security.dataDirRestricted')) {
    // Nebenher: die Vererbung laeuft durch alle Spieldaten und darf den Start nicht aufhalten
    void restrictDataDir(registry.dir)
      .then(() => registry.setSetting('security.dataDirRestricted', true))
      .catch((err) => logger.warn({ err }, 'Datenordner liess sich nicht absichern'));
  }
  // Not-Aus zuerst: gesperrte Besucher sollen nichts weiter erreichen
  const panic = new Panic(registry);
  /** Kennzeichnet Aufrufe, die der eigene Tunnel an sich selbst stellt (nie von aussen bekannt). */
  const tunnelSecret = crypto.randomBytes(32).toString('hex');
  const sockets = new Set<import('node:net').Socket>();
  server.addHook('onRequest', async (req, reply) => {
    const tunnel = /^\/core\/v1\/tunnel(\/data)?$/.test(req.routeOptions?.url ?? '');
    const cfg = panic.get();
    // Die Zusatzrechner haben eine eigene Anmeldung: sie trennt nur der eigene Haken
    const refused = tunnel || req.headers['x-nx-tunnel'] === tunnelSecret ? Boolean(cfg?.disconnectNodes) : panic.blocks(req.socket?.remoteAddress ?? '', req.headers);
    if (refused) return reply.status(403).send({ error: 'Not-Aus aktiv: kein Zugriff.', code: 'panic' });
    if (!tunnel && String(req.headers.upgrade ?? '').toLowerCase() === 'websocket') {
      sockets.add(req.raw.socket);
      req.raw.socket.once('close', () => sockets.delete(req.raw.socket));
    }
  });

  const peerGuard = registerPeerGuard(server);
  let cutSessions: () => void = () => {};
  server.addHook('onResponse', async (req, reply) => {
    // Nach Aenderungen an Konten, Rechten oder Freigaben gelten alte Verbindungen nicht weiter: sie bauen sich neu auf
    const url = req.routeOptions?.url ?? '';
    if (req.method !== 'GET' && reply.statusCode < 300 && /\/(admin\/users|subusers|cluster\/shared)(\/|$)/.test(url)) cutSessions();
  });

  const policy = accessPolicyFor(driver.name);

  // Alle Routen merken: ein Test prueft, dass jede ausdruecklich in der Rechtetabelle steht
  const routeTable: Array<{ method: string; url: string }> = [];
  server.addHook('onRoute', (route) => {
    for (const method of Array.isArray(route.method) ? route.method : [route.method]) routeTable.push({ method, url: route.url });
  });
  server.decorate('routeTable', routeTable);

  server.addHook('onResponse', async (req, reply) => {
    logger.info(
      { method: req.method, url: urlForLog(req.url), status: reply.statusCode },
      'HTTP-Anfrage',
    );
  });

  // CORS nur, wenn wirklich Origins eingetragen sind. Ohne Eintrag bleibt der
  // Core eine reine lokal erreichbare Schnittstelle.
  if (config.corsOrigins.length > 0) {
    await server.register(cors, {
      origin: config.corsOrigins,
      methods: ['GET', 'POST', 'OPTIONS'],
    });
  }

  // Ein Tunnelrahmen ist hoechstens gut 1 MB; ohne Grenze liesse sich unangemeldet Speicher fuellen
  await server.register(websocket, { options: { maxPayload: 2 * 1024 * 1024 } });
  // Datei-Uploads des Dateimanagers: eine Datei je Anfrage, mit Obergrenze.
  await server.register(multipart, {
    limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1, fields: 8, parts: 12 },
  });

  /**
   * Nur JSON wird als Body angenommen (Block A2).
   *
   * JSON parst Fastify selbst. Jeder andere Content-Type wird nur mit leerem
   * Body akzeptiert: Windows PowerShell schickt bei POST ohne Body einen
   * 'application/x-www-form-urlencoded'-Header mit, und solche Routen
   * brauchen gar keinen Body.
   *
   * Ein gefuellter Body mit fremdem Typ wird mit 415 abgelehnt. Frueher wurde
   * er als JSON gelesen - damit konnte jede Webseite per "simple request"
   * ('text/plain', kein Preflight) Befehle an den Core schicken.
   */
  const emptyBodyOnly = (
    _req: unknown,
    body: string | Buffer,
    done: (err: (Error & { statusCode?: number }) | null, body?: unknown) => void,
  ): void => {
    if (body.toString().trim().length === 0) {
      done(null, undefined);
      return;
    }
    const err: Error & { statusCode?: number } = new Error(
      'Nur application/json wird als Inhalt angenommen.',
    );
    err.statusCode = 415;
    done(err);
  };
  // text/plain hat in Fastify einen eingebauten Parser - der muss ersetzt werden.
  server.removeContentTypeParser('text/plain');
  server.addContentTypeParser('text/plain', { parseAs: 'string' }, emptyBodyOnly);
  server.addContentTypeParser('*', { parseAs: 'string' }, emptyBodyOnly);

  /** Sicherheits-Header auf jeder Antwort, CSP auf der ausgelieferten Oberflaeche. */
  server.addHook('onSend', async (_req, reply) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      if (!reply.hasHeader(name)) reply.header(name, value);
    }
    const type = String(reply.getHeader('content-type') ?? '');
    if (type.includes('text/html') && !reply.hasHeader('content-security-policy')) {
      reply.header('content-security-policy', CONTENT_SECURITY_POLICY);
    }
  });

  /**
   * Authentifizierung fuer alles ausser den oeffentlichen Endpunkten.
   *
   * Der Token darf als Header oder - beim WebSocket - als Query-Parameter
   * kommen, weil der Browser beim WebSocket keine Header setzen kann.
   */
  const ownHeaders = (): Record<string, string> => ({ host: 'localhost', authorization: `Bearer ${config.token}`, 'x-nx-tunnel': tunnelSecret });

  server.addHook('onRequest', async (req, reply) => {
    // Nichts von der vorigen Anfrage uebernehmen (Audit-Name): erst setzt die Anmeldung wieder einen Benutzer
    setIdentity(null);
    // Ein '#' schickt kein Browser und kein Client mit. Der Router schneidet dort ab, die Pruefung unten tat es nicht:
    // damit liess sich die Anmeldung umgehen.
    if (req.url.includes('#')) return reply.status(400).send({ error: 'Ungueltige Anfrage', code: 'invalid_request' });
    const normPath = normalizeRequestPath(req.url);
    // Die Route, die wirklich ausgefuehrt wird. Ohne Anmeldung nur, wenn BEIDE oeffentlich sind - der Pfad allein
    // kann anders gelesen werden als vom Router (z. B. kodierte Schraegstriche in Parametern).
    const matched = req.routeOptions?.url ?? '';
    const isPublic = isPublicRoute(req.method, normPath) && (!/^\/(api|core)\//.test(matched) || isPublicRoute(req.method, matched));

    // 0. DNS-Rebinding: nur bekannte Hostnamen (Block A2). Gilt auch fuer
    //    oeffentliche Routen, sonst liesse sich die Oberflaeche unter einem
    //    fremden Namen laden.
    if (!isAllowedHost(req.headers.host)) {
      return reply.status(403).send({
        error: 'Verboten',
        message: 'Unbekannter Hostname. Zusaetzliche Namen in NEXUSCORE_ALLOWED_HOSTS eintragen.',
      });
    }

    const write = isWriteMethod(req.method);
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const cookieToken = parseCookie(req.headers.cookie, 'nxp_session');

    // 1. Oeffentliche Routen duerfen ohne Authentifizierung durch - schreibende
    //    aber nur mit eigener oder fehlender Herkunft (Block A2).
    if (isPublic) {
      if (write && !isAllowedOrigin(origin, req.headers.host, cookieToken !== undefined)) {
        return reply.status(403).send({
          error: 'Verboten',
          message: 'Anfrage von fremder Herkunft abgelehnt.',
        });
      }
      return;
    }

    // 2. Im Knoten-Modus (NEXUSCORE_ROLE=node) sind Panel-APIs (/api/*) generell verboten
    if (
      config.role === 'node' &&
      req.headers['x-nx-tunnel'] !== tunnelSecret &&
      [normPath, matched].some((u) => u.startsWith('/api/v1') || u.startsWith('/api/panel'))
    ) {
      return reply.status(403).send({
        error: 'Verboten',
        message: 'Im Knoten-Modus (NEXUSCORE_ROLE=node) sind Panel-APIs deaktiviert.',
        code: 'node_mode',
      });
    }

    // 3. Token ermitteln: Header > Query (WebSockets) > Cookie (Standalone UI)
    const isSocket = String(req.headers.upgrade ?? '').toLowerCase() === 'websocket';
    const queryToken = isSocket ? (req.query as Record<string, unknown> | undefined)?.token : undefined;

    const header =
      req.headers.authorization ??
      (typeof queryToken === 'string' && queryToken.length > 0
        ? `Bearer ${queryToken}`
        : cookieToken
          ? `Bearer ${cookieToken}`
          : undefined);

    // 4. Schreibende Anfragen: Herkunft pruefen (CSRF, Block A2). Kommt die
    //    Anmeldung nur aus dem Cookie, ist eine fehlende Herkunft nicht erlaubt.
    const authFromCookie =
      req.headers.authorization === undefined &&
      !(typeof queryToken === 'string' && queryToken.length > 0) &&
      cookieToken !== undefined;
    // Auch WebSockets: sonst koennte eine Seite auf einer Nachbar-Domain mit der Anmeldung dieses Browsers mitlesen und befehlen
    const socketUpgrade = authFromCookie && String(req.headers.upgrade ?? '').toLowerCase() === 'websocket';
    if ((write || socketUpgrade) && !isAllowedOrigin(origin, req.headers.host, authFromCookie)) {
      return reply.status(403).send({
        error: 'Verboten',
        message: 'Anfrage von fremder Herkunft abgelehnt.',
      });
    }

    const auth = validateRequestToken(header);
    if (!auth.valid) {
      return reply.status(401).send({
        error: 'Nicht autorisiert',
        message: auth.reason ?? 'Ungueltiger oder fehlender Token.',
      });
    }

    // 5. Wer ist das? Das Master-Token (Panel, Skripte) ist kein Benutzer. Eine Sitzung gehoert einem
    //    Benutzer - den gibt es noch und er ist nicht gesperrt, sonst ist die Sitzung wertlos.
    if (auth.master) {
      req.actor = MASTER_ACTOR;
      setIdentity(null);
      return;
    }
    const user = auth.userId && account ? account.get(auth.userId) : undefined;
    if (!user || user.suspended) {
      return reply.status(401).send({ error: 'Nicht autorisiert', message: 'Die Sitzung ist nicht mehr gueltig.' });
    }
    req.actor = {
      id: user.id,
      username: user.username,
      role: user.role,
      canCreateServers: user.canCreateServers,
      allowedEggs: user.allowedEggs,
      globalPermissions: user.globalPermissions,
      master: false,
    };
    setIdentity({ userId: user.id, username: user.username });
  });

  /**
   * Berechtigung: wer darf diese Route? Laeuft nach dem Lesen des Inhalts, weil manche
   * Rechte vom Inhalt abhaengen (welche Power-Aktion, welche Spieler-Aktion).
   * Was nicht ausdruecklich in der Tabelle steht, darf nur ein Administrator.
   */
  server.addHook('preHandler', async (req, reply) => {
    const actor = req.actor;
    const pattern = req.routeOptions?.url;
    if (!actor) {
      // Zweite Schicht: ohne Anmeldung nur, was die getroffene Route selbst oeffentlich macht
      if (pattern && /^\/(api|core)\//.test(pattern) && !isPublicRoute(req.method, pattern)) return reply.status(401).send({ error: 'Nicht autorisiert' });
      return;
    }
    if (!pattern) return; // unbekannte Route: es antwortet das 404
    const { need } = classify(req.method, pattern);
    const idParam = (req.params as { id?: unknown } | undefined)?.id;
    const serverId =
      pattern.includes('/servers/:id') && typeof idParam === 'string' ? findInstance(registry, idParam)?.id : undefined;
    const verdict = authorize({ actor, need, serverId, body: req.body, registry, policy });
    if (!verdict.ok) {
      return reply.status(verdict.status).send({ error: verdict.message, message: verdict.message, code: verdict.code });
    }
  });

  server.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    // Fastify-Fehler (leerer JSON-Body, ungueltige Route, ...) tragen ihren
    // Statuscode bereits - der darf nicht zu 500 werden.
    const statusCode = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (statusCode >= 500) {
      logger.error({ err }, 'Fehler in der HTTP-Schicht');
    } else {
      logger.warn({ err: err.message, statusCode }, 'Anfrage abgelehnt');
    }
    return reply.status(statusCode).send({
      error: statusCode >= 500 ? 'Interner Serverfehler' : 'Ungueltige Anfrage',
      message: err.message,
    });
  });

  await registerWebRoutes(server);

  registerStandaloneRoutes(server, driver, bus, registry);
  // Echte Installation gibt es fuer den nativen Treiber und fuer Docker (Installer-Container des Eggs).
  // Der Mock-Treiber startet nichts.
  const installs =
    options.installs !== undefined
      ? options.installs
      : driver.name === 'windows-native' || driver.name === 'docker'
        ? new InstallManager(registry, driver, bus, { runtimesDir: runtimesDirFor(registry.dir) })
        : null;

  if (account) {
    // Passwort-Ruecksetzen von der Konsole uebernehmen (siehe password-reset.ts)
    const takeReset = (): Promise<void> =>
      applyPasswordReset(account, registry.dir)
        .then((done) => {
          if (!done) return;
          revokeUserSessions(done.id);
          registry.audit('user.password_reset', null, 'standalone', { target: done.username, via: 'Konsole', twoFactorOff: done.disableTotp });
        })
        .catch((err: unknown) => logger.warn({ err }, 'Passwort-Ruecksetzen fehlgeschlagen'));
    await takeReset();
    const resetTimer = setInterval(() => void takeReset(), 2000);
    resetTimer.unref();
    server.addHook('onClose', async () => clearInterval(resetTimer));
  }
  // Spieler-Verkehr zu Zusatzrechnern: nur am Hauptrechner, und nur fuer ausdruecklich freigegebene Server
  const access = options.nodeAccess;
  const ingress = options.tunnel && access
    ? new PlayerIngress({
        registry,
        hub: options.tunnel,
        authenticate: (token) => access.authenticate(token),
        range: () => ({ from: getNetwork(registry).portFrom, to: getNetwork(registry).portTo }),
        localPorts: () => new Set(registry.list().flatMap((c) => c.ports.map((p) => p.hostPort))),
        log: (line) => logger.warn({ line }, 'Spieler-Verkehr'),
      })
    : undefined;
  if (ingress) {
    await ingress.start();
    server.addHook('onClose', async () => ingress.stop());
  }
  let coreUpdater: import('../update/core-update.js').CoreUpdater | undefined;
  let stopAll: () => Promise<number> = async () => 0;
  let cutSftp: () => void = () => {};
  cutSessions = () => {
    // SFTP prueft seine Rechte selbst bei jedem Zugriff
    for (const s of sockets) s.destroy();
  };
  registerPanicRoutes(server, {
    panic,
    registry,
    cutConnections: () => {
      for (const s of sockets) s.destroy();
      cutSftp();
    },
    dropNodes: () => options.tunnel?.dropAll('Not-Aus'),
    stopServers: () => stopAll(),
  });
  if (account) registerLockoutRoutes(server, { account, guard: peerGuard, registry });
  const telemetry = new Telemetry({
    registry,
    runtime: config.runtime,
    url: config.telemetryUrl,
    running: async () => (await driver.listServers()).filter((s) => s.status === 'running').map((s) => s.id),
  });
  const receiver = config.telemetryPort ? new Receiver(registry) : null;
  if (receiver) await receiver.listen(config.telemetryPort, config.telemetryHost || config.host).catch((err) => logger.warn({ err }, 'Telemetrie-Empfaenger startet nicht'));
  telemetry.start();
  server.addHook('onClose', async () => {
    telemetry.stop();
    receiver?.close();
  });
  registerTelemetryRoutes(server, { telemetry, receiver, url: config.telemetryUrl, registry });
  registerApiV1Routes(server, driver, bus, registry, account, installs, {
    onStopAll: (fn) => {
      stopAll = fn;
    },
    onUpdater: (u) => {
      coreUpdater = u;
    },
    ingress,
    policy,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.ping ? { ping: options.ping } : {}),
    ...(options.firewall ? { firewall: options.firewall } : {}),
    ...(options.dns ? { dns: options.dns } : {}),
    ...(options.steam ? { steam: options.steam } : {}),
    ...(options.hosts || options.tunnel ? { hosts: { ...(options.hosts ?? {}), ...(options.tunnel ? { tunnel: options.tunnel } : {}) } } : {}),
  });
  // SFTP gibt es nur mit Benutzerkonten (Standalone) und nur, wenn es eingeschaltet ist
  const sftpWanted = options.sftp !== undefined ? options.sftp : config.sftpEnabled ? { host: config.sftpHost, port: config.sftpPort } : null;
  if (sftpWanted && account) {
    const sftp = await startSftp({ account, registry, policy, host: sftpWanted.host, port: sftpWanted.port, maxUploadMb: config.maxUploadMb, blocked: (ip) => panic.blocks(ip, {}) });
    cutSftp = () => sftp.cut();
    server.decorate('sftp', sftp);
    server.addHook('onClose', async () => {
      await sftp.close();
    });
  }
  registerInfoRoutes(server);
  registerPairRoutes(server);
  registerServerRoutes(server, driver, registry);
  registerActionRoutes(server, driver, registry);
  registerStatsRoutes(server, driver);
  registerLogRoutes(server, driver, bus);
  // Knoten-Seite: diesem oder keinem Cluster angehoeren. Den Tunnel baut erst `cluster.start()` auf (index.ts) bzw. der Beitritt.
  // Wirklich begrenzen koennen nur Docker (Container) und Windows mit dem Hilfsprogramm; der Mock-Treiber startet nichts
  const canEnforce = (): boolean => driver.name === 'docker' || driver.name === 'mock' || (driver.name === 'windows-native' && (driver as { hasJobHelper?: boolean }).hasJobHelper === true);
  const limits: NodeLimits = new NodeLimits({ registry, driver, loadEggs, canEnforce, updater: () => coreUpdater, relay: (d): Promise<void> => membership.dialRelay(d), transfer: (job): Promise<void> => {
    const at = server.server.address();
    if (!at || typeof at === 'string') return Promise.reject(new Error('Dieser Core hört nicht auf einem Port.'));
    const host = at.address === '0.0.0.0' || at.address === '::' ? '127.0.0.1' : at.address;
    return membership.transferFile(job, { host, port: at.port, headers: ownHeaders() });
  } });
  const secretStore = new SecretStore(registry, { envKey: config.secretKey });
  const membership: ClusterMembership = new ClusterMembership({
    limits,
    registry,
    secrets: secretStore,
    coreVersion: CORE_VERSION,
    canServe: () => config.token !== '' || config.allowInsecureAuth,
    streams: consoleOpeners(bus, async (id) => limits.visible(id) && (await serverExists(driver, id))),
    // Dieselben Hooks wie jeder Aufruf: Host, Herkunft und Rechte prueft der eigene Core, die Anmeldung setzt er selbst
    inject: (request) => limits.handle(request, async (r) => {
      const res = await server.inject({ method: r.method as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: r.url, headers: { ...r.headers, ...ownHeaders() }, ...(r.body !== null ? { payload: r.body } : {}) });
      return { status: res.statusCode, headers: { 'content-type': String(res.headers['content-type'] ?? 'application/json') }, body: res.body };
    }),
    onState: (state, detail) => logger.info({ state, detail }, 'Tunnel'),
  });
  server.decorate('cluster', membership);
  server.addHook('onClose', async () => membership.stop());
  registerClusterRoutes(server, { registry, membership, limits, canEnforce, master: options.tunnel && options.nodeAccess ? { access: options.nodeAccess, hub: options.tunnel, ingress } : undefined });
  const stopVersionWatch = watchConsoleVersions(bus, registry);
  server.addHook('onClose', async () => stopVersionWatch());
  const stopJoinCodes = watchJoinCodes(bus, registry);
  server.addHook('onClose', async () => stopJoinCodes());
  const stopVersionQuery = watchQueryVersions(driver, registry);
  server.addHook('onClose', async () => stopVersionQuery());
  // Webseiten: eigener Webserver auf eigenem Port, nur solange eine Seite eingeschaltet ist
  const sites = new Sites(registry, { maxUploadMb: config.maxUploadMb });
  registerSiteRoutes(server, { registry, sites, corePort: config.port });
  server.addHook('onReady', async () => sites.sync());
  server.addHook('onClose', async () => sites.stop());
  // Selbstpruefung: nach dem Start, taeglich und auf Knopfdruck
  const coreBackups = new CoreBackups(registry);
  const discordOut = new DiscordNotifier({ registry, bus });
  const stopUpdateDiscord = registry.onAudit((e) => {
    if (e.action === 'core.update_available') void discordOut.send({ title: '⬆️ Update verfügbar', description: `NexusCore **${String(e.detail?.['to'])}** kann im Admin-Bereich installiert werden.`, color: 0x3b82f6 });
  });
  server.addHook('onClose', async () => void stopUpdateDiscord());
  const nodeAccess = options.nodeAccess;
  const selfCheck = new SelfCheck({
    registry,
    probes: [
      { name: 'Core', run: () => runChecks(registry, coreBackups, existsSync(path.join(registry.dir, 'restore-pending.json'))) },
      diskProbe(registry.dir),
      driverProbe(driver),
      secretsProbe(registry, (name) => secretStore.status(name)),
      serversProbe(registry),
      sitesProbe(() => sites.status()),
      storageProbe(new StorageTargets(registry, secretStore)),
      clusterProbe({
        status: () => membership.status(),
        limits: () => limits.get(),
        canEnforce,
        nodes: options.tunnel && nodeAccess ? () => nodeAccess.list().map((n) => ({ name: n.name, online: options.tunnel!.isOnline(n.nodeId) })) : undefined,
      }),
    ],
    notify: (problems) => discordOut.send({ title: '🩺 Selbstprüfung: neue Probleme', description: problems.map((c) => `**${c.name}**: ${c.detail}`).join('\n'), color: 0xf59e0b }),
  });
  registerSelfCheckRoutes(server, selfCheck);
  selfCheck.start();
  server.addHook('onClose', async () => selfCheck.stop());
  if (options.tunnel) {
    const hub = options.tunnel;
    registerTunnelRoutes(server, hub, ingress);
    server.addHook('onClose', async () => hub.close());
  }

  /**
   * Echtzeit-Stream fuer Konsolenausgaben, Zustandswechsel und Metriken.
   *
   * Mit `?serverId=<id>` bekommt der Client nur die Ereignisse dieser einen
   * Instanz, ohne Filter alle. Der Token kommt aus dem Header oder aus
   * `?token=` - WebSocket-Clients im Browser koennen keine Header setzen.
   */
  server.get('/core/v1/stream', { websocket: true }, (socket, request) => {
    const url = new URL(request.url, 'http://localhost');
    const serverId = url.searchParams.get('serverId');

    socket.send(
      JSON.stringify({
        type: 'connected',
        serverId: serverId ?? '*',
        ts: new Date().toISOString(),
      }),
    );

    // Nachlauf: ein Client, der sich spaeter verbindet, sieht die letzten
    // Zeilen der laufenden Instanzen - sonst waeren die Ausgaben zwischen
    // Prozessstart und Verbindungsaufbau verloren.
    const backlog: LogLine[] = serverId
      ? bus.logsFor(serverId, 50)
      : bus
          .recent(50)
          .filter((event): event is Extract<CoreEvent, { type: 'console' }> =>
            event.type === 'console',
          )
          .map((event) => ({
            serverId: event.serverId,
            line: event.line,
            stream: event.stream,
            ts: event.ts,
          }));

    for (const entry of backlog) {
      socket.send(
        JSON.stringify({
          type: 'console',
          serverId: entry.serverId,
          line: entry.line,
          stream: entry.stream,
          ts: entry.ts,
        }),
      );
    }

    const off = bus.on((event) => {
      if (serverId) {
        // Bei einem Filter kommen nur console- und state-Ereignisse des
        // gewaehlten Servers - Host-Metriken sind dann Rauschen.
        if (event.type === 'metrics') return;
        if (event.serverId !== serverId) return;
      }
      socket.send(JSON.stringify(event));
    });

    const cleanup = () => {
      off();
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });

  return server;
}
