import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Cloud, Database, HardDrive, Plug, Plus, Server, Trash2, Unplug, X, CheckCircle2, XCircle } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { Button, ErrorBox, Field, Input, Select, Spinner } from '../components/ui';

export type TargetKind = 'sftp' | 'ftp' | 'smb' | 's3' | 'local_path';

export interface StorageTarget {
  id: string;
  server_id: string | null;
  name: string;
  kind: TargetKind;
  config: Record<string, unknown>;
  secrets: string[];
  is_default: boolean;
}

export const KIND_LABEL: Record<TargetKind, string> = {
  sftp: 'SFTP (SSH)',
  ftp: 'FTP / FTPS',
  smb: 'SMB (Windows-Freigabe)',
  s3: 'S3 (AWS, Backblaze, MinIO …)',
  local_path: 'Lokaler Pfad / eingehängtes NAS',
};

const KIND_ICON: Record<TargetKind, typeof Cloud> = { sftp: Server, ftp: Server, smb: HardDrive, s3: Cloud, local_path: Database };

/** Kurzbeschreibung eines Ziels ohne Geheimnisse (so zeigt es die Liste). */
export function describeTarget(t: StorageTarget): string {
  const c = t.config;
  switch (t.kind) {
    case 'sftp':
    case 'ftp':
      return `${String(c.username ?? '')}@${String(c.host ?? '')}${c.port ? `:${String(c.port)}` : ''}${c.path ? ` · ${String(c.path)}` : ''}`;
    case 'smb':
      return `\\\\${String(c.host ?? '')}\\${String(c.share ?? '')}${c.path ? `\\${String(c.path)}` : ''}`;
    case 's3':
      return `${c.endpoint ? String(c.endpoint) : 'AWS S3'} · Bucket ${String(c.bucket ?? '')}${c.prefix ? ` · ${String(c.prefix)}` : ''}`;
    case 'local_path':
      return String(c.path ?? '');
  }
}

interface FormState { [k: string]: string | boolean }

const FIELDS: Record<TargetKind, Array<{ key: string; label: string; secret?: boolean; textarea?: boolean; optional?: boolean; number?: boolean; placeholder?: string; hint?: string }>> = {
  sftp: [
    { key: 'host', label: 'Adresse', placeholder: 'nas.example.org oder 192.168.1.10' },
    { key: 'port', label: 'Port', number: true, optional: true, placeholder: '22' },
    { key: 'username', label: 'Benutzer' },
    { key: 'password', label: 'Passwort', secret: true, optional: true, hint: 'Passwort oder privater Schlüssel' },
    { key: 'privateKey', label: 'Privater Schlüssel (PEM)', secret: true, textarea: true, optional: true },
    { key: 'passphrase', label: 'Passphrase des Schlüssels', secret: true, optional: true },
    { key: 'path', label: 'Ordner auf dem Ziel', optional: true, placeholder: '/backups', hint: 'Wird angelegt, falls er fehlt' },
  ],
  ftp: [
    { key: 'host', label: 'Adresse' },
    { key: 'port', label: 'Port', number: true, optional: true, placeholder: '21' },
    { key: 'username', label: 'Benutzer' },
    { key: 'password', label: 'Passwort', secret: true },
    { key: 'path', label: 'Ordner auf dem Ziel', optional: true, placeholder: '/backups' },
  ],
  smb: [
    { key: 'host', label: 'Adresse' },
    { key: 'share', label: 'Freigabe', placeholder: 'backups' },
    { key: 'domain', label: 'Domäne / Arbeitsgruppe', optional: true },
    { key: 'username', label: 'Benutzer' },
    { key: 'password', label: 'Passwort', secret: true },
    { key: 'port', label: 'Port', number: true, optional: true, placeholder: '445' },
    { key: 'path', label: 'Unterordner in der Freigabe', optional: true },
  ],
  s3: [
    { key: 'endpoint', label: 'Endpunkt (leer = AWS)', optional: true, placeholder: 'https://s3.eu-central-003.backblazeb2.com', hint: 'Nur https. Für AWS leer lassen.' },
    { key: 'region', label: 'Region', optional: true, placeholder: 'eu-central-1' },
    { key: 'bucket', label: 'Bucket' },
    { key: 'accessKeyId', label: 'Zugangsschlüssel-ID' },
    { key: 'secretAccessKey', label: 'Geheimer Schlüssel', secret: true },
    { key: 'prefix', label: 'Ordner im Bucket', optional: true, placeholder: 'nexuscore' },
  ],
  local_path: [{ key: 'path', label: 'Vollständiger Pfad', placeholder: '/mnt/nas/backups oder D:\\Backups', hint: 'Ein eingehängtes NAS (SMB/NFS) oder ein Laufwerk' }],
};

function buildConfig(kind: TargetKind, form: FormState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of FIELDS[kind]) {
    const v = form[f.key];
    if (typeof v !== 'string' || v.trim() === '') continue;
    out[f.key] = f.number ? Number(v) : f.textarea ? v : v.trim();
  }
  if (kind === 'ftp') out.secure = (form.secure as string) || 'explicit';
  if (kind === 'ftp' && form.allowSelfSigned === true) out.allowSelfSigned = true;
  return out;
}

export function AdminStorage() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['adminStorageTargets'], queryFn: () => api<{ targets: StorageTarget[] }>('/admin/storage-targets') });
  const [adding, setAdding] = useState(false);
  const [results, setResults] = useState<Record<string, { ok: boolean; message: string } | 'busy'>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ target: StorageTarget; warning?: string } | null>(null);

  const test = async (t: StorageTarget) => {
    setResults((r) => ({ ...r, [t.id]: 'busy' }));
    try {
      const res = await api<{ ok: boolean; message: string }>(`/admin/storage-targets/${t.id}/test`, { method: 'POST', body: {} });
      setResults((r) => ({ ...r, [t.id]: res }));
    } catch (err) {
      setResults((r) => ({ ...r, [t.id]: { ok: false, message: (err as Error).message } }));
    }
  };

  const remove = useMutation({
    mutationFn: ({ id, force }: { id: string; force: boolean }) => api(`/admin/storage-targets/${id}${force ? '?force=true' : ''}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDelete(null);
      void qc.invalidateQueries({ queryKey: ['adminStorageTargets'] });
    },
    onError: (err, vars) => {
      const target = list.data?.targets.find((x) => x.id === vars.id);
      if (err instanceof ApiError && err.code === 'in_use' && target) setConfirmDelete({ target, warning: err.message });
      else setError((err as Error).message);
    },
  });

  const targets = list.data?.targets ?? [];

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5">
      <Link to="/admin" className="inline-flex items-center gap-1.5 text-xs font-medium text-dim hover:text-amber transition-colors">
        <ChevronLeft className="size-4" />
        Zurück zum Admin-Hub
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2"><Cloud className="size-6 text-amber" aria-hidden />Externe Speicher</h1>
          <p className="text-dim text-sm mt-1 max-w-3xl">
            Hier verbindest du Speicher für Backups: ein NAS per SFTP oder SMB, einen FTP-Server, S3 (AWS, Backblaze, MinIO …) oder einen eingehängten Pfad.
            Die Zugangsdaten liegen verschlüsselt in der Datenbank dieses Cores, nicht im Programm. Bei jedem Server wählst du dann, wohin seine Backups gehen.
          </p>
        </div>
        <Button variant="primary" onClick={() => setAdding(true)}><Plus className="size-4" />Speicher hinzufügen</Button>
      </div>

      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox>{(list.error as Error).message}</ErrorBox>}
      {error && <ErrorBox>{error}</ErrorBox>}

      {list.data && targets.length === 0 && (
        <div className="rounded-lg border border-dashed border-seam p-8 text-center text-dim text-sm">
          Noch kein externer Speicher verbunden. Mit „Speicher hinzufügen“ kannst du ein NAS oder einen Cloud-Speicher eintragen.
        </div>
      )}

      <div className="grid gap-3">
        {targets.map((t) => {
          const Icon = KIND_ICON[t.kind];
          const res = results[t.id];
          return (
            <div key={t.id} className="rounded-lg border border-seam bg-rack-1 p-4 flex flex-wrap items-center gap-3">
              <Icon className="size-5 text-amber shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="font-medium flex flex-wrap items-center gap-2">
                  {t.name}
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rack-2 border border-seam text-dim">{KIND_LABEL[t.kind]}</span>
                </div>
                <div className="text-xs text-dim font-mono break-all mt-0.5">{describeTarget(t)}</div>
                {res && res !== 'busy' && (
                  <div className={`text-xs mt-1.5 flex items-start gap-1.5 ${res.ok ? 'text-emerald-400' : 'text-led-crash'}`}>
                    {res.ok ? <CheckCircle2 className="size-3.5 mt-0.5 shrink-0" /> : <XCircle className="size-3.5 mt-0.5 shrink-0" />}
                    <span>{res.message}</span>
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <Button onClick={() => void test(t)} busy={res === 'busy'}><Plug className="size-4" />Verbindung testen</Button>
                <Button variant="danger" onClick={() => remove.mutate({ id: t.id, force: false })} busy={remove.isPending && remove.variables?.id === t.id} title="Verbindung trennen und entfernen">
                  <Unplug className="size-4" />Trennen
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-dim max-w-3xl">
        „Trennen“ vergisst nur die Verbindung. Die Backup-Dateien, die schon auf dem Speicher liegen, bleiben dort unangetastet.
      </p>

      {adding && <AddTargetModal onClose={() => setAdding(false)} onDone={() => { setAdding(false); void qc.invalidateQueries({ queryKey: ['adminStorageTargets'] }); }} />}

      {confirmDelete && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-rack-1 border border-seam rounded-lg p-5 max-w-md w-full shadow-xl space-y-4">
            <h2 className="font-semibold flex items-center gap-2"><Trash2 className="size-4 text-led-crash" />„{confirmDelete.target.name}“ trennen?</h2>
            <p className="text-sm text-dim">{confirmDelete.warning}</p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setConfirmDelete(null)}>Abbrechen</Button>
              <Button variant="danger" onClick={() => remove.mutate({ id: confirmDelete.target.id, force: true })} busy={remove.isPending}>Trotzdem trennen</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AddTargetModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<TargetKind>('sftp');
  const [name, setName] = useState('');
  const [form, setForm] = useState<FormState>({});
  const [error, setError] = useState<string | null>(null);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; message: string } | null>(null);

  const set = (key: string, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));

  const create = useMutation({
    mutationFn: async (testAfter: boolean) => {
      const res = await api<{ target: StorageTarget }>('/admin/storage-targets', { method: 'POST', body: { name: name.trim(), kind, config: buildConfig(kind, form) } });
      if (testAfter) {
        const r = await api<{ ok: boolean; message: string }>(`/admin/storage-targets/${res.target.id}/test`, { method: 'POST', body: {} });
        return { id: res.target.id, test: r };
      }
      return { id: res.target.id, test: null };
    },
    onSuccess: ({ test }) => {
      if (test && !test.ok) {
        // Angelegt, aber die Verbindung klappt nicht: Meldung zeigen, der Eintrag bleibt (kann in der Liste getestet oder getrennt werden)
        setTestMsg(test);
        return;
      }
      onDone();
    },
    onError: (err) => setError((err as Error).message),
  });

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
      <div className="bg-rack-1 border border-seam rounded-lg p-5 max-w-lg w-full shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-seam pb-3">
          <h2 className="font-semibold flex items-center gap-2"><Plus className="size-4 text-amber" />Speicher hinzufügen</h2>
          <button onClick={onClose} className="text-dim hover:text-ink" aria-label="Schließen"><X className="size-4" /></button>
        </div>

        <Field label="Art">
          <Select value={kind} onChange={(e) => { setKind(e.target.value as TargetKind); setForm({}); setError(null); setTestMsg(null); }}>
            {(Object.keys(KIND_LABEL) as TargetKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </Select>
        </Field>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. NAS zu Hause" maxLength={100} /></Field>

        {FIELDS[kind].map((f) => (
          <Field key={f.key} label={`${f.label}${f.optional ? ' (optional)' : ''}`} hint={f.hint}>
            {f.textarea ? (
              <textarea
                value={String(form[f.key] ?? '')}
                onChange={(e) => set(f.key, e.target.value)}
                rows={4}
                spellCheck={false}
                autoComplete="off"
                className="w-full rounded-md bg-rack-2 border border-seam px-3 py-2 text-ink font-mono text-xs focus:border-amber focus:outline-none"
              />
            ) : (
              <Input
                type={f.secret ? 'password' : f.number ? 'number' : 'text'}
                value={String(form[f.key] ?? '')}
                onChange={(e) => set(f.key, e.target.value)}
                placeholder={f.placeholder}
                autoComplete={f.secret ? 'new-password' : 'off'}
              />
            )}
          </Field>
        ))}

        {kind === 'ftp' && (
          <>
            <Field label="Verschlüsselung">
              <Select value={String(form.secure ?? 'explicit')} onChange={(e) => set('secure', e.target.value)}>
                <option value="explicit">FTPS (STARTTLS, Port 21) – empfohlen</option>
                <option value="implicit">FTPS (implizit, Port 990)</option>
                <option value="none">Unverschlüsselt (Passwort geht offen übers Netz)</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 text-sm text-dim">
              <input type="checkbox" checked={form.allowSelfSigned === true} onChange={(e) => set('allowSelfSigned', e.target.checked)} />
              Selbst signiertes Zertifikat zulassen (typisch beim NAS)
            </label>
          </>
        )}

        {kind === 'smb' && (
          <p className="text-xs text-dim">
            Direkt per SMB 2. Lehnt dein NAS das ab (Signierung oder Verschlüsselung erzwungen), hänge die Freigabe im Betriebssystem ein und nimm „Lokaler Pfad“.
          </p>
        )}

        {error && <ErrorBox>{error}</ErrorBox>}
        {testMsg && !testMsg.ok && <ErrorBox>Gespeichert, aber die Verbindung klappt nicht: {testMsg.message}</ErrorBox>}

        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={testMsg ? onDone : onClose}>{testMsg ? 'Trotzdem behalten' : 'Abbrechen'}</Button>
          {!testMsg && (
            <Button variant="primary" onClick={() => create.mutate(true)} busy={create.isPending} disabled={!name.trim()}>
              Speichern &amp; testen
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
