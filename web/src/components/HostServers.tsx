import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Play, Square, Trash2, Terminal, Plus, Settings2, Monitor, RotateCcw, Copy } from 'lucide-react';
import { api } from '../lib/api';
import { STATUS, formatMb, formatUptime } from '../lib/status';
import { Bar } from './Dashboard';
import type { ServerStatus } from '../lib/types';
import { t } from '../lib/i18n';
import type { EggSummary, HostRow } from '../lib/types';
import { Button, ErrorBox, Field, Input, Spinner } from './ui';
import { RemoteManage } from './RemoteManage';
import { GameCover } from './GameCover';
import { JoinCode } from './JoinCode';

export interface RemoteServer {
  id: string;
  name: string;
  game: string;
  status: string;
  /** Nur bei Rechnern am Tunnel: oeffentliche Ports am Hauptrechner (leer = nicht freigegeben). */
  public?: number[];
  publicUdp?: boolean;
  shared?: boolean;
  /** Ports auf dem anderen Rechner. */
  ports?: Array<{ port: number; protocol: string }>;
  /** Kennung zum Beitreten; null = noch nicht bekannt, fehlt = das Spiel nutzt eine Adresse. */
  joinCode?: string | null;
  /** Stand der automatischen Freigabe am Router des Zusatzrechners; fehlt = ausgeschaltet. */
  router?: string;
  /** Zuteilung und Messwerte (Zusatzrechner ab 0.3.61). */
  usage?: { ramMb?: number; cpuPercent?: number; diskMb?: number; diskUsedMb?: number; memMb?: number; cpu?: number; startedAt?: string };
}

export function useHostServers(hostId: string) {
  return useQuery({ queryKey: ['host-servers', hostId], queryFn: () => api<{ publicHost?: string; servers: RemoteServer[] }>(`/admin/hosts/${hostId}/servers`), refetchInterval: 10_000 });
}

/** Server eines gekoppelten Cores oder Cluster-Knotens: auflisten, anlegen, starten, stoppen, loeschen, Konsole. */
export function HostServers({ host }: { host: HostRow }) {
  const [adding, setAdding] = useState(false);
  const qc = useQueryClient();
  const list = useHostServers(host.id);
  const reload = () => void qc.invalidateQueries({ queryKey: ['host-servers', host.id] });

  return (
    <div className="mt-4 border-t border-seam pt-3 space-y-3">
      {list.isLoading && <Spinner />}
      {list.data && list.data.servers.length === 0 && <p className="text-sm text-dim">{t('hostServers.none')}</p>}
      {list.data?.servers.map((s) => <RemoteServerRow key={s.id} host={host} s={s} publicHost={list.data.publicHost} />)}
      {list.error && <ErrorBox>{(list.error as Error).message}</ErrorBox>}
      {adding ? (
        <CreateForm
          host={host}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      ) : (
        <Button variant="quiet" onClick={() => setAdding(true)}>
          <Plus className="size-3.5" /> {t('hostServers.add')}
        </Button>
      )}
    </div>
  );
}

/** Starten, Stoppen, Neustart und Loeschen eines Servers auf einem anderen Rechner. */
export function useRemoteActions(host: HostRow, s: RemoteServer) {
  const qc = useQueryClient();
  const reload = () => void qc.invalidateQueries({ queryKey: ['host-servers', host.id] });
  const power = useMutation({ mutationFn: (action: 'start' | 'stop') => api(`/admin/hosts/${host.id}/servers/${s.id}/power`, { method: 'POST', body: { action } }), onSuccess: reload });
  const remove = useMutation({ mutationFn: () => api(`/admin/hosts/${host.id}/servers/${s.id}`, { method: 'DELETE' }), onSuccess: reload });
  // Neu starten: stoppen, warten bis er wirklich aus ist, dann starten
  const restart = useMutation({
    mutationFn: async () => {
      const act = (action: 'start' | 'stop') => api(`/admin/hosts/${host.id}/servers/${s.id}/power`, { method: 'POST', body: { action } });
      await act('stop');
      for (let i = 0; i < 45; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const now = await api<{ servers: RemoteServer[] }>(`/admin/hosts/${host.id}/servers`);
        const state = now.servers.find((x) => x.id === s.id)?.status;
        if (state === 'offline' || state === 'error') return act('start');
      }
      throw new Error(t('hostServers.restartTimeout'));
    },
    onSettled: reload,
  });
  return {
    power, remove, restart,
    error: power.error ?? remove.error ?? restart.error,
    busy: power.isPending || remove.isPending || restart.isPending,
    stopped: s.status === 'offline' || s.status === 'error' || s.status === 'install_failed',
    installing: s.status === 'installing',
  };
}

export const remotePath = (hostId: string, serverId: string) => `/server-extern/${hostId}/${encodeURIComponent(serverId)}`;

/**
 * Ein Server auf einem anderen Rechner. `badge` nennt ihn in der gemeinsamen Serverliste.
 * Mit `card` erscheint er als Kachel wie die eigenen Server, mit anderer Umrandung.
 */
export function RemoteServerRow({ host, s, badge, publicHost, card }: { host: HostRow; s: RemoteServer; badge?: string; publicHost?: string | undefined; card?: { egg: EggSummary | undefined } }) {
  const [showConsole, setShowConsole] = useState(false);
  const [manage, setManage] = useState(false);
  const navigate = useNavigate();
  const { power, remove, restart, error, busy, stopped, installing } = useRemoteActions(host, s);

  const state = installing ? t('hostServers.installing') : s.status === 'install_failed' ? t('hostServers.installFailed') : STATUS[s.status as ServerStatus]?.label ?? s.status;
  const extras = (
    <>
      {host.type === 'tunnel' && (
        <Button variant="quiet" onClick={() => setShowConsole((v) => !v)}>
          <Terminal className="size-3.5" /> {t('hostServers.console')}
        </Button>
      )}
      {host.type === 'tunnel' && (
        <Button variant="quiet" aria-expanded={manage} onClick={() => setManage((v) => !v)}>
          <Settings2 className="size-3.5" /> {t('manage.open')}
        </Button>
      )}
      {!s.shared && (
        <Button
          variant="quiet"
          busy={busy}
          disabled={!stopped}
          title={stopped ? t('hostServers.remove') : t('hostServers.stopFirst')}
          onClick={() => {
            if (window.confirm(t('hostServers.removeConfirm', { name: s.name }))) remove.mutate();
          }}
        >
          <Trash2 className="size-3.5" /> {t('hostServers.remove')}
        </Button>
      )}
    </>
  );
  const buttons = (
    <>
      <Button variant="quiet" busy={busy} disabled={installing || s.status === 'install_failed'} onClick={() => power.mutate(stopped ? 'start' : 'stop')}>
        {stopped || installing ? <Play className="size-3.5" /> : <Square className="size-3.5" />} {stopped || installing ? t('hostServers.start') : t('hostServers.stop')}
      </Button>
      {extras}
    </>
  );
  const details = (
    <>
      {error && <ErrorBox>{(error as Error).message}</ErrorBox>}
      {s.public && <PlayerForward host={host} s={s} publicHost={publicHost} />}
      {manage && <RemoteManage base={`/admin/hosts/${host.id}/servers/${s.id}`} name={s.name} />}
      {showConsole && <RemoteConsole hostId={host.id} serverId={s.id} />}
    </>
  );

  if (card) {
    const led = STATUS[s.status as ServerStatus]?.led ?? 'bg-seam';
    const u = s.usage;
    const uptime = s.status === 'running' ? formatUptime(u?.startedAt) : null;
    const address = s.public?.length && publicHost && publicHost !== '127.0.0.1' ? `${publicHost}:${s.public[0]}` : null;
    const gauge = (label: string, text: string, pct: number) => (
      <div>
        <div className="flex justify-between text-dim"><span>{label}</span><span className="tabular-nums">{text}</span></div>
        <Bar pct={pct} className="mt-1" />
      </div>
    );
    const action = 'inline-flex flex-1 whitespace-nowrap items-center justify-center gap-1.5 h-8 px-2.5 rounded border text-xs disabled:opacity-40';
    const page = host.type === 'tunnel' ? remotePath(host.id, s.id) : null;
    const cover = <GameCover cover={card.egg?.cover} seed={card.egg?.id ?? s.game} />;
    return (
      <li className="min-w-0">
        <div
          className={`h-full rounded-lg border-2 border-sky-500/50 bg-rack overflow-hidden hover:border-sky-400 ${page ? 'cursor-pointer' : ''}`}
          onClick={(e) => {
            if (page && !(e.target as HTMLElement).closest('a, button, input, label')) void navigate(page);
          }}
        >
          {page ? <Link to={page} aria-label={s.name} className="block">{cover}</Link> : cover}
          <div className={`h-1 ${led}`} />
          <div className="p-4 space-y-3">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2">
                {page ? <Link to={page} className="min-w-0 font-medium truncate hover:text-amber">{s.name}</Link> : <p className="font-medium truncate">{s.name}</p>}
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border border-sky-500/40 bg-sky-500/10 text-sky-300">
                  <Monitor className="size-3" aria-hidden /> {host.name}
                </span>
              </div>
              <p className="text-xs text-dim mt-1">
                {state}
                {uptime && <span className="text-emerald-400 font-mono"> ({uptime})</span>} · {card.egg?.name ?? s.game}
              </p>
            </div>
            {s.joinCode !== undefined ? (
              <JoinCode code={s.joinCode} />
            ) : address ? (
              <button type="button" onClick={() => void navigator.clipboard?.writeText(address)} title={t('hostServers.copyAddress')} className="inline-flex items-center gap-2 font-mono text-sm hover:text-amber">
                {address} <Copy className="size-3.5 text-dim" aria-hidden />
              </button>
            ) : (
              <p className="text-xs text-dim">{t(s.public?.length ? 'hostServers.noPublicHost' : 'hostServers.notShared')}</p>
            )}
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={`${action} ${stopped ? 'border-amber bg-amber text-amber-ink font-semibold' : 'border-seam bg-rack-2'}`} disabled={busy || !stopped || s.status === 'install_failed'} onClick={() => power.mutate('start')}>
                <Play className="size-3.5" /> {t('hostServers.start')}
              </button>
              <button type="button" className={`${action} border-seam bg-rack-2`} disabled={busy || stopped || installing} onClick={() => restart.mutate()}>
                <RotateCcw className={`size-3.5 ${restart.isPending ? 'animate-spin' : ''}`} /> {t('hostServers.restart')}
              </button>
              <button type="button" className={`${action} border-seam bg-rack-2`} disabled={busy || stopped || installing} onClick={() => power.mutate('stop')}>
                <Square className="size-3.5" /> {t('hostServers.stop')}
              </button>
            </div>
            {u && (
              <div className="space-y-2 text-xs">
                {gauge(t('res.cpu'), u.cpu !== undefined ? `${u.cpu.toFixed(0)} % / ${u.cpuPercent ?? 100} %` : '–', u.cpu !== undefined ? u.cpu / (u.cpuPercent || 100) : 0)}
                {gauge(t('res.ram'), u.memMb !== undefined ? t('server.ramOf', { used: formatMb(u.memMb), max: formatMb(u.ramMb ?? 0) }) : formatMb(u.ramMb ?? 0), u.memMb !== undefined && u.ramMb ? u.memMb / u.ramMb : 0)}
                {gauge(t('res.disk'), u.diskUsedMb !== undefined ? t('server.ramOf', { used: formatMb(u.diskUsedMb), max: formatMb(u.diskMb ?? 0) }) : formatMb(u.diskMb ?? 0), u.diskUsedMb !== undefined && u.diskMb ? u.diskUsedMb / u.diskMb : 0)}
              </div>
            )}
            {error && <ErrorBox>{(error as Error).message}</ErrorBox>}
          </div>
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="flex-1 min-w-40">
          {host.type === 'tunnel' ? <Link to={remotePath(host.id, s.id)} className="font-medium hover:text-amber">{s.name}</Link> : s.name}{' '}
          {badge && <span className="rounded border border-seam bg-rack-2 px-1.5 py-0.5 text-xs text-dim">{badge}</span>}{' '}
          <span className="text-dim text-xs">{s.game} · {state}</span>
        </span>
        {buttons}
      </div>
      {details}
    </div>
  );
}

/** Fuer Spieler freigeben: der Hauptrechner oeffnet Ports und reicht den Verkehr durch den Tunnel an den Knoten. */
export function PlayerForward({ host, s, publicHost }: { host: HostRow; s: RemoteServer; publicHost?: string | undefined }) {
  const qc = useQueryClient();
  const ports = s.public ?? [];
  const shared = ports.length > 0;
  const [wantUdp, setWantUdp] = useState(false);
  const udp = shared ? Boolean(s.publicUdp) : wantUdp;
  const forward = useMutation({
    mutationFn: (body: { enabled: boolean; udp: boolean }) => api(`/admin/hosts/${host.id}/servers/${s.id}/forward`, { method: 'POST', body }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['host-servers', host.id] }),
  });
  // 127.0.0.1 heisst: am Hauptrechner ist noch keine oeffentliche Adresse eingetragen
  const known = publicHost && publicHost !== '127.0.0.1';

  // Mit Kennung verbindet sich das Spiel direkt mit dem Anschluss des Zusatzrechners: die Weiterleitung hilft nicht
  if (s.joinCode !== undefined) {
    const own = (s.ports ?? []).slice(0, 1).map((p) => `${p.port} (${p.protocol.toUpperCase()})`).join(', ');
    return (
      <div className="space-y-1.5 text-xs">
        <p className="text-dim">{s.router === 'open' ? t('router.state.open') : t('joinCode.direct', { host: host.name, ports: own || '–' })}</p>
        {s.router && s.router !== 'open' && <p>{t(`router.state.${s.router}`)}</p>}
        {shared && (
          <Button variant="quiet" busy={forward.isPending} onClick={() => forward.mutate({ enabled: false, udp })}>
            {t('forward.stop')}
          </Button>
        )}
        {forward.error && <ErrorBox>{(forward.error as Error).message}</ErrorBox>}
      </div>
    );
  }

  return (
    <div className="space-y-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        {shared && (
          <span className="text-sm">
            {known ? (
              <>
                {t('forward.address')}{' '}
                {ports.map((p) => (
                  <button key={p} type="button" onClick={() => void navigator.clipboard?.writeText(`${publicHost}:${p}`)} title={t('hostServers.copyAddress')} className="inline-flex items-center gap-1.5 font-mono mr-1 px-2 py-0.5 rounded border border-seam bg-rack-2 hover:text-amber">
                    {publicHost}:{p} <Copy className="size-3.5 text-dim" aria-hidden />
                  </button>
                ))}
              </>
            ) : (
              t('forward.noAddress', { ports: ports.join(', ') })
            )}
          </span>
        )}
        <Button variant="quiet" busy={forward.isPending} onClick={() => forward.mutate({ enabled: !shared, udp })}>
          {shared ? t('forward.stop') : t('forward.start')}
        </Button>
        <label className="flex items-center gap-1.5 text-dim">
          <input
            type="checkbox"
            checked={udp}
            disabled={forward.isPending}
            onChange={(e) => {
              setWantUdp(e.target.checked);
              if (shared) forward.mutate({ enabled: true, udp: e.target.checked });
            }}
          />
          {t('forward.udp')}
        </label>
      </div>
      {shared && <p className="text-dim">{t('forward.hint')}</p>}
      {forward.error && <ErrorBox>{(forward.error as Error).message}</ErrorBox>}
    </div>
  );
}

function CreateForm({ host, onDone }: { host: HostRow; onDone: () => void }) {
  const eggs = useQuery({ queryKey: ['eggs'], queryFn: () => api<{ eggs: EggSummary[] }>('/eggs') });
  const [name, setName] = useState('');
  const [eggId, setEggId] = useState('');
  const [ramMb, setRamMb] = useState(2048);
  const [cpu, setCpu] = useState(100);
  const create = useMutation({
    mutationFn: () => api(`/admin/hosts/${host.id}/servers`, { method: 'POST', body: { name: name.trim(), eggId, ramMb, cpuPercent: cpu } }),
    onSuccess: onDone,
  });

  return (
    <form
      className="space-y-3 rounded-lg border border-seam p-3"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <Field label={t('hostServers.name')}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={64} required />
      </Field>
      <Field label={t('hostServers.game')}>
        <select className="w-full rounded-md border border-seam bg-rack-2 px-3 py-2 text-sm" value={eggId} onChange={(e) => setEggId(e.target.value)} required>
          <option value="">{t('hostServers.pickGame')}</option>
          {eggs.data?.eggs.filter((e) => e.installable !== false).map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('hostServers.ram')}>
          <Input type="number" min={64} value={ramMb} onChange={(e) => setRamMb(Number(e.target.value))} />
        </Field>
        <Field label={t('hostServers.cpu')} hint={t('cluster.maxCpuHint')}>
          <Input type="number" min={1} value={cpu} onChange={(e) => setCpu(Number(e.target.value))} />
        </Field>
      </div>
      {create.error && <ErrorBox>{(create.error as Error).message}</ErrorBox>}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" busy={create.isPending} disabled={!name.trim() || !eggId}>{t('hostServers.create')}</Button>
        <Button type="button" variant="quiet" onClick={onDone}>{t('hostServers.cancel')}</Button>
      </div>
    </form>
  );
}

/** Konsole ueber den Tunnel. Die Anmeldung laeuft ueber das Sitzungs-Cookie der Oberflaeche. */
export function RemoteConsole({ hostId, serverId }: { hostId: string; serverId: string }) {
  const [lines, setLines] = useState<string[]>([]);
  const [command, setCommand] = useState('');
  const socket = useRef<WebSocket | null>(null);
  const box = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/api/v1/admin/hosts/${hostId}/servers/${serverId}/console`);
    socket.current = ws;
    setLines([]);
    const add = (...more: string[]) => setLines((all) => [...all, ...more].slice(-500));
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(String(e.data)) as { lines?: string[]; status?: string; message?: string; reason?: string };
        const text = msg.message ?? msg.reason ?? (msg.status ? `[${msg.status}]` : '');
        if (msg.lines) add(...msg.lines);
        else if (text) add(text);
      } catch {
        add(String(e.data));
      }
    };
    ws.onclose = () => add(t('hostServers.consoleClosed'));
    return () => {
      ws.onclose = null;
      ws.close();
    };
  }, [hostId, serverId]);

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines]);

  return (
    <div className="space-y-2">
      <pre ref={box} className="h-52 overflow-auto rounded-md border border-seam bg-black/40 p-2 text-xs font-mono whitespace-pre-wrap">{lines.join('\n')}</pre>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (command.trim() && socket.current?.readyState === WebSocket.OPEN) {
            socket.current.send(JSON.stringify({ type: 'command', data: command.trim() }));
            setCommand('');
          }
        }}
      >
        <Input value={command} onChange={(e) => setCommand(e.target.value)} placeholder={t('hostServers.command')} aria-label={t('hostServers.command')} />
        <Button type="submit" variant="quiet">{t('hostServers.send')}</Button>
      </form>
    </div>
  );
}
