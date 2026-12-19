import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Cloud, CloudOff, Settings2, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { BackupItem } from '../lib/types';
import { describeTarget, KIND_LABEL, type StorageTarget } from '../pages/AdminStorage';
import { Button, ErrorBox } from './ui';

/** Wo ein Backup ausser auf der lokalen Platte noch liegt (ein Abzeichen je Ziel). */
export function CopyBadges({ b }: { b: BackupItem }) {
  const copies = b.copies ?? [];
  if (copies.length === 0) return null;
  return (
    <>
      {b.local === false && (
        <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-rack-2 text-dim border border-seam" title="Die Datei liegt nur auf dem externen Speicher. Beim Wiederherstellen wird sie zurückgeholt.">
          nur extern
        </span>
      )}
      {copies.map((c) => {
        const look =
          c.status === 'stored'
            ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
            : c.status === 'uploading'
              ? 'bg-blue-500/15 text-blue-400 border-blue-500/30 animate-pulse'
              : 'bg-led-crash/10 text-led-crash border-led-crash/30';
        const title =
          c.status === 'stored' ? `Gesichert auf „${c.target_name ?? 'unbekanntes Ziel'}“` : c.status === 'uploading' ? `Wird auf „${c.target_name ?? '?'}“ hochgeladen …` : `Kopie auf „${c.target_name ?? '?'}“ fehlgeschlagen: ${c.error ?? ''}`;
        return (
          <span key={c.target_id} className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded border ${look}`} title={title}>
            {c.status === 'failed' ? <CloudOff className="size-2.5" /> : <Cloud className="size-2.5" />}
            <span>{c.target_name ?? '?'}{c.status === 'uploading' ? ' …' : ''}</span>
          </span>
        );
      })}
    </>
  );
}

function useTargets(serverId: string) {
  return useQuery({ queryKey: ['storage-targets', serverId], queryFn: () => api<{ targets: StorageTarget[] }>(`/servers/${serverId}/storage-targets`) });
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-rack-1 border border-seam rounded-lg p-5 max-w-lg w-full shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-seam pb-3">
          <h2 className="font-semibold flex items-center gap-2"><Cloud className="size-4 text-amber" />{title}</h2>
          <button onClick={onClose} className="text-dim hover:text-ink" aria-label="Schließen"><X className="size-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Ein vorhandenes Backup nachträglich auf ein Ziel kopieren (oder die Kopie dort löschen). */
export function CopyModal({ serverId, backup, canDelete, onClose, onChanged }: { serverId: string; backup: BackupItem; canDelete: boolean; onClose: () => void; onChanged: () => void }) {
  const targets = useTargets(serverId);
  const [error, setError] = useState<string | null>(null);
  const copies = backup.copies ?? [];
  const copy = useMutation({
    mutationFn: (targetId: string) => api(`/servers/${serverId}/backups/${backup.id}/copy`, { method: 'POST', body: { targetId } }),
    onSuccess: () => { onChanged(); onClose(); },
    onError: (err) => setError((err as Error).message),
  });
  const drop = useMutation({
    mutationFn: (targetId: string) => api(`/servers/${serverId}/backups/${backup.id}/copies/${targetId}`, { method: 'DELETE' }),
    onSuccess: () => onChanged(),
    onError: (err) => setError((err as Error).message),
  });
  const list = targets.data?.targets ?? [];
  return (
    <Modal title="Auf externen Speicher kopieren" onClose={onClose}>
      <p className="text-sm text-dim break-all">Backup <span className="font-mono text-ink">{backup.name}</span></p>
      {targets.isLoading && <p className="text-sm text-dim">Lade Speicherziele …</p>}
      {targets.data && list.length === 0 && <NoTargets />}
      <div className="space-y-2">
        {list.map((t) => {
          const have = copies.find((c) => c.target_id === t.id);
          return (
            <div key={t.id} className="rounded-md border border-seam bg-rack-2/40 p-3 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{t.name} <span className="text-[10px] text-dim font-mono">{KIND_LABEL[t.kind]}</span></div>
                <div className="text-xs text-dim font-mono break-all">{describeTarget(t)}</div>
                {have && <div className="text-xs mt-1 text-dim">{have.status === 'stored' ? 'Schon dort gesichert' : have.status === 'uploading' ? 'Wird gerade hochgeladen …' : `Letzter Versuch fehlgeschlagen: ${have.error ?? ''}`}</div>}
              </div>
              {(!have || have.status === 'failed') && backup.local !== false && (
                <Button variant="primary" onClick={() => copy.mutate(t.id)} busy={copy.isPending && copy.variables === t.id}>{have ? 'Erneut' : 'Kopieren'}</Button>
              )}
              {have && have.status === 'stored' && canDelete && (
                <Button variant="danger" onClick={() => drop.mutate(t.id)} busy={drop.isPending && drop.variables === t.id}>Dort löschen</Button>
              )}
            </div>
          );
        })}
      </div>
      {backup.local === false && <p className="text-xs text-dim">Die Datei liegt nicht mehr lokal – neue Kopien lassen sich erst nach einer Wiederherstellung anlegen.</p>}
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex justify-end"><Button onClick={onClose}>Schließen</Button></div>
    </Modal>
  );
}

function NoTargets() {
  const { me } = useAuth();
  return (
    <p className="text-sm text-dim">
      Es ist noch kein externer Speicher eingerichtet.{' '}
      {me?.user.role === 'admin' ? <Link to="/admin/speicher" className="text-amber hover:underline">Speicher hinzufügen</Link> : 'Ein Administrator kann ihn unter Admin → Externe Speicher anlegen.'}
    </p>
  );
}

interface Destination { targetIds: string[]; keepLocal: boolean }

/** Wohin die Backups dieses Servers (auch die automatischen) zusätzlich gehen. */
export function DestinationModal({ serverId, onClose }: { serverId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const targets = useTargets(serverId);
  const current = useQuery({ queryKey: ['backup-destination', serverId], queryFn: () => api<{ destination: Destination }>(`/servers/${serverId}/backup-destination`) });
  const [ids, setIds] = useState<string[]>([]);
  const [keepLocal, setKeepLocal] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (current.data) { setIds(current.data.destination.targetIds); setKeepLocal(current.data.destination.keepLocal); }
  }, [current.data]);
  const save = useMutation({
    mutationFn: () => api(`/servers/${serverId}/backup-destination`, { method: 'PUT', body: { targetIds: ids, keepLocal } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['backup-destination', serverId] }); onClose(); },
    onError: (err) => setError((err as Error).message),
  });
  const list = targets.data?.targets ?? [];
  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  return (
    <Modal title="Wohin sollen die Backups?" onClose={onClose}>
      <p className="text-sm text-dim">Jedes neue Backup dieses Servers – auch die automatischen – wird zusätzlich auf die gewählten Speicher kopiert und dort auf die richtige Größe geprüft.</p>
      {targets.data && list.length === 0 && <NoTargets />}
      <div className="space-y-2">
        {list.map((t) => (
          <label key={t.id} className="rounded-md border border-seam bg-rack-2/40 p-3 flex items-start gap-3 cursor-pointer">
            <input type="checkbox" className="mt-1" checked={ids.includes(t.id)} onChange={() => toggle(t.id)} />
            <span className="min-w-0">
              <span className="text-sm font-medium">{t.name} <span className="text-[10px] text-dim font-mono">{KIND_LABEL[t.kind]}</span></span>
              <span className="block text-xs text-dim font-mono break-all">{describeTarget(t)}</span>
            </span>
          </label>
        ))}
      </div>
      <label className="flex items-start gap-3 text-sm cursor-pointer">
        <input type="checkbox" className="mt-1" checked={keepLocal} onChange={(e) => setKeepLocal(e.target.checked)} />
        <span>
          Lokale Kopie behalten
          <span className="block text-xs text-dim">Aus: Das Backup liegt nur extern. Die lokale Datei wird erst gelöscht, wenn jeder gewählte Speicher sie sicher hat. Beim Wiederherstellen wird sie zurückgeholt.</span>
        </span>
      </label>
      {!keepLocal && ids.length === 0 && <p className="text-xs text-led-crash">Ohne lokale Kopie braucht es mindestens einen externen Speicher.</p>}
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Abbrechen</Button>
        <Button variant="primary" onClick={() => save.mutate()} busy={save.isPending} disabled={!keepLocal && ids.length === 0}>Speichern</Button>
      </div>
    </Modal>
  );
}

export function DestinationButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="quiet" className="min-h-8 py-1.5 text-xs px-3 border border-seam bg-rack-2/40 hover:bg-rack-2/80 text-ink" onClick={onClick}>
      <Settings2 className="size-3.5 mr-1.5 text-dim shrink-0" />
      Speicherziele
    </Button>
  );
}
