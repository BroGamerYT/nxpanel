import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { uploadFile } from '../lib/upload';
import type { BackupItem, EggVariable } from '../lib/types';
import { Button, ErrorBox, Field, Input, Select, Spinner } from './ui';

/**
 * Dateien, Backups und Einstellungen eines Servers auf einem Zusatzrechner. Ob das erlaubt ist, entscheidet der
 * Zusatzrechner selbst; lehnt er ab, steht seine Meldung hier.
 */

interface Entry { name: string; path: string; is_directory: boolean; size: number }
type Variable = EggVariable & { value: string; isSet: boolean };

const link = 'inline-flex items-center rounded-md border border-seam bg-rack-2 px-3 h-8 text-sm hover:bg-seam';
const small = '!h-8 !px-3';
const size = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);
const errorText = (e: unknown) => (e as Error).message;

export type ManageTab = 'files' | 'backups' | 'settings';

/** `only`: genau ein Bereich ohne eigene Reiter - fuer die Serverseite, die ihre eigenen Reiter hat. */
export function RemoteManage({ base, name, only }: { base: string; name: string; only?: ManageTab }) {
  const [tab, setTab] = useState<ManageTab>('files');
  if (only) return only === 'files' ? <Files base={base} /> : only === 'backups' ? <Backups base={base} /> : <Settings base={base} name={name} />;
  return (
    <div className="space-y-3 rounded-lg border border-seam p-3">
      <div className="flex flex-wrap gap-2" role="tablist">
        {(['files', 'backups', 'settings'] as const).map((id) => (
          <Button key={id} role="tab" aria-selected={tab === id} variant={tab === id ? 'primary' : 'quiet'} className={small} onClick={() => setTab(id)}>
            {t(`manage.${id}`)}
          </Button>
        ))}
      </div>
      {tab === 'files' && <Files base={base} />}
      {tab === 'backups' && <Backups base={base} />}
      {tab === 'settings' && <Settings base={base} name={name} />}
    </div>
  );
}

function Files({ base }: { base: string }) {
  const qc = useQueryClient();
  const [dir, setDir] = useState('');
  const [open, setOpen] = useState<{ path: string; content: string } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['remote-files', base, dir], queryFn: () => api<{ entries: Entry[] }>(`${base}/manage/files?path=${encodeURIComponent(dir)}`), retry: false });
  const reload = () => void qc.invalidateQueries({ queryKey: ['remote-files', base] });
  const act = useMutation({ mutationFn: (a: { sub: string; method: string; body: unknown }) => api(`${base}/manage/${a.sub}`, { method: a.method, body: a.body }), onSuccess: reload });
  const read = useMutation({ mutationFn: (path: string) => api<{ path: string; content: string }>(`${base}/manage/files/content?path=${encodeURIComponent(path)}`), onSuccess: (r) => setOpen(r) });
  const save = useMutation({
    mutationFn: (file: { path: string; content: string }) => api(`${base}/manage/files/content`, { method: 'PUT', body: file }),
    onSuccess: () => {
      setOpen(null);
      reload();
    },
  });
  const join = (entry: string) => (dir ? `${dir}/${entry}` : entry);
  const upload = async (file: File) => {
    setUploadError(null);
    setProgress(0);
    const res = await uploadFile(`${base}/upload?path=${encodeURIComponent(dir)}`, file, setProgress);
    setProgress(null);
    if (res.error) setUploadError(res.error);
    reload();
  };
  const error = list.error ?? act.error ?? read.error ?? save.error;

  if (open) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-mono">{open.path}</p>
        <textarea
          className="h-72 w-full rounded-md border border-seam bg-rack-2 p-2 font-mono text-xs"
          spellCheck={false}
          value={open.content}
          onChange={(e) => setOpen({ ...open, content: e.target.value })}
          aria-label={open.path}
        />
        {save.error && <ErrorBox>{errorText(save.error)}</ErrorBox>}
        <div className="flex gap-2">
          <Button variant="primary" busy={save.isPending} onClick={() => save.mutate(open)}>{t('manage.save')}</Button>
          <Button onClick={() => setOpen(null)}>{t('manage.close')}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 min-w-32 text-sm font-mono">/{dir}</span>
        {dir && <Button className={small} onClick={() => setDir(dir.split('/').slice(0, -1).join('/'))}>{t('manage.up')}</Button>}
        <Button
          className={small}
          onClick={() => {
            const folder = window.prompt(t('manage.folderName'))?.trim();
            if (folder) act.mutate({ sub: 'files/directory', method: 'POST', body: { path: join(folder) } });
          }}
        >
          {t('manage.newFolder')}
        </Button>
        <label className={`${link} cursor-pointer`}>
          {progress === null ? t('manage.upload') : `${progress} %`}
          <input
            type="file"
            className="sr-only"
            disabled={progress !== null}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
        </label>
      </div>
      {error && <ErrorBox>{errorText(error)}</ErrorBox>}
      {uploadError && <ErrorBox>{uploadError}</ErrorBox>}
      {(list.isLoading || read.isPending) && <Spinner />}
      <ul className="max-h-80 divide-y divide-seam overflow-y-auto">
        {list.data?.entries.map((e) => (
          <li key={e.path} className="flex flex-wrap items-center gap-2 py-1 text-sm">
            <button type="button" className="flex-1 min-w-40 truncate text-left hover:underline" onClick={() => (e.is_directory ? setDir(e.path) : read.mutate(e.path))}>
              {e.is_directory ? `📁 ${e.name}` : e.name}
            </button>
            {!e.is_directory && <span className="text-xs text-dim">{size(e.size)}</span>}
            {!e.is_directory && <a className={link} href={`/api/v1${base}/download?path=${encodeURIComponent(e.path)}`} download={e.name}>{t('manage.download')}</a>}
            <Button
              className={small}
              onClick={() => {
                const next = window.prompt(t('manage.renameTo'), e.name)?.trim();
                if (next && next !== e.name) act.mutate({ sub: 'files/rename', method: 'POST', body: { from: e.path, to: join(next) } });
              }}
            >
              {t('manage.rename')}
            </Button>
            <Button
              variant="danger"
              className={small}
              onClick={() => {
                if (window.confirm(t('manage.deleteConfirm', { name: e.name }))) act.mutate({ sub: 'files', method: 'DELETE', body: { path: e.path } });
              }}
            >
              {t('manage.delete')}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Backups({ base }: { base: string }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const list = useQuery({ queryKey: ['remote-backups', base], queryFn: () => api<{ backups: BackupItem[] }>(`${base}/manage/backups`), refetchInterval: 4_000, retry: false });
  const act = useMutation({
    mutationFn: (a: { sub: string; method: string; body?: unknown }) => api<{ running?: boolean }>(`${base}/manage/${a.sub}`, { method: a.method, body: a.body }),
    onSuccess: () => {
      setName('');
      void qc.invalidateQueries({ queryKey: ['remote-backups', base] });
    },
  });
  const error = list.error ?? act.error;
  return (
    <div className="space-y-2">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          act.mutate({ sub: 'backups', method: 'POST', body: name.trim() ? { name: name.trim() } : {} });
        }}
      >
        <Input className="!w-60" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('manage.backupName')} aria-label={t('manage.backupName')} />
        <Button type="submit" variant="primary" busy={act.isPending}>{t('manage.backupCreate')}</Button>
      </form>
      {error && <ErrorBox>{errorText(error)}</ErrorBox>}
      {act.data?.running && <p className="text-sm text-dim">{t('manage.restoreRunning')}</p>}
      {list.isLoading && <Spinner />}
      {list.data?.backups.length === 0 && <p className="text-sm text-dim">{t('manage.noBackups')}</p>}
      {list.data?.backups.map((b) => (
        <div key={b.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="flex-1 min-w-40">
            {b.name} <span className="text-xs text-dim">{b.status === 'completed' ? size(b.bytes) : t(`manage.status.${b.status}`)}</span>
          </span>
          {b.status === 'completed' && (
            <>
              <a className={link} href={`/api/v1${base}/download?backupId=${b.id}`} download={b.filename}>{t('manage.download')}</a>
              <Button
                className={small}
                disabled={act.isPending}
                onClick={() => {
                  if (window.confirm(t('manage.restoreConfirm', { name: b.name }))) act.mutate({ sub: `backups/${b.id}/restore`, method: 'POST', body: {} });
                }}
              >
                {t('manage.restore')}
              </Button>
            </>
          )}
          <Button
            variant="danger"
            className={small}
            disabled={act.isPending || b.locked}
            onClick={() => {
              if (window.confirm(t('manage.deleteConfirm', { name: b.name }))) act.mutate({ sub: `backups/${b.id}`, method: 'DELETE' });
            }}
          >
            {t('manage.delete')}
          </Button>
        </div>
      ))}
    </div>
  );
}

function Settings({ base, name }: { base: string; name: string }) {
  const qc = useQueryClient();
  const [newName, setNewName] = useState(name);
  const [autoRestart, setAutoRestart] = useState('');
  const [autoStart, setAutoStart] = useState('');
  const [router, setRouter] = useState('');
  const [limits, setLimits] = useState({ ramMb: '', cpuPercent: '', diskGb: '' });
  const [changed, setChanged] = useState<Record<string, string>>({});
  const startup = useQuery({ queryKey: ['remote-startup', base], queryFn: () => api<{ variables: Variable[] }>(`${base}/manage/startup`), retry: false });
  // Nur abschicken, was wirklich ausgefuellt oder geaendert ist
  const save = useMutation({
    mutationFn: async () => {
      const general = { ...(newName.trim() && newName.trim() !== name ? { name: newName.trim() } : {}), ...(autoRestart ? { autoRestart: autoRestart === 'on' } : {}), ...(autoStart ? { autoStart: autoStart === 'on' } : {}), ...(router ? { routerPorts: router === 'on' } : {}) };
      const resources = {
        ...(limits.ramMb ? { ramMb: Number(limits.ramMb) } : {}),
        ...(limits.cpuPercent ? { cpuPercent: Number(limits.cpuPercent) } : {}),
        ...(limits.diskGb ? { diskMb: Number(limits.diskGb) * 1024 } : {}),
      };
      if (Object.keys(general).length) await api(`${base}/manage/general`, { method: 'PATCH', body: general });
      if (Object.keys(resources).length) await api(`${base}/manage/resources`, { method: 'PATCH', body: resources });
      if (Object.keys(changed).length) await api(`${base}/manage/startup`, { method: 'PATCH', body: { variables: changed } });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['remote-startup', base] });
      setChanged({});
      void qc.invalidateQueries({ queryKey: ['host-servers'] });
    },
  });
  const number = (key: keyof typeof limits, label: string, min: number) => (
    <Field label={label}>
      <Input type="number" min={min} value={limits[key]} placeholder={t('manage.unchanged')} onChange={(e) => setLimits({ ...limits, [key]: e.target.value })} aria-label={label} />
    </Field>
  );

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('hostServers.name')}>
          <Input value={newName} maxLength={64} onChange={(e) => setNewName(e.target.value)} aria-label={t('hostServers.name')} />
        </Field>
        <Field label={t('manage.autoRestart')}>
          <Select value={autoRestart} onChange={(e) => setAutoRestart(e.target.value)} aria-label={t('manage.autoRestart')}>
            <option value="">{t('manage.unchanged')}</option>
            <option value="on">{t('manage.on')}</option>
            <option value="off">{t('manage.off')}</option>
          </Select>
        </Field>
        <Field label={t('settings.autoStart')}>
          <Select value={autoStart} onChange={(e) => setAutoStart(e.target.value)} aria-label={t('settings.autoStart')}>
            <option value="">{t('manage.unchanged')}</option>
            <option value="on">{t('manage.on')}</option>
            <option value="off">{t('manage.off')}</option>
          </Select>
        </Field>
        <Field label={t('router.label')} hint={t('router.remoteHint')}>
          <Select value={router} onChange={(e) => setRouter(e.target.value)} aria-label={t('router.label')}>
            <option value="">{t('manage.unchanged')}</option>
            <option value="on">{t('manage.on')}</option>
            <option value="off">{t('manage.off')}</option>
          </Select>
        </Field>
        {number('ramMb', t('hostServers.ram'), 128)}
        {number('cpuPercent', t('hostServers.cpu'), 10)}
        {number('diskGb', t('cluster.maxDisk'), 1)}
      </div>
      {startup.isLoading && <Spinner />}
      {startup.error && <ErrorBox>{errorText(startup.error)}</ErrorBox>}
      {startup.data && startup.data.variables.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {startup.data.variables.map((v) => {
            const value = changed[v.env] ?? (v.secret ? '' : v.value);
            const set = (next: string) => setChanged({ ...changed, [v.env]: next });
            return (
              <Field key={v.env} label={v.label} hint={v.description}>
                {v.options ? (
                  <Select value={value} onChange={(e) => set(e.target.value)} aria-label={v.label}>
                    {v.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </Select>
                ) : (
                  <Input type={v.secret ? 'password' : 'text'} autoComplete="off" value={value} placeholder={v.secret && v.isSet ? t('manage.unchanged') : ''} onChange={(e) => set(e.target.value)} aria-label={v.label} />
                )}
              </Field>
            );
          })}
        </div>
      )}
      <p className="text-xs text-dim">{t('manage.stoppedHint')}</p>
      {save.error && <ErrorBox>{errorText(save.error)}</ErrorBox>}
      {save.isSuccess && <p className="text-sm text-dim">{t('manage.saved')}</p>}
      <Button type="submit" variant="primary" busy={save.isPending}>{t('manage.save')}</Button>
    </form>
  );
}
