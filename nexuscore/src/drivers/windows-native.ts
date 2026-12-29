import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import os from 'node:os';
import type { HostDriver, LogSink } from './interface.js';
import type { ServerInstanceConfig, ServerState, ServerStats } from '../types.js';
import { findJobHelper, wrapLaunch } from './job-helper.js';

const execFileAsync = promisify(execFile);

/** Haeufige Startfehler, die Windows nur als Zahl meldet. */
const EXIT_HINTS: Record<number, string> = {
  0xc0000135: 'Dem Spiel fehlt eine Windows-Bibliothek (DLL). Meist hilft es, die passende "Microsoft Visual C++ Redistributable" zu installieren; ältere Spiele brauchen auch ältere Ausgaben (z. B. Terraria: 2010, x86).',
  0xc000001d: 'Der Prozessor kennt einen Befehl nicht, den das Spiel braucht (z. B. AVX2).',
};

interface ProcessEntry {
  config: ServerInstanceConfig;
  state: ServerState;
  process?: ChildProcess;
  stdoutRest: string;
  stderrRest: string;
  lastCpuSample?: { totalSeconds: number; at: number };
  /** Der Start ist gescheitert - dann bleibt der Zustand "error", auch wenn der Prozess danach endet. */
  failed: boolean;
  /** Stopp oder Abbruch war gewollt: das Ende ist dann kein Absturz. */
  stopRequested: boolean;
  /** nxjob hat gemeldet, dass es das Programm nicht starten oder begrenzen konnte. */
  helperFailed?: boolean;
}

/**
 * Puffer fuer Zeilen aus einem Datenstrom.
 *
 * Prozesse schreiben nicht zeilenweise, sondern in Brocken. Der Rest einer
 * unvollstaendigen Zeile wandert deshalb in den naechsten Chunk.
 */
class LineBuffer {
  private rest = '';

  push(chunk: string): string[] {
    this.rest += chunk;
    const parts = this.rest.split(/\r?\n/);
    this.rest = parts.pop() ?? '';
    return parts.filter((line) => line.length > 0);
  }

  flush(): string | null {
    const rest = this.rest;
    this.rest = '';
    return rest.length > 0 ? rest : null;
  }
}

/**
 * Windows-nativer Treiber.
 *
 * Startet den Gameserver als echten Prozess, streamt stdout/stderr zeilenweise
 * in den Event-Bus und raeumt beim Stopp den kompletten Prozessbaum auf.
 *
 * Wichtig: Unter Windows gibt es kein SIGTERM. `child.kill('SIGTERM')` beendet
 * den Prozess so hart wie SIGKILL. Deshalb wird `taskkill` benutzt: ohne `/F`
 * versucht Windows zuerst ordentlich zu schliessen, mit `/F` wird der Baum
 * erzwungen beendet. Ein echter "sanfter" Stopp (z. B. ueber die Konsole des
 * Spiels) ist derzeit nicht moeglich und wird nirgends vorgetaeuscht.
 */
function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export class WindowsNativeDriver implements HostDriver {
  readonly name = 'windows-native';
  private readonly instances = new Map<string, ProcessEntry>();
  private logSink: LogSink = () => {};
  private readonly helper: string | null;
  private limitsEnforced: (serverId?: string) => boolean = () => false;

  /**
   * @param options.helper Pfad zu nxjob.exe; ohne Angabe wird gesucht, `null` = bewusst ohne.
   */
  constructor(options: { helper?: string | null } = {}) {
    this.helper = options.helper === undefined ? findJobHelper() : options.helper;
  }

  /** Ob Speicher- und CPU-Grenzen durchgesetzt werden sollen - wird bei jedem Start gefragt. */
  setLimitsPolicy(enforced: (serverId?: string) => boolean): void {
    this.limitsEnforced = enforced;
  }

  /** Gibt es das Hilfsprogramm? Dann endet ein Spiel immer mit dem Core. */
  get hasJobHelper(): boolean {
    return this.helper !== null;
  }

  async initialize(): Promise<void> {
    if (process.platform !== 'win32') {
      console.warn(
        '[WindowsNativeDriver] Nicht auf Windows gestartet - hier werden keine Prozesse gestartet.',
      );
      return;
    }
    console.log(
      '[WindowsNativeDriver] Initialisiert (Windows Host, nativer Prozess-Runner).',
    );
  }

  setLogSink(sink: LogSink): void {
    this.logSink = sink;
  }

  async registerServer(config: ServerInstanceConfig): Promise<ServerState> {
    if (this.instances.has(config.id)) {
      throw new Error(`Server "${config.id}" existiert bereits.`);
    }
    const state: ServerState = { id: config.id, status: 'offline' };
    this.instances.set(config.id, {
      config,
      state,
      stdoutRest: '',
      stderrRest: '',
      failed: false,
      stopRequested: false,
    });
    return state;
  }

  async unregisterServer(serverId: string): Promise<void> {
    const entry = this.instances.get(serverId);
    if (!entry) return;
    if (entry.process) throw new Error(`Server "${serverId}" laeuft noch.`);
    this.instances.delete(serverId);
  }

  async updateServer(config: ServerInstanceConfig): Promise<ServerState> {
    const entry = this.instances.get(config.id);
    if (!entry) return this.registerServer(config);
    if (entry.process) {
      throw new Error(`Server "${config.id}" laeuft noch.`);
    }
    entry.config = config;
    return entry.state;
  }

  async startServer(serverId: string): Promise<ServerState> {
    const entry = this.require(serverId);

    if (entry.state.status === 'running' || entry.state.status === 'starting') {
      return entry.state;
    }
    if (process.platform !== 'win32') {
      throw new Error(
        'Der WindowsNativeDriver kann nur unter Windows laufen - bitte NEXUSCORE_RUNTIME=docker oder mock setzen.',
      );
    }

    entry.state.status = 'starting';
    this.emit(
      serverId,
      `[WindowsNative] Starte ${entry.config.executable} ${entry.config.args.join(' ')}`,
    );

    // Mit dem Hilfsprogramm laeuft das Spiel in einem Job Object: Es endet mit dem Core, und auf Wunsch
    // gelten harte Grenzen fuer Speicher und CPU.
    const limits = {
      enforce: this.limitsEnforced(serverId),
      memoryMb: entry.config.maxMemoryMb,
      cpuPercent: entry.config.maxCpuPercent,
      cores: Math.max(1, os.cpus().length),
    };
    const launch = this.helper
      ? wrapLaunch(this.helper, entry.config.executable, entry.config.args, limits)
      : { command: entry.config.executable, args: entry.config.args };
    if (this.helper && limits.enforce) {
      this.emit(
        serverId,
        `[WindowsNative] Grenzen aktiv: ${limits.memoryMb ? `RAM ${limits.memoryMb} MB` : 'RAM unbegrenzt'}, ${limits.cpuPercent ? `CPU ${limits.cpuPercent} %` : 'CPU unbegrenzt'}`,
      );
    }

    let child: ChildProcess;
    try {
      child = spawn(launch.command, launch.args, {
        cwd: entry.config.workingDir || process.cwd(),
        env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^NEXUSCORE_/i.test(k))), ...(entry.config.env ?? {}) },
        // Kein shell: sonst wuerde die Kommandozeile zerlegt und ein Argument
        // mit Leerzeichen oder Anfuehrungszeichen koennte Code ausfuehren.
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err) {
      entry.state.status = 'error';
      this.emit(serverId, `[FEHLER] Prozessstart fehlgeschlagen: ${(err as Error).message}`);
      throw err;
    }

    entry.process = child;
    entry.stdoutRest = '';
    entry.stderrRest = '';
    entry.failed = false;
    entry.stopRequested = false;
    delete entry.state.exitCode;
    delete entry.state.exitedAt;
    entry.helperFailed = false;
    entry.state.status = 'running';
    entry.state.startedAt = new Date().toISOString();
    if (child.pid !== undefined) entry.state.pid = child.pid;

    const stdoutBuffer = new LineBuffer();
    const stderrBuffer = new LineBuffer();

    child.stdout?.on('data', (data: Buffer) => {
      for (const line of stdoutBuffer.push(data.toString())) {
        this.emit(serverId, line);
      }
    });
    child.stderr?.on('data', (data: Buffer) => {
      for (const line of stderrBuffer.push(data.toString())) {
        if (this.helper && line.startsWith('[nxjob]')) entry.helperFailed = true;
        this.emit(serverId, `[STDERR] ${line}`, 'stderr');
      }
    });

    child.on('close', (code, signal) => {
      const restOut = stdoutBuffer.flush();
      if (restOut) this.emit(serverId, restOut);
      const restErr = stderrBuffer.flush();
      if (restErr) this.emit(serverId, `[STDERR] ${restErr}`, 'stderr');

      // Ein aelterer Prozess endet erst, nachdem der Server schon wieder laeuft: sein Ende zaehlt nicht mehr
      if (entry.process && entry.process !== child) return;

      // Das Hilfsprogramm kann das Programm nicht starten oder die Grenze nicht setzen (Code 3/4): ein Startfehler,
      // genau wie wenn der Prozess direkt nicht startet.
      if (entry.helperFailed && (code === 3 || code === 4)) entry.failed = true;
      entry.helperFailed = false;
      // Gewollt beendet (oder sauber mit Code 0) ist offline; alles andere ein Absturz, wie beim Docker-Treiber.
      // Ein gescheiterter Start bleibt "error".
      entry.state.status = !entry.failed && (entry.stopRequested || code === 0) ? 'offline' : 'error';
      if (code !== null && code !== undefined) entry.state.exitCode = code;
      entry.state.exitedAt = new Date().toISOString();
      delete entry.state.pid;
      delete entry.process;
      delete entry.lastCpuSample;
      this.emit(
        serverId,
        `[WindowsNative] Prozess beendet (Code ${code ?? 'unbekannt'}${signal ? `, Signal ${signal}` : ''})`,
      );
      const hint = code !== null && !entry.stopRequested ? EXIT_HINTS[code >>> 0] : undefined;
      if (hint) this.emit(serverId, `[WindowsNative] ${hint}`, 'stderr');
    });

    child.on('error', (err) => {
      entry.failed = true;
      entry.state.status = 'error';
      this.emit(serverId, `[FEHLER] Prozessstart fehlgeschlagen: ${err.message}`);
    });

    return entry.state;
  }

  async stopServer(serverId: string): Promise<ServerState> {
    const entry = this.require(serverId);
    const pid = entry.state.pid;

    if (pid === undefined) {
      entry.state.status = 'offline';
      return entry.state;
    }

    entry.stopRequested = true;
    entry.state.status = 'stopping';

    // 1) Sauber: der Stopp-Befehl des Spiels an stdin. Ein Minecraft-Server
    //    speichert dabei die Welt - ein Abbruch wuerde die letzten Aenderungen kosten.
    const stopCommand = entry.config.stopCommand?.trim();
    const stdin = entry.process?.stdin;
    if (stopCommand && stdin && !stdin.destroyed) {
      const seconds = Math.min(Math.max(entry.config.stopTimeoutSeconds ?? 30, 1), 300);
      this.emit(serverId, `[WindowsNative] Sende Stopp-Befehl "${stopCommand}" und warte bis zu ${seconds} s...`);
      stdin.write(`${stopCommand}\n`);
      if (await this.waitForExit(entry, seconds * 1000)) return entry.state;
      this.emit(serverId, '[WindowsNative] Stopp-Befehl blieb wirkungslos.');
    }

    // 2) Fenster schliessen lassen, 3) hart beenden.
    this.emit(serverId, `[WindowsNative] Beende Prozessbaum ${pid} (taskkill /T)...`);
    await this.taskkill(pid, false, serverId);
    if (!(await this.waitForExit(entry, 5000))) {
      this.emit(serverId, `[WindowsNative] Prozess reagiert nicht - breche ab (taskkill /T /F)...`);
      await this.taskkill(pid, true, serverId);
      await this.waitForExit(entry, 3000);
    }

    return entry.state;
  }

  /** Wartet, bis der Prozess der Instanz beendet ist. false = Frist abgelaufen. */
  private async waitForExit(entry: ProcessEntry, timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (entry.process) {
      if (Date.now() >= deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return true;
  }

  async killServer(serverId: string): Promise<ServerState> {
    const entry = this.require(serverId);
    const pid = entry.state.pid;

    if (pid === undefined) {
      entry.state.status = 'offline';
      return entry.state;
    }

    entry.stopRequested = true;
    this.emit(serverId, `[WindowsNative] Breche Prozessbaum ${pid} ab (taskkill /T /F)...`);
    await this.taskkill(pid, true, serverId);

    entry.state.status = 'offline';
    delete entry.state.pid;
    delete entry.process;
    return entry.state;
  }

  async getServerState(serverId: string): Promise<ServerState> {
    return this.require(serverId).state;
  }

  async getServerStats(serverId: string): Promise<ServerStats> {
    const entry = this.require(serverId);
    const running = entry.state.status === 'running';
    const pid = entry.state.pid;
    const startedAt = entry.state.startedAt;

    if (!running || pid === undefined) {
      return {
        serverId,
        status: entry.state.status,
        cpuPercent: 0,
        memoryMb: 0,
        uptimeSeconds: 0,
      };
    }
    const sample = await this.readProcessSample(pid);
    const now = Date.now();
    let cpuPercent = 0;

    if (sample) {
      const previous = entry.lastCpuSample;
      if (previous) {
        const seconds = (now - previous.at) / 1000;
        const delta = sample.totalSeconds - previous.totalSeconds;
        if (seconds > 0 && delta >= 0) {
          // Prozent des gesamten Systems, so wie der Task-Manager anzeigt.
          const cores = Math.max(1, os.cpus().length);
          cpuPercent = Math.round(((delta / seconds / cores) * 100) * 10) / 10;
        }
      }
      entry.lastCpuSample = { totalSeconds: sample.totalSeconds, at: now };
    }

    return {
      serverId,
      status: entry.state.status,
      pid,
      cpuPercent,
      memoryMb: sample ? Math.round(sample.workingSetBytes / (1024 * 1024)) : 0,
      uptimeSeconds: startedAt
        ? Math.floor((Date.now() - Date.parse(startedAt)) / 1000)
        : 0,
      ...(startedAt ? { startedAt } : {}),
    };
  }

  async listServers(): Promise<ServerState[]> {
    return Array.from(this.instances.values()).map((e) => e.state);
  }

  async shutdown(): Promise<void> {
    for (const entry of this.instances.values()) {
      const pid = entry.state.pid;
      if (pid !== undefined) {
        entry.stopRequested = true;
        await this.taskkill(pid, true, entry.config.id);
      }
    }
  }

  private require(serverId: string): ProcessEntry {
    const entry = this.instances.get(serverId);
    if (!entry) throw new Error(`Server "${serverId}" ist nicht registriert.`);
    return entry;
  }

  private emit(serverId: string, line: string, stream: 'stdout' | 'stderr' = 'stdout'): void {
    this.logSink({ serverId, line, stream, ts: new Date().toISOString() });
  }

  /**
   * Beendet einen Prozess samt Kindprozessen.
   *
   * `taskkill /T` raeumt den ganzen Baum ab - ein Gameserver startet oft
   * Hilfsprozesse, die sonst als Waisen zurueckbleiben.
   */
  private async taskkill(pid: number, force: boolean, serverId: string): Promise<void> {
    const args = ['/PID', String(pid), '/T'];
    if (force) args.push('/F');
    try {
      await execFileAsync('taskkill', args, { windowsHide: true });
    } catch (err) {
      // Ohne /F lehnt taskkill Konsolenprogramme ab, und ein schon beendeter Prozess ist auch kein Fehler
      if (!force || !isAlive(pid)) return;
      // taskkill braucht WMI; ist das gestoert, liefe der Server sonst ewig auf "stoppt". Direkt beenden geht ohne -
      // endet das Hilfsprogramm nxjob, beendet sein Job-Objekt den ganzen Baum mit.
      this.emit(serverId, `[WindowsNative] taskkill fehlgeschlagen (${(err as Error).message.split('\n')[0]}) - beende den Prozess direkt. Ist WMI gestört, hilft ein Neustart des Rechners.`);
      try {
        process.kill(pid, 'SIGKILL');
      } catch (killError) {
        this.emit(serverId, `[WindowsNative] Beenden fehlgeschlagen: ${(killError as Error).message}`);
      }
    }
  }

  /** Alle Prozesse unter `pid` (einschliesslich) - fuer Prioritaet und Statistik. */
  private async processTree(pid: number): Promise<number[]> {
    const script =
      `$ErrorActionPreference = 'Stop'; ` +
      `$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId; ` +
      `if (-not $all) { exit 1 }; ` +
      `$ids = New-Object System.Collections.Generic.List[int]; $ids.Add(${pid}); ` +
      `for ($i = 0; $i -lt $ids.Count; $i++) { foreach ($c in $all) { if ($c.ParentProcessId -eq $ids[$i] -and -not $ids.Contains([int]$c.ProcessId)) { $ids.Add([int]$c.ProcessId) } } }; ` +
      `$ids -join ','`;
    try {
      const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 8000 });
      return stdout.trim().split(',').map((s) => Number(s)).filter((n) => Number.isInteger(n) && n > 0);
    } catch {
      return [pid];
    }
  }

  /** Niedrige oder normale Prioritaet fuer den ganzen Prozessbaum der Instanz. @returns Anzahl umgestellter Prozesse */
  async setPriority(serverId: string, level: 'normal' | 'low'): Promise<number> {
    const entry = this.require(serverId);
    const pid = entry.state.pid;
    if (pid === undefined || entry.state.status !== 'running') return 0;
    const value = level === 'low' ? os.constants.priority.PRIORITY_BELOW_NORMAL : os.constants.priority.PRIORITY_NORMAL;
    let changed = 0;
    for (const id of await this.processTree(pid)) {
      try {
        os.setPriority(id, value);
        changed++;
      } catch {
        // Prozess schon weg oder nicht aenderbar - kein Fehler
      }
    }
    return changed;
  }

  async sendCommand(serverId: string, command: string): Promise<void> {
    const entry = this.require(serverId);
    if (!entry.process || entry.state.status !== 'running') {
      throw new Error(`Server "${serverId}" laeuft nicht.`);
    }
    if (entry.process.stdin && !entry.process.stdin.destroyed) {
      entry.process.stdin.write(command + '\n');
      this.emit(serverId, `> ${command}`);
    }
  }

  /**
   * Liest Working Set und kumulierte Prozesszeit aus Windows.
   *
   * Get-Process liefert beide Werte ohne Zusaetze; der Aufruf dauert je nach
   * System ein paar Millisekunden und wird deshalb nur auf Anfrage gemacht.
   */
  private async readProcessSample(
    pid: number,
  ): Promise<{ workingSetBytes: number; totalSeconds: number } | null> {
    // Der ganze Prozessbaum: das Hilfsprogramm und viele Spiele starten das eigentliche Programm als Kind
    const script =
      `$ErrorActionPreference = 'Stop'; ` +
      `$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId; ` +
      `if (-not $all) { exit 1 }; ` +
      `$ids = New-Object System.Collections.Generic.List[int]; $ids.Add(${pid}); ` +
      `for ($i = 0; $i -lt $ids.Count; $i++) { foreach ($c in $all) { if ($c.ParentProcessId -eq $ids[$i] -and -not $ids.Contains([int]$c.ProcessId)) { $ids.Add([int]$c.ProcessId) } } }; ` +
      `$ps = Get-Process -Id $ids -ErrorAction SilentlyContinue; ` +
      `if ($ps) { [pscustomobject]@{ ws = ($ps | Measure-Object WorkingSet64 -Sum).Sum; cpu = ($ps | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum } | ConvertTo-Json -Compress }`;
    try {
      const { stdout } = await execFileAsync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-Command', script],
        { windowsHide: true, timeout: 5000 },
      );
      const raw = stdout.trim();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { ws?: number; cpu?: number };
      return {
        workingSetBytes: Number(parsed.ws ?? 0),
        totalSeconds: Number(parsed.cpu ?? 0),
      };
    } catch {
      return null;
    }
  }
}
