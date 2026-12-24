import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Square, Trash2, Terminal, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import type { EggSummary, HostRow } from '../lib/types';
import { Button, ErrorBox, Field, Input, Spinner } from './ui';

interface RemoteServer {
  id: string;
  name: string;
  game: string;
  status: string;
}

/** Server eines gekoppelten Cores oder Cluster-Knotens: auflisten, anlegen, starten, stoppen, loeschen, Konsole. */
export function HostServers({ host }: { host: HostRow }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [consoleOf, setConsoleOf] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['host-servers', host.id], queryFn: () => api<{ servers: RemoteServer[] }>(`/admin/hosts/${host.id}/servers`), refetchInterval: 5_000 });
  const reload = () => void qc.invalidateQueries({ queryKey: ['host-servers', host.id] });
  const power = useMutation({ mutationFn: (v: { id: string; action: 'start' | 'stop' }) => api(`/admin/hosts/${host.id}/servers/${v.id}/power`, { method: 'POST', body: { action: v.action } }), onSuccess: reload });
  const remove = useMutation({ mutationFn: (id: string) => api(`/admin/hosts/${host.id}/servers/${id}`, { method: 'DELETE' }), onSuccess: reload });
  const error = list.error ?? power.error ?? remove.error;
  const busy = power.isPending || remove.isPending;

  return (
    <div className="mt-4 border-t border-seam pt-3 space-y-3">
      {list.isLoading && <Spinner />}
      {list.data && list.data.servers.length === 0 && <p className="text-sm text-dim">{t('hostServers.none')}</p>}
      {list.data?.servers.map((s) => {
        const stopped = s.status === 'offline' || s.status === 'error' || s.status === 'install_failed';
        const installing = s.status === 'installing';
        return (
          <div key={s.id} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="flex-1 min-w-40">
                {s.name} <span className="text-dim text-xs">{s.game} · {installing ? t('hostServers.installing') : s.status === 'install_failed' ? t('hostServers.installFailed') : s.status}</span>
              </span>
              <Button variant="quiet" busy={busy} disabled={installing || s.status === 'install_failed'} onClick={() => power.mutate({ id: s.id, action: stopped ? 'start' : 'stop' })}>
                {stopped || installing ? <Play className="size-3.5" /> : <Square className="size-3.5" />} {stopped || installing ? t('hostServers.start') : t('hostServers.stop')}
              </Button>
              {host.type === 'tunnel' && (
                <Button variant="quiet" onClick={() => setConsoleOf(consoleOf === s.id ? null : s.id)}>
                  <Terminal className="size-3.5" /> {t('hostServers.console')}
                </Button>
              )}
              <Button
                variant="quiet"
                busy={busy}
                disabled={!stopped}
                title={stopped ? t('hostServers.remove') : t('hostServers.stopFirst')}
                onClick={() => {
                  if (window.confirm(t('hostServers.removeConfirm', { name: s.name }))) remove.mutate(s.id);
                }}
              >
                <Trash2 className="size-3.5" /> {t('hostServers.remove')}
              </Button>
            </div>
            {consoleOf === s.id && <RemoteConsole hostId={host.id} serverId={s.id} />}
          </div>
        );
      })}
      {error && <ErrorBox>{(error as Error).message}</ErrorBox>}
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
function RemoteConsole({ hostId, serverId }: { hostId: string; serverId: string }) {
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
