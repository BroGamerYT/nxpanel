import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Trash2, Upload, PackageOpen } from 'lucide-react';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { Button, ErrorBox, Field, Input, Spinner } from '../components/ui';

interface Site {
  id: string;
  name: string;
  domains: string[];
  enabled: boolean;
}
interface SitesServer {
  port: number;
  public: boolean;
  listening: boolean;
  wanted: boolean;
  error: string | null;
}

/** Stueckgroesse beim Hochladen: unter der Grenze gaengiger Proxys (Cloudflare kostenlos: 100 MB je Anfrage). */
const CHUNK = 32 * 1024 * 1024;

const split = (text: string): string[] => text.split(/[\s,;]+/).filter(Boolean);
const size = (bytes: number): string => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);
const uploadId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

export function AdminSites() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['sites'], queryFn: () => api<{ sites: Site[]; server: SitesServer }>('/admin/sites') });
  const reload = () => void qc.invalidateQueries({ queryKey: ['sites'] });
  const [name, setName] = useState('');
  const [domains, setDomains] = useState('');
  const create = useMutation({
    mutationFn: () => api('/admin/sites', { method: 'POST', body: { name: name.trim(), domains: split(domains) } }),
    onSuccess: () => {
      setName('');
      setDomains('');
      reload();
    },
  });

  return (
    <div className="w-full max-w-7xl mx-auto space-y-8">
      <Link to="/admin" className="inline-flex items-center gap-1.5 text-xs font-medium text-dim hover:text-amber transition-colors">
        <ChevronLeft className="size-4" />
        {t('sites.back')}
      </Link>
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t('sites.title')}</h1>
        <p className="text-dim text-sm mt-1">{t('sites.intro')}</p>
      </header>
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox>{(list.error as Error).message}</ErrorBox>}
      {list.data && <ServerCard server={list.data.server} onSaved={reload} />}
      {list.data?.sites.map((s) => <SiteCard key={s.id} site={s} onChange={reload} />)}

      <form
        className="space-y-3 rounded-lg border border-seam bg-rack p-5"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <h2 className="font-medium">{t('sites.new')}</h2>
        <Field label={t('sites.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={64} required />
        </Field>
        <Field label={t('sites.domains')} hint={t('sites.domainsHint')}>
          <Input value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="demo.example.org" />
        </Field>
        {create.error && <ErrorBox>{(create.error as Error).message}</ErrorBox>}
        <Button type="submit" variant="primary" busy={create.isPending} disabled={!name.trim()}>{t('sites.create')}</Button>
      </form>
    </div>
  );
}

function ServerCard({ server, onSaved }: { server: SitesServer; onSaved: () => void }) {
  const [port, setPort] = useState(server.port);
  const [open, setOpen] = useState(server.public);
  const save = useMutation({ mutationFn: () => api('/admin/sites/server', { method: 'PUT', body: { port, public: open } }), onSuccess: onSaved });

  return (
    <section className="space-y-3 rounded-lg border border-seam bg-rack p-5">
      <h2 className="font-medium">{t('sites.server')}</h2>
      <p className={`text-sm ${server.error ? 'text-led-crash' : 'text-dim'}`}>
        {server.error ?? (server.listening ? t('sites.listening', { port: server.port }) : t('sites.idle'))}
      </p>
      <Field label={t('sites.port')} hint={t('sites.portHint')}>
        <Input type="number" min={1} max={65535} value={port} onChange={(e) => setPort(Number(e.target.value))} />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={open} onChange={(e) => setOpen(e.target.checked)} />
        <span>{t('sites.public')}</span>
      </label>
      {save.error && <ErrorBox>{(save.error as Error).message}</ErrorBox>}
      <Button variant="quiet" busy={save.isPending} onClick={() => save.mutate()}>{t('sites.save')}</Button>
    </section>
  );
}

function SiteCard({ site, onChange }: { site: Site; onChange: () => void }) {
  const qc = useQueryClient();
  const [domains, setDomains] = useState(site.domains.join(', '));
  const [progress, setProgress] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const files = useQuery({ queryKey: ['site-files', site.id], queryFn: () => api<{ files: Array<{ path: string; bytes: number }> }>(`/admin/sites/${site.id}/files`) });
  const reloadFiles = () => void qc.invalidateQueries({ queryKey: ['site-files', site.id] });

  const patch = useMutation({ mutationFn: (body: Partial<Site>) => api(`/admin/sites/${site.id}`, { method: 'PATCH', body }), onSuccess: onChange });
  const remove = useMutation({ mutationFn: () => api(`/admin/sites/${site.id}`, { method: 'DELETE' }), onSuccess: onChange });
  const removeFile = useMutation({ mutationFn: (path: string) => api(`/admin/sites/${site.id}/files`, { method: 'DELETE', body: { path } }), onSuccess: reloadFiles });
  const extract = useMutation({ mutationFn: (path: string) => api(`/admin/sites/${site.id}/extract`, { method: 'POST', body: { path } }), onSuccess: reloadFiles });
  const upload = useMutation({
    mutationFn: async (picked: File[]) => {
      for (const file of picked) {
        const id = uploadId();
        let offset = 0;
        do {
          setProgress(`${file.name}: ${file.size ? Math.round((offset / file.size) * 100) : 0} %`);
          const form = new FormData();
          form.append('file', file.slice(offset, offset + CHUNK), file.name);
          const res = await fetch(`/api/v1/admin/sites/${site.id}/upload?uploadId=${id}&offset=${offset}&total=${file.size}`, { method: 'POST', body: form, credentials: 'include' });
          if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? `${res.status}`);
          offset += CHUNK;
        } while (offset < file.size);
      }
    },
    onSettled: () => {
      setProgress(null);
      reloadFiles();
    },
  });
  const error = patch.error ?? remove.error ?? removeFile.error ?? extract.error ?? upload.error ?? files.error;

  return (
    <section className="space-y-4 rounded-lg border border-seam bg-rack p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`size-2.5 rounded-full ${site.enabled ? 'bg-led-run' : 'bg-led-stop'}`} aria-hidden />
        <h2 className="font-medium flex-1">{site.name}</h2>
        <Button variant="quiet" busy={patch.isPending} onClick={() => patch.mutate({ enabled: !site.enabled })}>{site.enabled ? t('sites.disable') : t('sites.enable')}</Button>
        <Button
          variant="quiet"
          busy={remove.isPending}
          onClick={() => {
            if (window.confirm(t('sites.removeConfirm', { name: site.name }))) remove.mutate();
          }}
        >
          <Trash2 className="size-3.5" /> {t('sites.remove')}
        </Button>
      </div>
      <div className="flex gap-2 items-end">
        <div className="flex-1">
          <Field label={t('sites.domains')} hint={t('sites.domainsHint')}>
            <Input value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="demo.example.org" />
          </Field>
        </div>
        <Button variant="quiet" onClick={() => patch.mutate({ domains: split(domains) })}>{t('sites.save')}</Button>
      </div>
      <ul className="rounded-lg border border-seam divide-y divide-seam text-sm">
        {files.data?.files.map((f) => (
          <li key={f.path} className="px-4 py-2 flex items-center gap-3">
            <span className="flex-1 break-all">{f.path}</span>
            <span className="text-dim text-xs">{size(f.bytes)}</span>
            {/\.zip$/i.test(f.path) && (
              <Button variant="quiet" busy={extract.isPending} title={t('sites.extract')} onClick={() => extract.mutate(f.path)}>
                <PackageOpen className="size-3.5" />
              </Button>
            )}
            <Button
              variant="quiet"
              title={t('sites.removeFile')}
              onClick={() => {
                if (window.confirm(t('sites.removeFileConfirm', { name: f.path }))) removeFile.mutate(f.path);
              }}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </li>
        ))}
        {files.data && files.data.files.length === 0 && <li className="px-4 py-2 text-dim">{t('sites.noFiles')}</li>}
      </ul>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) upload.mutate([...e.target.files]);
          e.target.value = '';
        }}
      />
      <div className="flex items-center gap-3">
        <Button variant="primary" busy={upload.isPending} onClick={() => picker.current?.click()}>
          <Upload className="size-3.5" /> {t('sites.upload')}
        </Button>
        {progress && <span className="text-xs text-dim">{progress}</span>}
      </div>
      <p className="text-xs text-dim">{t('sites.noBackup')}</p>
      {error && <ErrorBox>{(error as Error).message}</ErrorBox>}
    </section>
  );
}
