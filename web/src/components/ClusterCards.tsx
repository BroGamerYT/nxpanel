import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { Button, ErrorBox, Field, Input } from './ui';
import { t } from '../lib/i18n';

/**
 * Cluster (nur Administratoren): Rechner einladen und verwalten (Master) bzw. selbst beitreten (Knoten).
 * Antwortet die Schnittstelle mit einem Fehler (kein Recht, Knoten-Modus), bleibt die Karte weg.
 */

interface ClusterNode { nodeId: string; name: string; fingerprint: string; online: boolean; coreVersion: string | null; lastSeenAt: string | null; rttMs: number | null; linked: boolean }
interface Invite { id: string; name: string; expiresAt: string }
interface Membership { joined: boolean; masterUrl: string | null; nodeId: string | null; state: string | null; detail: string | null }

interface Limits { eggs: '*' | string[]; maxRamMb: number; maxCpuPercent: number; maxDiskMb?: number | undefined; allowManage?: boolean | undefined; allowUpdate?: boolean | undefined; allowRouter?: boolean | undefined }
interface LimitsView { limits: Limits; usage: { ramMb: number; cpuPercent: number; servers: number }; canEnforce: boolean }
const NOTHING: Limits = { eggs: [], maxRamMb: 0, maxCpuPercent: 0 };

const card = 'space-y-4 rounded-lg border border-seam bg-rack p-5';
const row = 'flex flex-wrap items-center gap-3 rounded-md border border-seam bg-rack-2/40 p-3';

export function ClusterNodesCard() {
  const qc = useQueryClient();
  const data = useQuery({
    queryKey: ['cluster-nodes'],
    queryFn: () => api<{ nodes: ClusterNode[]; invites: Invite[] }>('/admin/cluster/nodes'),
    refetchInterval: 5_000,
    retry: false,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['cluster-nodes'] });
    void qc.invalidateQueries({ queryKey: ['hosts'] });
  };
  const [name, setName] = useState('');
  const [copied, setCopied] = useState(false);
  const invite = useMutation({
    mutationFn: () => api<{ invite: { id: string; code: string; expiresAt: string } }>('/admin/cluster/invites', { method: 'POST', body: { name: name.trim() } }),
    onSuccess: () => {
      setName('');
      setCopied(false);
      refresh();
    },
  });
  const dropInvite = useMutation({
    mutationFn: (id: string) => api(`/admin/cluster/invites/${id}`, { method: 'DELETE' }),
    onSuccess: (_r, id) => {
      if (invite.data?.invite.id === id) invite.reset();
      refresh();
    },
  });
  const revoke = useMutation({ mutationFn: (nodeId: string) => api(`/admin/cluster/nodes/${nodeId}`, { method: 'DELETE' }), onSuccess: refresh });
  const link = useMutation({ mutationFn: (n: ClusterNode) => api('/admin/hosts/tunnel', { method: 'POST', body: { name: n.name, nodeId: n.nodeId } }), onSuccess: refresh });

  if (!data.data) return null;
  const { nodes, invites } = data.data;
  // Der Code wird nur solange gezeigt, wie die Einladung offen ist
  const shown = invite.data && invites.some((i) => i.id === invite.data.invite.id) ? invite.data.invite : null;

  return (
    <section className={card}>
      <div>
        <h2 className="font-medium">{t('cluster.nodesTitle')}</h2>
        <p className="text-sm text-dim mt-0.5">{t('cluster.nodesIntro')}</p>
      </div>

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          invite.mutate();
        }}
      >
        <Field label={t('cluster.inviteName')} htmlFor="cluster-invite-name">
          <Input id="cluster-invite-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} />
        </Field>
        <Button type="submit" variant="primary" busy={invite.isPending}>{t('cluster.invite')}</Button>
      </form>

      {shown && (
        <div className="rounded-md border border-amber/40 bg-amber/10 p-3 space-y-1">
          <p className="text-sm">{t('cluster.codeIntro', { time: new Date(shown.expiresAt).toLocaleTimeString() })}</p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="text-xl font-mono tracking-widest select-all">{shown.code}</code>
            <Button
              variant="quiet"
              onClick={() => {
                void navigator.clipboard?.writeText(shown.code).then(() => setCopied(true));
              }}
            >
              <Copy className="size-3.5" /> {copied ? t('cluster.copied') : t('cluster.copy')}
            </Button>
          </div>
        </div>
      )}

      {invites.map((i) => (
        <div key={i.id} className={row}>
          <div className="flex-1 text-sm">
            {t('cluster.openInvite', { name: i.name || '–', time: new Date(i.expiresAt).toLocaleTimeString() })}
          </div>
          <Button variant="quiet" busy={dropInvite.isPending && dropInvite.variables === i.id} onClick={() => dropInvite.mutate(i.id)}>
            {t('cluster.withdraw')}
          </Button>
        </div>
      ))}

      {nodes.length === 0 && <p className="text-sm text-dim">{t('cluster.noNodes')}</p>}
      {nodes.map((n) => (
        <div key={n.nodeId} className={row}>
          <span className={`size-2.5 rounded-full shrink-0 ${n.online ? 'bg-led-run' : 'bg-led-stop'}`} aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium truncate">{n.name}</div>
            <div className="text-xs text-dim">
              {n.online ? t('cluster.online') : t('cluster.offline')}
              {n.coreVersion && ` · v${n.coreVersion}`}
              {n.rttMs != null && ` · ${Math.round(n.rttMs)} ms`}
              {!n.online && n.lastSeenAt && ` · ${new Date(n.lastSeenAt).toLocaleString()}`}
              {' · '}
              {t('cluster.fingerprint')} <span className="font-mono">{n.fingerprint}</span>
            </div>
          </div>
          {n.linked ? (
            <span className="text-xs text-dim">{t('hosts.tunnelLinked')}</span>
          ) : (
            <Button variant="primary" disabled={!n.online} busy={link.isPending && link.variables?.nodeId === n.nodeId} onClick={() => link.mutate(n)}>
              {t('hosts.tunnelLink')}
            </Button>
          )}
          <Button
            variant="quiet"
            title={t('cluster.revoke')}
            busy={revoke.isPending && revoke.variables === n.nodeId}
            onClick={() => {
              if (confirm(t('cluster.revokeConfirm', { name: n.name }))) revoke.mutate(n.nodeId);
            }}
          >
            <Trash2 className="size-3.5" /> {t('cluster.revoke')}
          </Button>
        </div>
      ))}

      {[invite, dropInvite, revoke, link].map((m, i) => m.error && <ErrorBox key={i}>{(m.error as Error).message}</ErrorBox>)}
    </section>
  );
}

/** Arbeitsspeicher in GB eingeben, gespeichert wird in MB. */
function GbInput({ id, mb, onChange }: { id: string; mb: number; onChange: (mb: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Input
      id={id}
      type="number"
      min={0}
      step={0.5}
      value={text ?? Math.round((mb / 1024) * 100) / 100}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value !== '') onChange(Math.max(0, Math.round(Number(e.target.value) * 1024)));
      }}
      onBlur={() => setText(null)}
    />
  );
}

function LimitsFields({ value, onChange }: { value: Limits; onChange: (v: Limits) => void }) {
  const eggs = useQuery({ queryKey: ['eggs'], queryFn: () => api<{ eggs: { id: string; name: string }[] }>('/eggs') });
  const all = value.eggs === '*';
  const picked = value.eggs === '*' ? [] : value.eggs;
  const number = (raw: string) => Math.max(0, Math.floor(Number(raw) || 0));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <Field label={t('cluster.maxRam')} htmlFor="cluster-max-ram">
          <GbInput id="cluster-max-ram" mb={value.maxRamMb} onChange={(maxRamMb) => onChange({ ...value, maxRamMb })} />
        </Field>
        <Field label={t('cluster.maxCpu')} htmlFor="cluster-max-cpu" hint={t('cluster.maxCpuHint')}>
          <Input id="cluster-max-cpu" type="number" min={0} step={50} value={value.maxCpuPercent} onChange={(e) => onChange({ ...value, maxCpuPercent: number(e.target.value) })} />
        </Field>
        <Field label={t('cluster.maxDisk')} htmlFor="cluster-max-disk" hint={t('cluster.maxDiskHint')}>
          <Input id="cluster-max-disk" type="number" min={0} step={10} value={value.maxDiskMb === undefined ? '' : Math.round(value.maxDiskMb / 1024)} onChange={(e) => onChange({ ...value, maxDiskMb: e.target.value === '' ? undefined : number(e.target.value) * 1024 })} />
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t('cluster.games')}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={all} onChange={(e) => onChange({ ...value, eggs: e.target.checked ? '*' : [] })} />
          {t('cluster.allGames')}
        </label>
        {!all && (
          <div className="grid max-h-48 gap-1 overflow-y-auto rounded-md border border-seam bg-rack-2/40 p-2 sm:grid-cols-2">
            {eggs.data?.eggs.map((egg) => (
              <label key={egg.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={picked.includes(egg.id)}
                  onChange={(e) => onChange({ ...value, eggs: e.target.checked ? [...picked, egg.id] : picked.filter((x) => x !== egg.id) })}
                />
                <span className="truncate">{egg.name}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <label className="flex items-start gap-2 rounded-md border border-led-crash/40 bg-led-crash/10 p-3 text-sm">
        <input type="checkbox" className="mt-0.5" checked={value.allowManage === true} onChange={(e) => onChange({ ...value, allowManage: e.target.checked })} />
        <span>
          {t('cluster.allowManage')}
          <span className="block text-xs text-dim">{t('cluster.allowManageHint')}</span>
        </span>
      </label>
      <label className="flex items-start gap-2 rounded-md border border-seam bg-rack-2/40 p-3 text-sm">
        <input type="checkbox" className="mt-0.5" checked={value.allowUpdate === true} onChange={(e) => onChange({ ...value, allowUpdate: e.target.checked })} />
        <span>
          {t('cluster.allowUpdate')}
          <span className="block text-xs text-dim">{t('cluster.allowUpdateHint')}</span>
        </span>
      </label>
      <label className="flex items-start gap-2 rounded-md border border-seam bg-rack-2/40 p-3 text-sm">
        <input type="checkbox" className="mt-0.5" checked={value.allowRouter === true} onChange={(e) => onChange({ ...value, allowRouter: e.target.checked })} />
        <span>
          {t('cluster.allowRouter')}
          <span className="block text-xs text-dim">{t('cluster.allowRouterHint')}</span>
        </span>
      </label>
    </div>
  );
}

/** Grenzen eines beigetretenen Rechners ansehen und aendern. */
function LimitsEditor() {
  const qc = useQueryClient();
  const data = useQuery({ queryKey: ['cluster-limits'], queryFn: () => api<LimitsView>('/admin/cluster/limits'), refetchInterval: 10_000, retry: false });
  const [draft, setDraft] = useState<Limits | null>(null);
  const save = useMutation({
    mutationFn: (limits: Limits) => api('/admin/cluster/limits', { method: 'PUT', body: limits }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['cluster-limits'] });
      setDraft(null);
    },
  });
  if (!data.data) return null;
  const { limits, usage, canEnforce } = data.data;
  const value = draft ?? limits;
  const nothing = limits.maxRamMb === 0 || limits.maxCpuPercent === 0 || (limits.eggs !== '*' && limits.eggs.length === 0);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(value);
      }}
    >
      <div>
        <h3 className="text-sm font-medium">{t('cluster.limitsTitle')}</h3>
        <p className="text-sm text-dim">{t('cluster.limitsIntro')}</p>
        <p className="text-xs text-dim mt-1">{t('cluster.usage', { servers: usage.servers, ram: Math.round((usage.ramMb / 1024) * 10) / 10, cpu: usage.cpuPercent })}</p>
      </div>
      {!canEnforce && <ErrorBox>{t('cluster.cannotEnforce')}</ErrorBox>}
      {nothing && !draft && <p className="text-sm text-amber">{t('cluster.nothingOffered')}</p>}
      <LimitsFields value={value} onChange={setDraft} />
      <Button type="submit" variant="primary" busy={save.isPending} disabled={!draft}>{t('cluster.saveLimits')}</Button>
      {save.error && <ErrorBox>{(save.error as Error).message}</ErrorBox>}
    </form>
  );
}

/** Am Zusatzrechner: welche eigenen Server der Hauptrechner sehen und bedienen darf. */
function SharedServers() {
  const qc = useQueryClient();
  type Entry = { id: string; name: string; shared: boolean; fromMain: boolean };
  const list = useQuery({ queryKey: ['cluster-shared'], queryFn: () => api<{ servers: Entry[] }>('/admin/cluster/shared') });
  const set = useMutation({
    mutationFn: (s: Entry) => api(`/admin/cluster/shared/${s.id}`, { method: 'PUT', body: { shared: !s.shared } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cluster-shared'] }),
  });
  const servers = list.data?.servers ?? [];
  if (!servers.length) return null;
  return (
    <div className="space-y-2 max-w-md">
      <h3 className="text-sm font-medium">{t('cluster.shareTitle')}</h3>
      <p className="text-xs text-dim">{t('cluster.shareHint')}</p>
      {servers.map((s) => (
        <label key={s.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.shared || s.fromMain} disabled={s.fromMain || set.isPending} onChange={() => set.mutate(s)} />
          <span className="truncate">{s.name}</span>
          {s.fromMain && <span className="text-xs text-dim">{t('cluster.shareFromMain')}</span>}
        </label>
      ))}
      {set.error && <ErrorBox>{(set.error as Error).message}</ErrorBox>}
    </div>
  );
}

export function ClusterMembershipCard() {
  const qc = useQueryClient();
  const data = useQuery({
    queryKey: ['cluster-membership'],
    queryFn: () => api<{ membership: Membership }>('/admin/cluster/membership'),
    refetchInterval: 5_000,
    retry: false,
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['cluster-membership'] });
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [trust, setTrust] = useState(false);
  const [offer, setOffer] = useState<Limits>(NOTHING);
  const join = useMutation({
    mutationFn: () => api('/admin/cluster/membership', { method: 'POST', body: { address: address.trim(), code: code.trim(), acceptTrust: trust, limits: offer } }),
    onSuccess: () => {
      setCode('');
      setTrust(false);
      refresh();
    },
  });
  const leave = useMutation({ mutationFn: () => api('/admin/cluster/membership', { method: 'DELETE' }), onSuccess: refresh });

  const m = data.data?.membership;
  if (!m) return null;
  const stateText = m.state === 'online' ? t('cluster.stateOnline') : m.state === 'revoked' ? t('cluster.stateRevoked') : t('cluster.stateOffline');

  return (
    <section className={card}>
      <div>
        <h2 className="font-medium">{t('cluster.joinTitle')}</h2>
        <p className="text-sm text-dim mt-0.5">{t('cluster.joinIntro')}</p>
      </div>
      {m.joined ? (
        <div className={row}>
          <span className={`size-2.5 rounded-full shrink-0 ${m.state === 'online' ? 'bg-led-run' : m.state === 'revoked' ? 'bg-led-crash' : 'bg-led-start'}`} aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-mono truncate">{m.masterUrl}</div>
            <div className="text-xs text-dim">{stateText}{m.detail && ` · ${m.detail}`}</div>
          </div>
          <Button
            variant="quiet"
            busy={leave.isPending}
            onClick={() => {
              if (confirm(t('cluster.leaveConfirm'))) leave.mutate();
            }}
          >
            {t('cluster.leave')}
          </Button>
        </div>
      ) : (
        <form
          className="space-y-3 max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            join.mutate();
          }}
        >
          <Field label={t('cluster.masterAddress')} htmlFor="cluster-address" hint={t('cluster.masterAddressHint')}>
            <Input id="cluster-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} required />
          </Field>
          <Field label={t('cluster.code')} htmlFor="cluster-code">
            <Input id="cluster-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={64} autoComplete="off" required />
          </Field>
          <LimitsFields value={offer} onChange={setOffer} />
          <label className="flex items-start gap-2 rounded-md border border-led-crash/40 bg-led-crash/10 p-3 text-sm">
            <input type="checkbox" className="mt-0.5" checked={trust} onChange={(e) => setTrust(e.target.checked)} />
            <span>{t('cluster.trust')}</span>
          </label>
          <Button type="submit" variant="primary" busy={join.isPending} disabled={!trust || !address.trim() || !code.trim()}>
            {t('cluster.join')}
          </Button>
        </form>
      )}
      {m.joined && <LimitsEditor />}
      {m.joined && <SharedServers />}
      {join.error && <ErrorBox>{(join.error as Error).message}</ErrorBox>}
      {leave.error && <ErrorBox>{(leave.error as Error).message}</ErrorBox>}
    </section>
  );
}
