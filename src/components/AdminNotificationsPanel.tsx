import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  CheckCircle2,
  Eye,
  Plus,
  Search,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import { DEFAULT_PLATFORM_NOTIFICATION, formatShortDate } from '../constants';
import type { PlatformNotification, UserProfile } from '../types';
import { NotificationPopupModal } from './NotificationPopupModal';

interface AdminNotificationsPanelProps {
  notifications: PlatformNotification[];
  users: UserProfile[];
  schemaMissing?: boolean;
  onSaveNotification: (
    notification: PlatformNotification,
    isNew: boolean
  ) => Promise<PlatformNotification>;
  onDeleteNotification: (id: string) => Promise<void>;
  onFeedback: (msg: string) => void;
}

export function AdminNotificationsPanel({
  notifications,
  users,
  schemaMissing = false,
  onSaveNotification,
  onDeleteNotification,
  onFeedback,
}: AdminNotificationsPanelProps) {
  const initialNotification =
    notifications[0] || { ...DEFAULT_PLATFORM_NOTIFICATION };

  const [draft, setDraft] = useState<PlatformNotification>(initialNotification);
  const [isNewMode, setIsNewMode] = useState<boolean>(notifications.length === 0);
  const [userSearch, setUserSearch] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (notifications.length === 0) return;
    if (!isNewMode) {
      const match = notifications.find((n) => n.id === draft.id);
      if (match) {
        setDraft(match);
      } else {
        setDraft(notifications[0]);
      }
    }
  }, [notifications, isNewMode, draft.id]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.displayName, u.phone, u.uid, u.referralCode]
        .filter(Boolean)
        .some((f) => String(f).toLowerCase().includes(q))
    );
  }, [users, userSearch]);

  const handleSelectExisting = (notif: PlatformNotification) => {
    setIsNewMode(false);
    setDraft(notif);
    setErrorMsg(null);
  };

  const handleStartNew = () => {
    setIsNewMode(true);
    setErrorMsg(null);
    setDraft({
      ...DEFAULT_PLATFORM_NOTIFICATION,
      id: `notif_${Date.now()}`,
      publishedAt: new Date().toISOString(),
    });
  };

  const toggleTargetUser = (uid: string) => {
    setDraft((prev) => {
      const exists = prev.targetUserUids.includes(uid);
      return {
        ...prev,
        targetUserUids: exists
          ? prev.targetUserUids.filter((id) => id !== uid)
          : [...prev.targetUserUids, uid],
      };
    });
  };

  const handleSubmit = async (e: FormEvent, publishAsNew: boolean) => {
    e.preventDefault();
    setErrorMsg(null);

    if (draft.targetMode === 'selected' && draft.targetUserUids.length === 0) {
      setErrorMsg(
        'Sélectionnez au moins un utilisateur cible ou choisissez « Tous les utilisateurs ».'
      );
      return;
    }

    setBusy(true);
    try {
      const saved = await onSaveNotification(draft, publishAsNew);
      setIsNewMode(false);
      setDraft(saved);
      onFeedback(
        publishAsNew
          ? 'Nouvelle notification publiée.'
          : 'Notification mise à jour.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer la notification.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActiveQuick = async (notif: PlatformNotification) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await onSaveNotification({ ...notif, isActive: !notif.isActive }, false);
      onFeedback(
        !notif.isActive ? 'Notification activée.' : 'Notification désactivée.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (notif: PlatformNotification) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await onDeleteNotification(notif.id);
      if (draft.id === notif.id) {
        const remaining = notifications.filter((n) => n.id !== notif.id);
        if (remaining.length > 0) {
          setIsNewMode(false);
          setDraft(remaining[0]);
        } else {
          handleStartNew();
        }
      }
      onFeedback('Notification supprimée.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {schemaMissing && (
        <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-[#FCD34D] text-xs leading-relaxed">
          Mode temporaire actif : exécutez le fichier SQL{' '}
          <code className="text-white font-mono">supabase/migrations/004_platform_notifications.sql</code>{' '}
          dans Supabase pour enregistrer les notifications de façon permanente.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4">
        {/* Formulaire d'édition / publication */}
        <form
          onSubmit={(e) => handleSubmit(e, isNewMode)}
          className="rounded-2xl bg-[#14251C] border border-[#263A30] p-5 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h3 className="text-sm sm:text-base font-semibold font-display text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#10B981]" />
              <span>
                {isNewMode
                  ? 'Publier une nouvelle notification'
                  : 'Modifier la notification'}
              </span>
            </h3>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-[#101C16] border border-[#263A30] hover:border-[#10B981] text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-[#10B981]" />
                <span>Aperçu</span>
              </button>
              <button
                type="button"
                onClick={handleStartNew}
                className="min-h-[36px] px-3 rounded-xl bg-[#079B70]/20 border border-[#10B981]/40 hover:bg-[#079B70]/30 text-xs font-medium text-[#34D399] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/35 text-red-300 text-xs">
              {errorMsg}
            </div>
          )}

          {/* Statut actif + Fréquence */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#101C16] border border-[#263A30] cursor-pointer">
              <div>
                <p className="text-xs font-medium text-white">Statut d’affichage</p>
                <p className="text-[11px] text-[#B5C5BC]">
                  {draft.isActive ? 'Notification activée' : 'Notification désactivée'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.isActive}
                onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
                className="w-4 h-4 accent-[#10B981]"
              />
            </label>

            <div className="p-3 rounded-xl bg-[#101C16] border border-[#263A30] space-y-1.5">
              <p className="text-xs font-medium text-white">Fréquence d’apparition</p>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'once' as const, label: 'Une seule fois' },
                  { id: 'every_login' as const, label: 'Chaque connexion' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDraft({ ...draft, displayFrequency: opt.id })}
                    className={`min-h-[32px] px-2 rounded-lg text-[11px] font-medium cursor-pointer border transition-colors ${
                      draft.displayFrequency === opt.id
                        ? 'bg-[#079B70] border-[#10B981] text-white'
                        : 'bg-[#14251C] border-[#263A30] text-[#B5C5BC] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Titres */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Titre de l’en-tête
              </label>
              <input
                type="text"
                value={draft.headerTitle}
                onChange={(e) => setDraft({ ...draft, headerTitle: e.target.value })}
                placeholder="Notification"
                className="w-full h-10 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Titre principal du message
              </label>
              <input
                type="text"
                value={draft.welcomeTitle}
                onChange={(e) => setDraft({ ...draft, welcomeTitle: e.target.value })}
                placeholder="Bienvenue sur HELIOS VOLTA !"
                className="w-full h-10 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs"
              />
            </div>
          </div>

          {/* Contenu */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-xs font-medium text-[#B5C5BC]">
                Contenu de la notification
              </label>
              <span className="text-[11px] text-[#B5C5BC]">
                Préfixez les puces par « - »
              </span>
            </div>
            <textarea
              rows={7}
              value={draft.content}
              onChange={(e) => setDraft({ ...draft, content: e.target.value })}
              className="w-full p-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs leading-relaxed"
              required
            />
          </div>

          {/* Lien Telegram & Textes boutons */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Lien Telegram (laisser vide pour masquer le bouton)
              </label>
              <input
                type="url"
                value={draft.telegramUrl}
                onChange={(e) => setDraft({ ...draft, telegramUrl: e.target.value })}
                placeholder="https://t.me/HELLIOSVOLTRA"
                className="w-full h-10 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs font-mono-num"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                  Texte bouton Telegram
                </label>
                <input
                  type="text"
                  value={draft.telegramButtonText}
                  onChange={(e) =>
                    setDraft({ ...draft, telegramButtonText: e.target.value })
                  }
                  placeholder="Rejoindre le groupe Telegram"
                  className="w-full h-10 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                  Texte bouton de fermeture
                </label>
                <input
                  type="text"
                  value={draft.okButtonText}
                  onChange={(e) => setDraft({ ...draft, okButtonText: e.target.value })}
                  placeholder="OK"
                  className="w-full h-10 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs"
                  required
                />
              </div>
            </div>
          </div>

          {/* Ciblage utilisateurs */}
          <div className="p-3.5 rounded-xl bg-[#101C16] border border-[#263A30] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-white flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#10B981]" />
                Destinataires
              </span>
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'all' as const, label: 'Tous les utilisateurs' },
                  { id: 'selected' as const, label: 'Utilisateurs ciblés' },
                ].map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setDraft({ ...draft, targetMode: mode.id })}
                    className={`min-h-[32px] px-3 rounded-lg text-xs font-medium cursor-pointer border transition-colors ${
                      draft.targetMode === mode.id
                        ? 'bg-[#079B70] border-[#10B981] text-white'
                        : 'bg-[#14251C] border-[#263A30] text-[#B5C5BC] hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {draft.targetMode === 'selected' && (
              <div className="space-y-2.5 pt-1 border-t border-[#263A30]">
                <div className="flex items-center justify-between gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#B5C5BC] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Rechercher par téléphone, nom ou code..."
                      className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#263A30] bg-[#14251C] focus:border-[#10B981] focus:outline-none text-white text-xs"
                    />
                  </div>
                  <span className="text-xs font-mono-num text-[#10B981] shrink-0">
                    {draft.targetUserUids.length} sélectionné(s)
                  </span>
                </div>

                <div className="max-h-44 overflow-y-auto divide-y divide-[#263A30] rounded-xl border border-[#263A30] bg-[#14251C]">
                  {filteredUsers.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#B5C5BC]">
                      Aucun utilisateur trouvé.
                    </p>
                  ) : (
                    filteredUsers.map((u) => {
                      const checked = draft.targetUserUids.includes(u.uid);
                      return (
                        <label
                          key={u.uid}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-[#192D22]"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-white truncate">
                              {u.displayName || u.phone}
                            </p>
                            <p className="text-[11px] font-mono-num text-[#B5C5BC] truncate">
                              {u.phone} · {u.referralCode}
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTargetUser(u.uid)}
                            className="w-4 h-4 accent-[#10B981] shrink-0"
                          />
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Boutons d'action */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-5 hv-primary-btn text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {isNewMode
                  ? 'Publier la notification'
                  : 'Enregistrer les modifications'}
              </span>
            </button>

            {!isNewMode && (
              <button
                type="button"
                disabled={busy}
                onClick={(e) => handleSubmit(e, true)}
                className="min-h-[44px] px-4 rounded-2xl bg-[#101C16] border border-[#10B981]/50 hover:bg-[#079B70]/20 text-xs font-semibold text-[#34D399] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Publier comme nouvelle</span>
              </button>
            )}
          </div>
        </form>

        {/* Liste des notifications existantes */}
        <section className="rounded-2xl bg-[#14251C] border border-[#263A30] p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold font-display text-white">
              Notifications enregistrées ({notifications.length})
            </h4>
          </div>

          {notifications.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#B5C5BC]">
              Aucune notification publiée pour le moment.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-0.5">
              {notifications.map((notif) => {
                const selected = !isNewMode && draft.id === notif.id;
                return (
                  <div
                    key={notif.id}
                    className={`p-3.5 rounded-xl border transition-colors space-y-2.5 ${
                      selected
                        ? 'bg-[#101C16] border-[#10B981]'
                        : 'bg-[#101C16]/75 border-[#263A30] hover:border-[#10B981]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectExisting(notif)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-xs sm:text-sm font-semibold text-white truncate">
                          {notif.welcomeTitle || notif.headerTitle}
                        </p>
                        <p className="text-[11px] text-[#B5C5BC] mt-0.5">
                          {notif.targetMode === 'selected'
                            ? `${notif.targetUserUids.length} utilisateur(s) ciblé(s)`
                            : 'Tous les utilisateurs'}{' '}
                          ·{' '}
                          {notif.displayFrequency === 'every_login'
                            ? 'Chaque connexion'
                            : 'Une seule fois'}
                        </p>
                        <p className="text-[11px] text-[#B5C5BC] mt-0.5">
                          Publié le {formatShortDate(notif.publishedAt)}
                        </p>
                      </button>

                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md border shrink-0 ${
                          notif.isActive
                            ? 'bg-[#079B70]/20 text-[#34D399] border-[#10B981]/35'
                            : 'bg-[#14251C] text-[#B5C5BC] border-[#263A30]'
                        }`}
                      >
                        {notif.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#263A30]">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectExisting(notif)}
                          className="text-xs font-medium text-[#10B981] hover:underline cursor-pointer"
                        >
                          Modifier
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleActiveQuick(notif)}
                          className="text-xs font-medium text-[#B5C5BC] hover:text-white cursor-pointer"
                        >
                          {notif.isActive ? 'Désactiver' : 'Activer'}
                        </button>
                      </div>

                      {notifications.length > 1 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDelete(notif)}
                          className="text-xs font-medium text-red-300 hover:text-red-200 inline-flex items-center gap-1 cursor-pointer"
                          aria-label="Supprimer cette notification"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Supprimer</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {previewOpen && (
        <NotificationPopupModal
          notification={draft}
          previewMode
          onAcknowledge={() => setPreviewOpen(false)}
        />
      )}
    </div>
  );
}
