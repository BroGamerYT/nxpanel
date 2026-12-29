import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Copy, Monitor, Play, RotateCcw, Square, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { STATUS, formatMb, formatUptime } from '../lib/status';
import type { EggSummary, HostRow, ServerStatus } from '../lib/types';
import { PlayerForward, useHostServers, useRemoteActions, type RemoteServer } from '../components/HostServers';
import { JoinCode } from '../components/JoinCode';
import { RemoteManage } from '../components/RemoteManage';
import { Console, type ConsoleHandle } from '../components/Console';
import { useRemoteHosts } from '../components/RemoteServerList';
import { Button, ErrorBox, Spinner } from '../components/ui';
import { Bar } from '../components/Dashboard';

const TABS = [
  ['console', 'server.tab.console'],
  ['files', 'server.tab.files'],
  ['backups', 'server.tab.backups'],
  ['settings', 'server.tab.settings'],
] as const;

/** Serverseite fuer einen Server auf einem anderen Rechner: aufgebaut wie die der eigenen Server. */
export function RemoteServerPage() {
  const { hostId = '', serverId = '' } = useParams();
  const hosts = useRemoteHosts(true);
  const host = hosts.find((h) => h.id === hostId);
  const list = useHostServers(hostId);
  const s = list.data?.servers.find((x) => x.id === serverId);
  if (host && s) return <Loaded host={host} s={s} publicHost={list.data?.publicHost} />;
  if (list.error) return <ErrorBox>{(list.error as Error).message}</ErrorBox>;
  if (list.data && !s) return <p className="text-dim">{t('common.notFound')}</p>;
  return <Spinner />;
}

function Loaded({ host, s, publicHost }: { host: HostRow; s: RemoteServer; publicHost?: string | undefined }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('console');
  const eggs = useQuery({ queryKey: ['eggs'], queryFn: () => api<{ eggs: EggSummary[] }>('/eggs') });
  const egg = eggs.data?.eggs.find((e) => e.id === s.game || e.name === s.game);
  const { power, remove, restart, error, busy, stopped, installing } = useRemoteActions(host, s);
  const u = s.usage;
  const uptime = s.status === 'running' ? formatUptime(u?.startedAt) : null;
  const address = s.public?.length && publicHost && publicHost !== '127.0.0.1' ? `${publicHost}:${s.public[0]}` : null;
  const state = installing ? t('hostServers.installing') : s.status === 'install_failed' ? t('hostServers.installFailed') : STATUS[s.status as ServerStatus]?.label ?? s.status;
  const gauge = (label: string, text: string, pct: number) => (
    <div className="rounded-lg border border-seam bg-rack p-3 text-xs">
      <div className="flex justify-between text-dim"><span>{label}</span><span className="tabular-nums">{text}</span></div>
      <Bar pct={pct} className="mt-2" />
    </div>
  );

  return (
    <div className="space-y-4">
      <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-dim hover:text-ink">
        <ArrowLeft className="size-4" /> {t('nav.servers')}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold flex flex-wrap items-center gap-2">
            {s.name}
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border border-sky-500/40 bg-sky-500/10 text-sky-300">
              <Monitor className="size-3" aria-hidden /> {host.name}
            </span>
          </h1>
          <p className="text-sm text-dim mt-1">
            {state}
            {uptime && <span className="text-emerald-400 font-mono"> ({uptime})</span>} · {egg?.name ?? s.game}
          </p>
          {s.joinCode !== undefined && <div className="mt-1"><JoinCode code={s.joinCode} /></div>}
          {s.joinCode === undefined && address && (
            <button type="button" onClick={() => void navigator.clipboard?.writeText(address)} title={t('hostServers.copyAddress')} className="inline-flex items-center gap-2 font-mono text-sm mt-1 hover:text-amber">
              {address} <Copy className="size-3.5 text-dim" aria-hidden />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" busy={busy} disabled={!stopped || s.status === 'install_failed'} onClick={() => power.mutate('start')}>
            <Play className="size-3.5" /> {t('hostServers.start')}
          </Button>
          <Button variant="quiet" busy={restart.isPending} disabled={busy || stopped || installing} onClick={() => restart.mutate()}>
            <RotateCcw className="size-3.5" /> {t('hostServers.restart')}
          </Button>
          <Button variant="quiet" disabled={busy || stopped || installing} onClick={() => power.mutate('stop')}>
            <Square className="size-3.5" /> {t('hostServers.stop')}
          </Button>
          {!s.shared && (
            <Button
              variant="quiet"
              disabled={busy || !stopped}
              title={stopped ? t('hostServers.remove') : t('hostServers.stopFirst')}
              onClick={() => {
                if (window.confirm(t('hostServers.removeConfirm', { name: s.name }))) remove.mutate(undefined, { onSuccess: () => void navigate('/') });
              }}
            >
              <Trash2 className="size-3.5" /> {t('hostServers.remove')}
            </Button>
          )}
        </div>
      </header>
      {error && <ErrorBox>{(error as Error).message}</ErrorBox>}
      {u && (
        <div className="grid gap-3 sm:grid-cols-3">
          {gauge(t('res.cpu'), u.cpu !== undefined ? `${u.cpu.toFixed(0)} % / ${u.cpuPercent ?? 100} %` : '–', u.cpu !== undefined ? u.cpu / (u.cpuPercent || 100) : 0)}
          {gauge(t('res.ram'), u.memMb !== undefined ? t('server.ramOf', { used: formatMb(u.memMb), max: formatMb(u.ramMb ?? 0) }) : formatMb(u.ramMb ?? 0), u.memMb !== undefined && u.ramMb ? u.memMb / u.ramMb : 0)}
          {gauge(t('res.disk'), u.diskUsedMb !== undefined ? t('server.ramOf', { used: formatMb(u.diskUsedMb), max: formatMb(u.diskMb ?? 0) }) : formatMb(u.diskMb ?? 0), u.diskUsedMb !== undefined && u.diskMb ? u.diskUsedMb / u.diskMb : 0)}
        </div>
      )}
      {s.public && <PlayerForward host={host} s={s} publicHost={publicHost} />}

      <nav className="flex flex-wrap gap-1 border-b border-seam px-1" role="tablist">
        {TABS.map(([key, label]) => (
          <button
            key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`px-3 h-10 text-sm -mb-px border-b-2 shrink-0 ${tab === key ? 'border-amber text-ink' : 'border-transparent text-dim hover:text-ink'}`}
          >
            {t(label)}
          </button>
        ))}
      </nav>
      {/* Konsole bleibt eingehaengt, damit beim Reiterwechsel nichts verloren geht */}
      <div hidden={tab !== 'console'}>
        <FullConsole hostId={host.id} serverId={s.id} running={!stopped && !installing} />
      </div>
      {tab !== 'console' && <RemoteManage key={tab} base={`/admin/hosts/${host.id}/servers/${s.id}`} name={s.name} only={tab} />}
    </div>
  );
}

/** Dieselbe Konsole wie bei eigenen Servern, gespeist aus dem Tunnel zum anderen Rechner. */
function FullConsole({ hostId, serverId, running }: { hostId: string; serverId: string; running: boolean }) {
  const view = useRef<ConsoleHandle>(null);
  const socket = useRef<WebSocket | null>(null);

  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/api/v1/admin/hosts/${hostId}/servers/${serverId}/console`);
    socket.current = ws;
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(String(e.data)) as { lines?: string[]; status?: string; message?: string; reason?: string };
        const text = msg.message ?? msg.reason ?? (msg.status ? `[${msg.status}]` : '');
        if (msg.lines) view.current?.write(msg.lines);
        else if (text) view.current?.write([text]);
      } catch {
        view.current?.write([String(e.data)]);
      }
    };
    ws.onclose = () => view.current?.write([t('hostServers.consoleClosed')]);
    return () => {
      ws.onclose = null;
      ws.close();
    };
  }, [hostId, serverId]);

  return (
    <Console
      ref={view}
      canCommand={running}
      readonlyReason={t('console.notRunning')}
      onCommand={(data) => {
        if (socket.current?.readyState !== WebSocket.OPEN) return false;
        socket.current.send(JSON.stringify({ type: 'command', data }));
        return true;
      }}
    />
  );
}
