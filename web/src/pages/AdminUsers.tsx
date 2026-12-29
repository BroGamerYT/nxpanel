import { useState } from 'react';
import { useNavigate, Link } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { Button, Input, Select, ErrorBox, Spinner } from '../components/ui';
import type { AdminUserItem, EggSummary } from '../lib/types';
import {
  Users, UserPlus, Shield, Key, Lock, Unlock, Edit2, Check,
  X, AlertTriangle, Search, Server, Cpu, HardDrive, Gamepad2, Eye, Copy, ChevronLeft,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { UserServerAssignModal } from '../components/UserServerAssignModal';
import { useFeatures } from '../lib/features';

const PANEL_MODULES = [
  { id: 'server.create', label: 'Server erstellen', desc: 'Darf neue Spielserver über das Panel anlegen' },
  { id: 'admin.test_report', label: 'Spiele-Testbericht', desc: 'Darf automatische Installationstests & Testberichte einsehen' },
  { id: 'admin.files', label: 'Dateimanager (VM)', desc: 'Darf Panel- und VM-Dateien verwalten' },
  { id: 'admin.audit', label: 'Audit-Log', desc: 'Darf das Audit- und Sicherheitsprotokoll einsehen' },
  { id: 'admin.nodes', label: 'Netzwerk & Nodes', desc: 'Darf Nodes, Port-Zuweisungen und Netzwerkkonfiguration sehen' },
  { id: 'admin.integrations', label: 'Integrationen', desc: 'Darf Discord-Webhooks, Playit.gg etc. konfigurieren' },
  { id: 'admin.users', label: 'Benutzerverwaltung', desc: 'Darf Benutzerkonten anlegen und verwalten' },
  { id: 'admin.eggs', label: 'Egg-Vorlagen verwalten', desc: 'Darf Spiele-Vorlagen importieren und anpassen' },
] as const;

export function AdminUsers() {
  const nav = useNavigate();
  const { me, impersonateUser } = useAuth();
  // Der Core hat keine Steam-Anmeldung, keine Sichtprüfung als anderer Benutzer und misst keinen Plattenplatz je Benutzer
  const { has } = useFeatures();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editUser, setEditUser] = useState<AdminUserItem | null>(null);
  const [assignUser, setAssignUser] = useState<AdminUserItem | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [generatedPw, setGeneratedPw] = useState<{ user: string; userId: string; pw: string } | null>(null);
  const [resetPwUser, setResetPwUser] = useState<AdminUserItem | null>(null);
  const [resetPwCustom, setResetPwCustom] = useState('');
  const [resetPwResult, setResetPwResult] = useState<{ user: string; pw: string } | null>(null);
  const [resetPwError, setResetPwError] = useState<string | null>(null);
  const [resetPwCopied, setResetPwCopied] = useState(false);

  // Formular-Zustände für Neuanlage
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newSteamId, setNewSteamId] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'moderator' | 'user'>('user');
  const [newCanCreate, setNewCanCreate] = useState(false);
  const [newGlobalPerms, setNewGlobalPerms] = useState<string[]>([]);
  const [newAllowedEggs, setNewAllowedEggs] = useState<string[] | null>(null);
  const [newEggSearch, setNewEggSearch] = useState('');

  // Formular-Zustände für Bearbeitung
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<'admin' | 'moderator' | 'user'>('user');
  const [editSteamId, setEditSteamId] = useState('');
  const [editCanCreate, setEditCanCreate] = useState(false);
  const [editGlobalPerms, setEditGlobalPerms] = useState<string[]>([]);
  const [editSuspended, setEditSuspended] = useState(false);
  const [editServerLimit, setEditServerLimit] = useState(0);
  const [editRamLimitMb, setEditRamLimitMb] = useState(0);
  const [editDiskLimitMb, setEditDiskLimitMb] = useState(0);
  const [editAllowedEggs, setEditAllowedEggs] = useState<string[] | null>(null);
  const [editEggSearch, setEditEggSearch] = useState('');

  const { data: usersData, isLoading } = useQuery<{ users: AdminUserItem[] }>({
    queryKey: ['admin-users'],
    queryFn: () => api('/admin/users'),
    refetchInterval: 10_000,
  });

  const { data: eggsData } = useQuery<{ eggs: EggSummary[] }>({
    queryKey: ['eggs'],
    queryFn: () => api('/eggs'),
  });

  const eggs = eggsData?.eggs ?? [];

  const createMutation = useMutation({
    mutationFn: (body: unknown) =>
      api<{ user: AdminUserItem; password?: string }>('/admin/users', {
        method: 'POST',
        body,
      }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setAddModalOpen(false);
      resetNewForm();
      if (data.password) {
        setGeneratedPw({ user: data.user.username, userId: data.user.id, pw: data.password });
      }
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const patchMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: unknown }) =>
      api(`/admin/users/${id}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setEditUser(null);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const resetTotpMutation = useMutation({
    mutationFn: (id: string) =>
      api(`/admin/users/${id}/reset-2fa`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const resetPwMutation = useMutation({
    mutationFn: async ({ userId, password }: { userId: string; password?: string }) => {
      return api<{ ok: boolean; password: string; generated: boolean; username: string }>(
        `/admin/users/${userId}/reset-password`,
        { method: 'POST', body: { password: password || undefined } }
      );
    },
    onSuccess: (res) => {
      setResetPwResult({ user: res.username, pw: res.password });
      setResetPwUser(null);
      setResetPwCustom('');
      setResetPwError(null);
    },
    onError: (err: any) => {
      setResetPwError(err?.message || 'Fehler beim Zurücksetzen des Passworts');
    },
  });

  function resetNewForm() {
    setNewUsername('');
    setNewEmail('');
    setNewPassword('');
    setNewSteamId('');
    setNewRole('user');
    setNewCanCreate(false);
    setNewGlobalPerms([]);
    setNewAllowedEggs(null);
    setNewEggSearch('');
    setErrorMsg(null);
  }

  function openEdit(u: AdminUserItem) {
    setEditUser(u);
    setEditEmail(u.email ?? '');
    setEditRole(u.role);
    setEditSteamId(u.steamId ?? '');
    setEditCanCreate(u.canCreateServers);
    const initialPerms = Array.isArray(u.globalPermissions)
      ? [...u.globalPermissions]
      : (u.canCreateServers ? ['server.create'] : []);
    setEditGlobalPerms(initialPerms);
    setEditSuspended(u.suspended);
    setEditServerLimit(u.serverLimit);
    setEditRamLimitMb(u.ramLimitMb);
    setEditDiskLimitMb(u.diskLimitMb);
    setEditAllowedEggs(u.allowedEggs === null || u.allowedEggs === undefined ? null : [...u.allowedEggs]);
    setEditEggSearch('');
    setErrorMsg(null);
  }

  function toggleGlobalPerm(permId: string, isNew: boolean) {
    if (isNew) {
      setNewGlobalPerms((prev) =>
        prev.includes(permId) ? prev.filter((p) => p !== permId) : [...prev, permId]
      );
    } else {
      setEditGlobalPerms((prev) =>
        prev.includes(permId) ? prev.filter((p) => p !== permId) : [...prev, permId]
      );
    }
  }

  function handleCreate() {
    if (!newUsername.trim()) {
      setErrorMsg('Bitte Benutzernamen angeben.');
      return;
    }
    const perms = newRole === 'admin' ? PANEL_MODULES.map((m) => m.id) : newGlobalPerms;
    createMutation.mutate({
      username: newUsername.trim(),
      email: newEmail.trim() || undefined,
      password: newPassword ? newPassword : undefined,
      steamId: newSteamId.trim() || undefined,
      role: newRole,
      canCreateServers: perms.includes('server.create'),
      globalPermissions: perms,
      allowedEggs: newAllowedEggs,
    });
  }

  function handleSaveEdit() {
    if (!editUser) return;
    const perms = editRole === 'admin' ? PANEL_MODULES.map((m) => m.id) : editGlobalPerms;
    patchMutation.mutate({
      id: editUser.id,
      body: {
        email: editEmail.trim() || null,
        role: editRole,
        steamId: editSteamId.trim() || null,
        canCreateServers: perms.includes('server.create'),
        globalPermissions: perms,
        suspended: editSuspended,
        serverLimit: Number(editServerLimit),
        ramLimitMb: Number(editRamLimitMb),
        diskLimitMb: Number(editDiskLimitMb),
        allowedEggs: editAllowedEggs,
      },
    });
  }

  function toggleAllowedEgg(eggId: string, isNew: boolean) {
    if (isNew) {
      setNewAllowedEggs((prev) => {
        const list = prev ?? [];
        return list.includes(eggId) ? list.filter((e) => e !== eggId) : [...list, eggId];
      });
    } else {
      setEditAllowedEggs((prev) => {
        const list = prev ?? [];
        return list.includes(eggId) ? list.filter((e) => e !== eggId) : [...list, eggId];
      });
    }
  }

  if (isLoading) return <Spinner />;

  const allUsers = usersData?.users ?? [];
  const filteredUsers = allUsers.filter(
    (u) =>
      u.username.toLowerCase().includes(search.toLowerCase()) ||
      (u.email ?? '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6">
      <Link
        to="/admin"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-dim hover:text-amber transition-colors"
      >
        <ChevronLeft className="size-4" />
        Zurück zum Admin-Hub
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-xl border border-seam bg-rack">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2 text-ink">
            <Users className="size-6 text-amber" />
            Benutzerverwaltung
          </h1>
          <p className="text-sm text-dim mt-1">
            Verwalte globale Accounts, Rollen, Ressourcen-Budgets und freigegebene Spielvorlagen.
          </p>
        </div>
        <Button variant="primary" onClick={() => { resetNewForm(); setAddModalOpen(true); }}>
          <UserPlus className="size-4" />
          Benutzer anlegen
        </Button>
      </div>

      {/* Suchleiste */}
      <div className="relative">
        <Search className="size-4 absolute left-3.5 top-3 text-dim" />
        <Input
          placeholder="Nach Benutzername oder E-Mail suchen..."
          className="pl-10"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Nutzer-Tabelle */}
      <div className="rounded-xl border border-seam bg-rack overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm min-w-[720px]">
            <thead>
              <tr className="border-b border-seam bg-rack-2/40 text-dim text-xs font-medium uppercase tracking-wider">
                <th className="px-5 py-3.5">Benutzer</th>
                <th className="px-5 py-3.5">Rolle / Status</th>
                <th className="px-5 py-3.5">Server / RAM</th>
                <th className="px-5 py-3.5">Erlaubte Spiele</th>
                <th className="px-5 py-3.5 text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-seam">
            {filteredUsers.map((u) => {
              const roleColors = {
                admin: 'bg-red-500/15 text-red-400 border-red-500/30',
                moderator: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
                user: 'bg-rack-2 text-dim border-seam',
              }[u.role];

              const allowedText =
                !u.canCreateServers
                  ? 'Keine Spiele (Server erstellen aus)'
                  : u.allowedEggs === null
                  ? 'Alle Spiele erlaubt'
                  : u.allowedEggs.length === 0
                  ? 'Keine Spiele erlaubt (0)'
                  : `${u.allowedEggs.length} Spiel(e) freigegeben`;

              return (
                <tr key={u.id} className="hover:bg-rack-2/30 transition-colors">
                  <td className="px-5 py-4">
                    <div className="font-medium text-ink flex items-center gap-3">
                      <div className="relative shrink-0">
                        <span className="size-9 rounded-full bg-amber/20 text-amber font-semibold text-xs flex items-center justify-center">
                          {u.username.slice(0, 2).toUpperCase()}
                        </span>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-rack ${
                            u.online ? 'bg-emerald-500' : 'bg-dim/40'
                          }`}
                          title={u.online ? 'Online' : 'Offline'}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate">{u.username}</span>
                          {u.online && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              Online
                            </span>
                          )}
                          {u.steamId && (
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] bg-[#171a21] text-[#66c0f4] border border-[#66c0f4]/30"
                              title={`Steam verknüpft: ${u.steamName ? `${u.steamName} (${u.steamId})` : u.steamId}`}
                            >
                              <span className="font-semibold">Steam:</span> {u.steamName || u.steamId}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-dim truncate">
                          {u.email || <span className="italic text-dim/60">Keine E-Mail</span>}
                        </div>
                        {u.online && u.presence ? (
                          <div className="flex items-center gap-1 mt-1 text-[11px] text-amber">
                            <span className="text-dim">Ort:</span>
                            {u.presence.serverId ? (
                              <button
                                type="button"
                                onClick={() => nav(u.presence!.path)}
                                className="font-medium underline hover:text-white transition-colors"
                                title="Zu dieser Instanz springen"
                              >
                                {u.presence.locationLabel} ↗
                              </button>
                            ) : (
                              <span className="font-medium text-ink">{u.presence.locationLabel}</span>
                            )}
                          </div>
                        ) : (
                          <div className="text-[11px] text-dim/60 mt-0.5">
                            {u.lastSeenAt
                              ? `Zuletzt aktiv: ${new Date(u.lastSeenAt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
                              : u.lastLoginAt
                              ? `Letzter Login: ${new Date(u.lastLoginAt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
                              : 'Noch nie angemeldet'}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-xs border font-medium uppercase tracking-wider ${roleColors}`}>
                        {u.role}
                      </span>
                      {u.suspended && (
                        <span className="px-2 py-0.5 rounded text-xs bg-red-500/20 text-red-400 border border-red-500/40">
                          Gesperrt
                        </span>
                      )}
                      {u.canCreateServers && (
                        <span className="px-2 py-0.5 rounded text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                          Kann erstellen
                        </span>
                      )}
                      {u.totpEnabled && (
                        <span className="px-1.5 py-0.5 rounded text-[11px] bg-rack-2 text-dim border border-seam" title="2FA aktiv">
                          2FA
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-4 text-xs text-dim">
                    <div className="text-ink font-medium">
                      {u.servers} {u.serverLimit > 0 ? `/ ${u.serverLimit}` : ''} Server
                    </div>
                    <div>{u.ramUsedMb} MB {u.ramLimitMb > 0 ? `/ ${u.ramLimitMb} MB` : ''}</div>
                  </td>
                  <td className="px-5 py-4">
                    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs bg-rack-2 border border-seam text-dim">
                      <Gamepad2 className="size-3.5 text-amber" />
                      {allowedText}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {has('impersonate') && me?.user.id !== u.id && !u.suspended && (
                        <Button
                          variant="quiet"
                          onClick={async () => {
                            try {
                              await impersonateUser(u.id);
                              nav('/');
                            } catch (err: any) {
                              setErrorMsg(err?.message || 'Fehler beim Starten der Sichtprüfung');
                            }
                          }}
                          className="text-amber hover:text-black hover:bg-amber transition-colors border-amber/30"
                          title={`Als ${u.username} anmelden (Sichtprüfung / isolierte Instanz)`}
                        >
                          <Eye className="size-3.5" />
                          Als Nutzer ansehen
                        </Button>
                      )}
                      <Button variant="primary" onClick={() => setAssignUser(u)} title="Server zuweisen & Rechte anpassen (AMP-Stil)">
                        <Server className="size-3.5" />
                        Server-Rechte
                      </Button>
                      <Button variant="quiet" onClick={() => openEdit(u)} title="Benutzer bearbeiten">
                        <Edit2 className="size-3.5" />
                        Bearbeiten
                      </Button>
                      <Button
                        variant="quiet"
                        onClick={() => {
                          setResetPwUser(u);
                          setResetPwCustom('');
                          setResetPwError(null);
                        }}
                        title={`Passwort für ${u.username} zurücksetzen oder neu vergeben`}
                      >
                        <Key className="size-3.5 text-amber" />
                        Passwort
                      </Button>
                      {u.totpEnabled && (
                        <Button
                          variant="danger"
                          onClick={() => {
                            if (confirm(`2FA für ${u.username} wirklich zurücksetzen?`)) {
                              resetTotpMutation.mutate(u.id);
                            }
                          }}
                          title="2FA zurücksetzen"
                        >
                          2FA Reset
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>

      {/* Generiertes Passwort Modal */}
      {generatedPw && (
        <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-rack border border-seam rounded-xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-emerald-400 font-semibold">
              <Check className="size-5" />
              Benutzer erfolgreich erstellt!
            </div>
            <p className="text-sm text-dim">
              Folgendes Einmal-Passwort wurde für <strong className="text-ink">{generatedPw.user}</strong> generiert. Bitte notiere es jetzt – es wird danach nicht wieder angezeigt:
            </p>
            <div className="p-3 bg-rack-2 border border-seam rounded-lg font-mono text-sm text-amber select-all">
              {generatedPw.pw}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2">
              {has('impersonate') ? <Button
                variant="quiet"
                className="text-amber hover:text-black hover:bg-amber transition-colors border-amber/30 text-xs"
                onClick={async () => {
                  const targetId = generatedPw.userId || usersData?.users.find((u) => u.username === generatedPw.user)?.id;
                  if (targetId) {
                    setGeneratedPw(null);
                    await impersonateUser(targetId);
                    nav('/');
                  }
                }}
              >
                <Eye className="size-3.5" />
                Direkt als {generatedPw.user} einloggen
              </Button> : <span />}
              <Button variant="primary" onClick={() => setGeneratedPw(null)}>
                Schließen
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Passwort zurücksetzen / neu vergeben */}
      {resetPwUser && (
        <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-rack border border-seam rounded-xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-ink font-semibold">
                <Key className="size-5 text-amber" />
                Passwort für {resetPwUser.username}
              </div>
              <button onClick={() => setResetPwUser(null)} className="text-dim hover:text-ink">
                <X className="size-4" />
              </button>
            </div>

            <p className="text-xs text-dim leading-relaxed">
              Als Administrator kannst du das Passwort dieses Nutzers neu festlegen oder ein sicheres Einmal-Passwort automatisch generieren lassen.
            </p>

            {resetPwError && <ErrorBox>{resetPwError}</ErrorBox>}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-dim mb-1">
                  Neues Passwort (leer lassen zum automatischen Generieren):
                </label>
                <Input
                  type="text"
                  placeholder="Zufallspasswort generieren..."
                  value={resetPwCustom}
                  onChange={(e) => setResetPwCustom(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="p-3 rounded-lg bg-rack-2/60 border border-seam text-xs text-dim space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  <AlertTriangle className="size-3.5 text-amber" />
                  Wichtige Hinweise:
                </div>
                <div>• Alle bisherigen aktiven Sitzungen des Nutzers werden sofort beendet.</div>
                <div>
                  • <strong>E-Mail-Versand:</strong> Da aktuell noch kein externer Mailserver (SMTP) angebunden ist, kopiere das neue Passwort im nächsten Schritt und übermittle es dem Nutzer sicher (z. B. via KeePass, Signal oder Discord).
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="quiet" onClick={() => setResetPwUser(null)}>
                Abbrechen
              </Button>
              <Button
                variant="primary"
                onClick={() => resetPwMutation.mutate({ userId: resetPwUser.id, password: resetPwCustom.trim() || undefined })}
                busy={resetPwMutation.isPending}
              >
                <Key className="size-3.5" />
                {resetPwCustom.trim() ? 'Passwort setzen' : 'Zufallspasswort generieren'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Passwort erfolgreich zurückgesetzt (Ergebnis) */}
      {resetPwResult && (
        <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-rack border border-seam rounded-xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-emerald-400 font-semibold">
              <Check className="size-5" />
              Passwort erfolgreich geändert!
            </div>
            <p className="text-sm text-dim">
              Das neue Passwort für <strong className="text-ink">{resetPwResult.user}</strong> lautet:
            </p>
            <div className="p-3 bg-rack-2 border border-seam rounded-lg font-mono text-sm text-amber select-all flex items-center justify-between gap-2">
              <span className="truncate">{resetPwResult.pw}</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(resetPwResult.pw);
                  setResetPwCopied(true);
                  setTimeout(() => setResetPwCopied(false), 2000);
                }}
                className="px-2 py-1 rounded bg-rack border border-seam text-xs text-dim hover:text-ink flex items-center gap-1 shrink-0"
                title="Passwort kopieren"
              >
                {resetPwCopied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                {resetPwCopied ? 'Kopiert!' : 'Kopieren'}
              </button>
            </div>
            <p className="text-[11px] text-dim">
              Bitte teile dieses Passwort dem Nutzer mit. Alle vorherigen Anmeldungen des Kontos wurden aus Sicherheitsgründen abgemeldet.
            </p>
            <div className="flex justify-end pt-2">
              <Button variant="primary" onClick={() => setResetPwResult(null)}>
                Fertig
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Benutzer anlegen */}
      {addModalOpen && (
        <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-3 sm:p-6 backdrop-blur-md">
          <div className="bg-rack-1 border border-seam rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-seam bg-rack-2/50 shrink-0">
              <h3 className="text-base font-semibold text-ink flex items-center gap-2">
                <UserPlus className="size-5 text-amber" />
                Neuen Benutzer anlegen
              </h3>
              <button onClick={() => setAddModalOpen(false)} className="text-dim hover:text-ink">
                <X className="size-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 flex-1">
              {errorMsg && <ErrorBox>{errorMsg}</ErrorBox>}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-dim mb-1">
                    Benutzername
                  </label>
                  <Input
                    placeholder="z. B. simon"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-dim mb-1">
                    E-Mail-Adresse (optional)
                  </label>
                  <Input
                    type="email"
                    placeholder="simon@example.com (optional)"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-dim mb-1">
                    Passwort (leer = autom. generieren)
                  </label>
                  <Input
                    type="password"
                    placeholder="Optionales Initialpasswort"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                {has('steam') && <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-dim mb-1">
                    Steam-ID64 (optional)
                  </label>
                  <Input
                    placeholder="z. B. 76561198000000000"
                    value={newSteamId}
                    onChange={(e) => setNewSteamId(e.target.value)}
                  />
                </div>}
              </div>
              {has('steam') && <p className="text-[11px] text-dim -mt-2">
                Hinterlege eine Steam-ID64, damit sich der Nutzer sofort ohne Passwort mit dem &quot;Mit Steam anmelden&quot;-Button einloggen kann.
              </p>}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-dim mb-1">
                    Globale Rolle
                  </label>
                  <Select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as 'admin' | 'moderator' | 'user')}
                  >
                    <option value="user">Benutzer (Standard)</option>
                    <option value="moderator">Moderator</option>
                    <option value="admin">Administrator (Vollzugriff)</option>
                  </Select>
                </div>
              </div>

              {/* Modul- & Panel-Berechtigungen */}
              <div className="space-y-2.5 pt-3 border-t border-seam">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-dim">
                      Modul-Berechtigungen (Panel-Funktionen)
                    </label>
                    <p className="text-xs text-dim mt-0.5">
                      Bestimme genau, welche Bereiche des Panels dieser Nutzer sehen und bedienen darf.
                    </p>
                  </div>
                  {newRole === 'admin' ? (
                    <span className="text-xs text-amber font-semibold bg-amber/15 border border-amber/40 px-2 py-0.5 rounded">
                      Administrator (voller Zugriff)
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-dim">
                        {newGlobalPerms.length === 0 ? 'Keine Module aktiv' : `${newGlobalPerms.length} aktiv`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setNewGlobalPerms(newGlobalPerms.length === PANEL_MODULES.length ? [] : PANEL_MODULES.map((m) => m.id))}
                        className="text-xs text-amber hover:underline"
                      >
                        {newGlobalPerms.length === PANEL_MODULES.length ? 'Alle abwählen' : 'Alle aktivieren'}
                      </button>
                    </div>
                  )}
                </div>

                {newRole === 'admin' ? (
                  <div className="p-3 rounded-lg bg-amber/10 border border-amber/30 text-xs text-ink flex items-center gap-2">
                    <Shield className="size-4 text-amber shrink-0" />
                    <span>Als <strong>Administrator</strong> hat der Nutzer automatisch vollen Zugriff auf alle Module und Funktionen.</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                    {PANEL_MODULES.map((mod) => {
                      const checked = newGlobalPerms.includes(mod.id);
                      return (
                        <label
                          key={mod.id}
                          className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-amber/15 border-amber/50 text-ink shadow-sm' : 'bg-rack-2/40 border-seam text-dim hover:text-ink hover:border-seam/80'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleGlobalPerm(mod.id, true)}
                            className="size-4 rounded border-seam accent-amber mt-0.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="font-semibold block truncate">{mod.label}</span>
                            <span className="text-[11px] text-dim line-clamp-2 mt-0.5">{mod.desc}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Erlaubte Spiele (Egg Whitelist) */}
              <div className="space-y-2.5 pt-3 border-t border-seam">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-dim">
                      Erlaubte Spiele / Vorlagen (Whitelisting)
                    </label>
                    <p className="text-xs text-dim mt-0.5">
                      {newAllowedEggs === null
                        ? 'Alle installierten Vorlagen sind für diesen Nutzer freigegeben.'
                        : newAllowedEggs.length === 0
                        ? 'Dieser Nutzer darf keine Spiele-Vorlagen verwenden (0 Vorlagen erlaubt).'
                        : `Nur die ${newAllowedEggs.length} ausgewählten Spiele-Vorlagen sind freigegeben.`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded border ${
                      newAllowedEggs === null
                        ? 'text-amber bg-amber/10 border-amber/30'
                        : newAllowedEggs.length === 0
                        ? 'text-red-400 bg-red-500/10 border-red-500/30'
                        : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
                    }`}>
                      {newAllowedEggs === null
                        ? 'Alle Spiele erlaubt'
                        : newAllowedEggs.length === 0
                        ? 'Keine Spiele erlaubt (0)'
                        : `${newAllowedEggs.length} ausgewählt`}
                    </span>
                    {newAllowedEggs !== null ? (
                      <button
                        type="button"
                        onClick={() => setNewAllowedEggs(null)}
                        className="text-xs text-amber hover:underline font-medium"
                      >
                        Alle erlauben
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setNewAllowedEggs([])}
                        className="text-xs text-red-400 hover:underline font-medium"
                      >
                        Keine erlauben
                      </button>
                    )}
                    {newAllowedEggs !== null && newAllowedEggs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setNewAllowedEggs([])}
                        className="text-xs text-dim hover:text-ink underline"
                      >
                        Auswahl leeren
                      </button>
                    )}
                  </div>
                </div>

                {!newGlobalPerms.includes('server.create') && newRole !== 'admin' && (
                  <div className="p-2.5 rounded-lg bg-rack-2/60 border border-seam text-xs text-dim flex items-center gap-2">
                    <AlertTriangle className="size-4 text-amber shrink-0" />
                    <span>
                      Hinweis: Das Modul <strong>Server erstellen</strong> ist oben deaktiviert. Dieser Nutzer darf generell keine neuen Server anlegen.
                    </span>
                  </div>
                )}

                {/* Suche für Vorlagen */}
                <div className="relative">
                  <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-dim pointer-events-none" />
                  <Input
                    type="text"
                    placeholder="Spiele / Vorlagen filtern..."
                    value={newEggSearch}
                    onChange={(e) => setNewEggSearch(e.target.value)}
                    className="pl-8 text-xs py-1.5 h-8"
                  />
                  {newEggSearch && (
                    <button
                      type="button"
                      onClick={() => setNewEggSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-dim hover:text-ink text-xs p-1"
                      title="Suche leeren"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                {/* Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-60 overflow-y-auto p-2.5 rounded-lg bg-rack-2/40 border border-seam">
                  {eggs
                    .filter((egg) =>
                      egg.name.toLowerCase().includes(newEggSearch.toLowerCase()) ||
                      egg.id.toLowerCase().includes(newEggSearch.toLowerCase())
                    )
                    .map((egg) => {
                      const checked = Boolean(newAllowedEggs && (newAllowedEggs.includes(egg.id) || newAllowedEggs.includes(egg.name)));
                      return (
                        <label
                          key={egg.id}
                          className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-amber/15 border-amber/50 text-ink shadow-sm' : 'bg-rack-1/50 border-seam/50 text-dim hover:text-ink hover:border-seam'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAllowedEgg(egg.name, true)}
                            className="size-3.5 rounded border-seam accent-amber shrink-0"
                          />
                          <span className="truncate font-medium">{egg.name}</span>
                        </label>
                      );
                    })}
                  {eggs.filter((egg) =>
                    egg.name.toLowerCase().includes(newEggSearch.toLowerCase()) ||
                    egg.id.toLowerCase().includes(newEggSearch.toLowerCase())
                  ).length === 0 && (
                    <div className="col-span-full py-6 text-center text-xs text-dim italic">
                      Keine Vorlage gefunden für &quot;{newEggSearch}&quot;
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between px-6 py-4 border-t border-seam bg-rack-2/50 shrink-0">
              <Button variant="quiet" onClick={() => setAddModalOpen(false)}>
                Abbrechen
              </Button>
              <Button variant="primary" onClick={handleCreate} busy={createMutation.isPending}>
                <Check className="size-4" />
                Benutzer erstellen
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Benutzer bearbeiten */}
      {editUser && (
        <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-3 sm:p-6 backdrop-blur-md">
          <div className="bg-rack-1 border border-seam rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-seam bg-rack-2/50 shrink-0">
              <h3 className="text-base font-semibold text-ink flex items-center gap-2">
                <Edit2 className="size-5 text-amber" />
                Benutzer {editUser.username} bearbeiten
              </h3>
              <button onClick={() => setEditUser(null)} className="text-dim hover:text-ink">
                <X className="size-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {errorMsg && <ErrorBox>{errorMsg}</ErrorBox>}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-dim mb-1">
                    E-Mail-Adresse (optional)
                  </label>
                  <Input
                    type="email"
                    placeholder="user@example.com (optional)"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-dim mb-1">
                    Globale Rolle
                  </label>
                  <Select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as 'admin' | 'moderator' | 'user')}
                  >
                    <option value="user">Benutzer</option>
                    <option value="moderator">Moderator</option>
                    <option value="admin">Administrator</option>
                  </Select>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 text-sm font-medium text-red-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editSuspended}
                    onChange={(e) => setEditSuspended(e.target.checked)}
                    className="size-4 rounded border-seam accent-red-500"
                  />
                  Konto sperren (Suspended)
                </label>
              </div>

              {/* Modul- & Panel-Berechtigungen */}
              <div className="space-y-2.5 pt-3 border-t border-seam">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-dim">
                      Modul-Berechtigungen (Panel-Funktionen)
                    </label>
                    <p className="text-xs text-dim mt-0.5">
                      Bestimme genau, welche Bereiche des Panels dieser Nutzer sehen und bedienen darf.
                    </p>
                  </div>
                  {editRole === 'admin' ? (
                    <span className="text-xs text-amber font-semibold bg-amber/15 border border-amber/40 px-2 py-0.5 rounded">
                      Administrator (voller Zugriff)
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-dim">
                        {editGlobalPerms.length === 0 ? 'Keine Module aktiv' : `${editGlobalPerms.length} aktiv`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditGlobalPerms(editGlobalPerms.length === PANEL_MODULES.length ? [] : PANEL_MODULES.map((m) => m.id))}
                        className="text-xs text-amber hover:underline"
                      >
                        {editGlobalPerms.length === PANEL_MODULES.length ? 'Alle abwählen' : 'Alle aktivieren'}
                      </button>
                    </div>
                  )}
                </div>

                {editRole === 'admin' ? (
                  <div className="p-3 rounded-lg bg-amber/10 border border-amber/30 text-xs text-ink flex items-center gap-2">
                    <Shield className="size-4 text-amber shrink-0" />
                    <span>Als <strong>Administrator</strong> hat der Nutzer automatisch vollen Zugriff auf alle Module und Funktionen.</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                    {PANEL_MODULES.map((mod) => {
                      const checked = editGlobalPerms.includes(mod.id);
                      return (
                        <label
                          key={mod.id}
                          className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-amber/15 border-amber/50 text-ink shadow-sm' : 'bg-rack-2/40 border-seam text-dim hover:text-ink hover:border-seam/80'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleGlobalPerm(mod.id, false)}
                            className="size-4 rounded border-seam accent-amber mt-0.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="font-semibold block truncate">{mod.label}</span>
                            <span className="text-[11px] text-dim line-clamp-2 mt-0.5">{mod.desc}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Limits / Quotas */}
              <div className="space-y-3 pt-3 border-t border-seam">
                <label className="block text-xs font-semibold uppercase tracking-wider text-dim">
                  Ressourcen-Limits (0 = unbegrenzt)
                </label>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <span className="text-xs text-dim flex items-center gap-1 mb-1">
                      <Server className="size-3" /> Max. Server
                    </span>
                    <Input
                      type="number"
                      min={0}
                      value={editServerLimit}
                      onChange={(e) => setEditServerLimit(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <span className="text-xs text-dim flex items-center gap-1 mb-1">
                      <Cpu className="size-3" /> Max. RAM (MB)
                    </span>
                    <Input
                      type="number"
                      min={0}
                      step={1024}
                      value={editRamLimitMb}
                      onChange={(e) => setEditRamLimitMb(Number(e.target.value))}
                    />
                  </div>
                  {has('disklimit') && <div>
                    <span className="text-xs text-dim flex items-center gap-1 mb-1">
                      <HardDrive className="size-3" /> Max. Disk (MB)
                    </span>
                    <Input
                      type="number"
                      min={0}
                      step={5120}
                      value={editDiskLimitMb}
                      onChange={(e) => setEditDiskLimitMb(Number(e.target.value))}
                    />
                  </div>}
                </div>
              </div>

              {/* Steam-Verknüpfung */}
              {has('steam') && <div className="space-y-1.5 pt-3 border-t border-seam">
                <label className="block text-xs font-semibold uppercase tracking-wider text-dim flex items-center justify-between">
                  <span>Steam-ID64 (1-Klick Login)</span>
                  {editUser.steamName && (
                    <span className="text-xs text-[#66c0f4]">Steam-Name: {editUser.steamName}</span>
                  )}
                </label>
                <Input
                  placeholder="z. B. 76561198000000000 (leer lassen zum Entfernen)"
                  value={editSteamId}
                  onChange={(e) => setEditSteamId(e.target.value)}
                />
                <p className="text-[11px] text-dim">
                  Hinterlege die 17-stellige SteamID64. Damit kann sich der Nutzer passwortlos über Steam anmelden.
                </p>
              </div>}

              {/* Erlaubte Spiele (Egg Whitelist) */}
              <div className="space-y-2.5 pt-3 border-t border-seam">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-dim">
                      Erlaubte Spiele / Vorlagen (Whitelisting)
                    </label>
                    <p className="text-xs text-dim mt-0.5">
                      {editAllowedEggs === null
                        ? 'Alle Vorlagen sind für diesen Nutzer freigegeben.'
                        : editAllowedEggs.length === 0
                        ? 'Dieser Nutzer darf keine Spiele-Vorlagen verwenden (0 Vorlagen erlaubt).'
                        : `Nur die ${editAllowedEggs.length} ausgewählten Spiele-Vorlagen sind freigegeben.`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded border ${
                      editAllowedEggs === null
                        ? 'text-amber bg-amber/10 border-amber/30'
                        : editAllowedEggs.length === 0
                        ? 'text-red-400 bg-red-500/10 border-red-500/30'
                        : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
                    }`}>
                      {editAllowedEggs === null
                        ? 'Alle Spiele erlaubt'
                        : editAllowedEggs.length === 0
                        ? 'Keine Spiele erlaubt (0)'
                        : `${editAllowedEggs.length} ausgewählt`}
                    </span>
                    {editAllowedEggs !== null ? (
                      <button
                        type="button"
                        onClick={() => setEditAllowedEggs(null)}
                        className="text-xs text-amber hover:underline font-medium"
                      >
                        Alle erlauben
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditAllowedEggs([])}
                        className="text-xs text-red-400 hover:underline font-medium"
                      >
                        Keine erlauben
                      </button>
                    )}
                    {editAllowedEggs !== null && editAllowedEggs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setEditAllowedEggs([])}
                        className="text-xs text-dim hover:text-ink underline"
                      >
                        Auswahl leeren
                      </button>
                    )}
                  </div>
                </div>

                {!editGlobalPerms.includes('server.create') && editRole !== 'admin' && (
                  <div className="p-2.5 rounded-lg bg-rack-2/60 border border-seam text-xs text-dim flex items-center gap-2">
                    <AlertTriangle className="size-4 text-amber shrink-0" />
                    <span>
                      Hinweis: Das Modul <strong>Server erstellen</strong> ist oben deaktiviert. Dieser Nutzer darf generell keine neuen Server anlegen.
                    </span>
                  </div>
                )}

                {/* Suche für Vorlagen */}
                <div className="relative">
                  <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-dim pointer-events-none" />
                  <Input
                    type="text"
                    placeholder="Spiele / Vorlagen filtern..."
                    value={editEggSearch}
                    onChange={(e) => setEditEggSearch(e.target.value)}
                    className="pl-8 text-xs py-1.5 h-8"
                  />
                  {editEggSearch && (
                    <button
                      type="button"
                      onClick={() => setEditEggSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-dim hover:text-ink text-xs p-1"
                      title="Suche leeren"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                {/* Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-60 overflow-y-auto p-2.5 rounded-lg bg-rack-2/40 border border-seam">
                  {eggs
                    .filter((egg) =>
                      egg.name.toLowerCase().includes(editEggSearch.toLowerCase()) ||
                      egg.id.toLowerCase().includes(editEggSearch.toLowerCase())
                    )
                    .map((egg) => {
                      const checked = Boolean(editAllowedEggs && (editAllowedEggs.includes(egg.id) || editAllowedEggs.includes(egg.name)));
                      return (
                        <label
                          key={egg.id}
                          className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-amber/15 border-amber/50 text-ink shadow-sm' : 'bg-rack-1/50 border-seam/50 text-dim hover:text-ink hover:border-seam'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAllowedEgg(egg.name, false)}
                            className="size-3.5 rounded border-seam accent-amber shrink-0"
                          />
                          <span className="truncate font-medium">{egg.name}</span>
                        </label>
                      );
                    })}
                  {eggs.filter((egg) =>
                    egg.name.toLowerCase().includes(editEggSearch.toLowerCase()) ||
                    egg.id.toLowerCase().includes(editEggSearch.toLowerCase())
                  ).length === 0 && (
                    <div className="col-span-full py-6 text-center text-xs text-dim italic">
                      Keine Vorlage gefunden für &quot;{editEggSearch}&quot;
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between px-6 py-4 border-t border-seam bg-rack-2/50 shrink-0">
              <Button variant="quiet" onClick={() => setEditUser(null)}>
                Abbrechen
              </Button>
              <Button variant="primary" onClick={handleSaveEdit} busy={patchMutation.isPending}>
                <Check className="size-4" />
                Änderungen speichern
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* AMP-Stil: Server-Zuweisung & Rechte Modal */}
      {assignUser && (
        <UserServerAssignModal
          user={assignUser}
          onClose={() => setAssignUser(null)}
        />
      )}
    </div>
  );
}
