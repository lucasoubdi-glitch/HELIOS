import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  FileText,
  Gift,
  Headphones,
  Info,
  Lock,
  LogOut,
  Send,
  Shield,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AUTHORIZED_COUNTRIES,
  BRAND_IMAGES,
  SUPPORT_CHANNELS,
  formatFCFA,
  formatShortDate,
  getTransactionTypeLabel,
  hasLinkedWithdrawalWallet,
} from '../constants';
import type {
  AccountSubView,
  PlatformSettings,
  TransactionRecord,
  UserProfile,
} from '../types';
import { LinkMobileAccountView } from './LinkMobileAccountView';
import { ResilientImage } from './ResilientImage';

interface AccountSectionProps {
  subView: AccountSubView;
  onChangeSubView: (view: AccountSubView) => void;
  userProfile: UserProfile;
  activeUnitsCount: number;
  transactions: TransactionRecord[];
  historyFilter: string;
  onChangeHistoryFilter: (filter: string) => void;
  isAdmin: boolean;
  settings: PlatformSettings;
  onLogout: () => void;
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
  onOpenCheckin: () => void;
  onOpenInvestments: () => void;
  onOpenMissions: () => void;
  onOpenInvite: () => void;
  onOpenAdmin: () => void;
  onSaveWithdrawalAccount: (data: {
    country: string;
    method: string;
    account: string;
    holder: string;
  }) => Promise<void>;
  onChangePassword: (newPassword: string) => Promise<void>;
  onRedeemGiftCode: (code: string) => Promise<number>;
}

export function AccountSection({
  subView,
  onChangeSubView,
  userProfile,
  activeUnitsCount,
  transactions,
  historyFilter,
  onChangeHistoryFilter,
  isAdmin,
  settings,
  onLogout,
  onOpenDeposit,
  onOpenWithdraw,
  onOpenCheckin,
  onOpenInvestments,
  onOpenMissions,
  onOpenInvite,
  onOpenAdmin,
  onSaveWithdrawalAccount,
  onChangePassword,
  onRedeemGiftCode,
}: AccountSectionProps) {
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdFeedback, setPwdFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const [giftInput, setGiftInput] = useState('');
  const [giftFeedback, setGiftFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [redeemingGift, setRedeemingGift] = useState(false);

  const filteredHistory = transactions.filter((tx) => {
    if (historyFilter === 'all') return true;
    if (historyFilter === 'credit') {
      return (
        tx.type === 'credit' ||
        tx.type === 'referral' ||
        tx.type === 'gift' ||
        tx.type === 'checkin'
      );
    }
    return tx.type === historyFilter;
  });

  const handleSavePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);
    if (newPwd.length < 6) {
      setPwdFeedback({
        type: 'error',
        text: 'Le nouveau mot de passe doit contenir au moins 6 caractères.',
      });
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdFeedback({
        type: 'error',
        text: 'Les deux mots de passe ne correspondent pas.',
      });
      return;
    }
    setSavingPwd(true);
    try {
      await onChangePassword(newPwd);
      setNewPwd('');
      setConfirmPwd('');
      setPwdFeedback({
        type: 'success',
        text: 'Mot de passe mis à jour avec succès.',
      });
    } catch (err) {
      setPwdFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la mise à jour.',
      });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleRedeemGift = async (e: FormEvent) => {
    e.preventDefault();
    setGiftFeedback(null);
    setRedeemingGift(true);
    try {
      const gained = await onRedeemGiftCode(giftInput);
      setGiftInput('');
      setGiftFeedback({
        type: 'success',
        text: `Félicitations ! +${formatFCFA(gained)} crédités sur votre solde.`,
      });
    } catch (err) {
      setGiftFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Code cadeau invalide.',
      });
    } finally {
      setRedeemingGift(false);
    }
  };

  if (subView === 'menu') {
    const levelNumber = activeUnitsCount > 0 ? Math.min(5, activeUnitsCount) : 1;
    const moreActions = [
      {
        label: 'À propos de nous',
        icon: Info,
        action: () => onChangeSubView('about'),
      },
      {
        label: 'Centre missions',
        icon: Award,
        action: onOpenMissions,
      },
      {
        label: 'Historique',
        icon: FileText,
        action: () => {
          onChangeHistoryFilter('all');
          onChangeSubView('history');
        },
      },
      {
        label: 'Service client',
        icon: Headphones,
        action: () => onChangeSubView('support'),
      },
      {
        label: 'Inviter équipe',
        icon: Users,
        action: onOpenInvite,
      },
      {
        label: 'Portefeuille retrait',
        icon: CreditCard,
        action: () => onChangeSubView('withdrawal_account'),
      },
      {
        label: 'Modifier le mot de passe',
        icon: Lock,
        action: () => {
          setPwdFeedback(null);
          onChangeSubView('password');
        },
      },
      {
        label: 'Échanger un cadeau',
        icon: Gift,
        action: () => {
          setGiftFeedback(null);
          onChangeSubView('gift_code');
        },
      },
    ];

    return (
      <div className="rounded-3xl bg-[#0A1310] text-white p-4 sm:p-6 shadow-xl border border-[#192F26] space-y-4">
        {/* En-tête utilisateur : emblème circulaire HELIOS + numéro + niveau + Quitter */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-white via-[#EAEFE9] to-[#CFD8D1] border-[3px] border-white/90 shadow-lg flex flex-col items-center justify-center shrink-0">
              <svg
                width="24"
                height="18"
                viewBox="0 0 28 22"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M6 17H22"
                  stroke="#047857"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M9 17C9 14.2386 11.2386 12 14 12C16.7614 12 19 14.2386 19 17"
                  stroke="#0D2621"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M14 5V8.5M8.5 8.5L10.5 10.5M19.5 8.5L17.5 10.5"
                  stroke="#047857"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <span className="text-[8px] font-display font-bold tracking-widest text-[#0D2621] leading-none mt-0.5">
                HELIOS
              </span>
            </div>

            <div className="min-w-0 space-y-1.5">
              <p className="text-base sm:text-lg font-mono-num font-semibold text-white truncate">
                {userProfile.phone}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center px-4 py-0.5 rounded-lg bg-gradient-to-r from-[#047857] to-[#10B981] text-white text-xs font-semibold shadow-xs">
                  Lv{levelNumber}
                </span>
                {isAdmin && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-[#B45309] text-white text-[11px] font-semibold">
                    Admin
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="min-w-[52px] min-h-[52px] px-2 rounded-2xl flex flex-col items-center justify-center gap-1 text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-6 h-6 stroke-[2]" />
            <span className="text-[11px] font-medium">Quitter</span>
          </button>
        </div>

        {/* Carte solde émeraude flottante + barre d'actions rapide (Retrait / Historique / Pointage) */}
        <div className="pt-1">
          <div className="mx-1.5 sm:mx-3 rounded-2xl bg-gradient-to-r from-[#047857] via-[#059669] to-[#10B981] px-5 py-4 shadow-lg relative z-10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white/85">Solde du compte</p>
              <p className="text-2xl sm:text-3xl font-mono-num font-bold text-white mt-0.5 whitespace-nowrap">
                {formatFCFA(userProfile.balance)}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenDeposit}
              className="min-h-[38px] px-4 rounded-xl border border-white/70 bg-white/10 hover:bg-white/20 text-xs font-semibold text-white whitespace-nowrap transition-colors cursor-pointer shrink-0"
            >
              Dépôt &gt;
            </button>
          </div>

          <div className="-mt-4 pt-7 pb-3.5 px-2 rounded-2xl bg-[#13221C] border border-[#1F372D] grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onOpenWithdraw}
              className="min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-1.5 hover:bg-white/5 transition-colors cursor-pointer"
            >
              <Wallet className="w-6 h-6 text-white stroke-[1.9]" />
              <span className="text-xs font-medium text-white/90">Retrait</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onChangeHistoryFilter('all');
                onChangeSubView('history');
              }}
              className="min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-1.5 hover:bg-white/5 transition-colors cursor-pointer"
            >
              <FileText className="w-6 h-6 text-white stroke-[1.9]" />
              <span className="text-xs font-medium text-white/90">Historique</span>
            </button>

            <button
              type="button"
              onClick={onOpenCheckin}
              className="min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-1.5 hover:bg-white/5 transition-colors cursor-pointer"
            >
              <CalendarCheck className="w-6 h-6 text-white stroke-[1.9]" />
              <span className="text-xs font-medium text-white/90">Pointage</span>
            </button>
          </div>
        </div>

        {/* Bannière Mes unités solaires */}
        <button
          type="button"
          onClick={onOpenInvestments}
          className="relative w-full h-28 sm:h-32 rounded-2xl overflow-hidden border border-[#1F372D] group cursor-pointer block text-center"
        >
          <ResilientImage
            src={BRAND_IMAGES.hero}
            alt="Mes unités solaires HELIOS VOLTA"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#06130E]/80 via-[#0B221A]/65 to-[#06130E]/80 flex flex-col items-center justify-center px-4">
            <p className="text-lg sm:text-xl font-semibold font-display text-white">
              Mes unités solaires
              {activeUnitsCount > 0 ? ` (${activeUnitsCount})` : ''}
            </p>
            <p className="text-xs sm:text-sm text-white/90 mt-1">
              Activez plus d’unités, gagnez plus de revenus
            </p>
          </div>
        </button>

        {/* Grille "Plus" 4 colonnes sur 2 lignes */}
        <section className="rounded-2xl bg-[#13221C] border border-[#1F372D] p-4 sm:p-5 space-y-5">
          <h3 className="text-sm sm:text-base font-semibold text-white">Plus</h3>

          <div className="grid grid-cols-4 gap-x-2 gap-y-5">
            {moreActions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.action}
                  className="flex flex-col items-center text-center gap-2 py-1 rounded-xl hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <Icon className="w-7 h-7 text-white stroke-[1.75]" />
                  <span className="text-[11px] leading-tight text-white/90 font-medium px-0.5">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#0D2621] border border-[#F59E0B]/40 flex items-center justify-between text-left hover:bg-[#16382E] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 text-xs sm:text-sm font-semibold text-white">
                <Shield className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>Console d’administration</span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#F59E0B] shrink-0" />
            </button>
          )}
        </section>
      </div>
    );
  }

  if (subView === 'withdrawal_account') {
    const hasLinked = hasLinkedWithdrawalWallet(userProfile);
    return (
      <div className="space-y-4">
        {hasLinked && (
          <div className="rounded-2xl bg-[#101D18] border border-[#1F372D] p-4 flex items-center justify-between gap-3 text-white">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#10B981]">
                Portefeuille actuellement enregistré
              </p>
              <p className="text-sm font-semibold text-white truncate mt-0.5">
                {userProfile.withdrawalMethod} · {userProfile.withdrawalAccount}
              </p>
              {userProfile.withdrawalHolder && (
                <p className="text-xs text-white/70 truncate">
                  Titulaire : {userProfile.withdrawalHolder}
                </p>
              )}
            </div>
          </div>
        )}
        <div className="rounded-3xl overflow-hidden border border-[#192F26] shadow-xl">
          <LinkMobileAccountView
            defaultCountry={userProfile.withdrawalCountry || AUTHORIZED_COUNTRIES[0].country}
            initialMethod={hasLinked ? userProfile.withdrawalMethod : ''}
            initialHolder={hasLinked ? userProfile.withdrawalHolder : ''}
            onBack={() => onChangeSubView('menu')}
            onSave={async (data) => {
              await onSaveWithdrawalAccount(data);
              onChangeSubView('menu');
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] px-4 py-3 flex items-center justify-between shadow-2xs">
        <button
          type="button"
          onClick={() => onChangeSubView('menu')}
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#182420] hover:bg-[#CEE6D9] cursor-pointer"
          aria-label="Retour"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-sm sm:text-base font-semibold font-display text-[#0D2621]">
          {subView === 'history' && 'Historique des opérations'}
          {subView === 'password' && 'Modifier le mot de passe'}
          {subView === 'about' && 'À propos de HELIOS VOLTA'}
          {subView === 'support' && 'Service client'}
          {subView === 'gift_code' && 'Utiliser un code cadeau'}
        </h2>
        <div className="w-11" />
      </div>

      {subView === 'history' && (
        <section className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-4 sm:p-5 space-y-4 shadow-2xs">
          <div className="flex items-center gap-1.5 p-1 bg-[#D6EBE0] rounded-xl overflow-x-auto">
            {[
              { id: 'all', label: 'Tout' },
              { id: 'deposit', label: 'Dépôts' },
              { id: 'withdrawal', label: 'Retraits' },
              { id: 'investment', label: 'Achats' },
              { id: 'credit', label: 'Revenus' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeHistoryFilter(tab.id)}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  historyFilter === tab.id
                    ? 'bg-[#EDF7F2] text-[#0D2621] shadow-2xs'
                    : 'text-[#52605B] hover:text-[#182420]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredHistory.length === 0 ? (
            <div className="py-12 text-center text-xs sm:text-sm text-[#52605B]">
              Aucune opération enregistrée dans cette catégorie.
            </div>
          ) : (
            <div className="divide-y divide-[#D2E8DC]">
              {filteredHistory.map((tx) => {
                const isDebit = tx.type === 'withdrawal' || tx.type === 'investment';
                const statusLabel =
                  tx.status === 'pending'
                    ? 'En attente'
                    : tx.status === 'rejected'
                    ? 'Rejeté'
                    : 'Validé';
                return (
                  <div
                    key={tx.id}
                    className="py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-medium text-[#182420] truncate">
                        {getTransactionTypeLabel(tx.type)} · {tx.method}
                      </p>
                      <p className="text-xs text-[#52605B] truncate">
                        {tx.reference} · {formatShortDate(tx.createdAt)}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5">
                      <p
                        className={`font-mono-num text-xs sm:text-sm font-semibold ${
                          isDebit ? 'text-[#B45309]' : 'text-[#047857]'
                        }`}
                      >
                        {isDebit ? '-' : '+'}
                        {formatFCFA(tx.amount)}
                      </p>
                      <p className="text-[11px] text-[#52605B]">{statusLabel}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}


      {subView === 'password' && (
        <form
          onSubmit={handleSavePassword}
          className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-5 sm:p-6 space-y-4 shadow-2xs"
        >
          <div>
            <h3 className="text-base font-semibold font-display text-[#0D2621]">
              Sécurité du compte
            </h3>
            <p className="text-xs text-[#52605B] mt-0.5">
              Compte associé : {userProfile.phone}
            </p>
          </div>

          {pwdFeedback && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
                pwdFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {pwdFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{pwdFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374140] mb-1.5">
                Nouveau mot de passe
              </label>
              <input
                type="password"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Minimum 6 caractères"
                className="w-full h-11 px-3.5 rounded-xl border border-[#B6D7C5] bg-[#D6EBE0] focus:bg-[#F4FAF7] text-xs sm:text-sm text-[#182420]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374140] mb-1.5">
                Confirmer le mot de passe
              </label>
              <input
                type="password"
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder="Retapez le mot de passe"
                className="w-full h-11 px-3.5 rounded-xl border border-[#B6D7C5] bg-[#D6EBE0] focus:bg-[#F4FAF7] text-xs sm:text-sm text-[#182420]"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingPwd}
            className="min-h-[44px] px-6 hv-primary-btn text-xs sm:text-sm font-semibold cursor-pointer"
          >
            {savingPwd ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
          </button>
        </form>
      )}

      {subView === 'about' && (
        <section className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-4 sm:p-6 space-y-4 shadow-2xs">
          <div className="relative h-56 sm:h-64 rounded-2xl overflow-hidden bg-[#0D2621]">
            <ResilientImage
              src={BRAND_IMAGES.ultraLfp}
              alt="HELIOS VOLTA infrastructure solaire"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent flex flex-col justify-end p-5 text-white">
              <p className="text-sm font-semibold text-[#F59E0B]">
                « L’énergie solaire autonome, le rendement au quotidien. »
              </p>
              <p className="text-xs text-white/80 mt-1">
                Ingénierie européenne · Stockage LFP, onduleurs hybrides &amp; micro-réseaux
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs sm:text-sm text-[#374140] leading-relaxed">
            <p className="font-semibold text-[#0D2621]">
              Bienvenue sur HELIOS VOLTA
            </p>
            <p>
              HELIOS VOLTA déploie des unités solaires portables, hybrides et industrielles
              à travers le Burkina Faso, la Côte d’Ivoire, le Sénégal, le Bénin, le Togo et
              le Cameroun.
            </p>
            <p className="font-semibold text-[#0D2621]">Comment fonctionne le programme ?</p>
            <p>
              1. Sélectionnez une unité solaire adaptée à votre capacité et activez-la
              depuis votre solde.
            </p>
            <p>
              2. Votre compte est crédité automatiquement toutes les 24 heures pendant
              toute la durée du cycle de 90 jours.
            </p>
            <p>
              3. Développez votre réseau d’équipe sur 3 niveaux pour percevoir des
              commissions instantanées de 30 %, 2 % et 1 %.
            </p>
          </div>
        </section>
      )}

      {subView === 'support' && (
        <section className="space-y-3">
          <div className="relative h-44 rounded-2xl overflow-hidden bg-[#0D2621]">
            <ResilientImage
              src={BRAND_IMAGES.showroom}
              alt="Support client HELIOS VOLTA"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex flex-col justify-end p-5 text-white">
              <p className="text-xl font-mono-num font-semibold">09:00 – 19:00</p>
              <p className="text-xs text-white/80 mt-0.5">
                Horaires d’assistance en ligne · {settings.supportPhone} ·{' '}
                {settings.supportEmail}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {SUPPORT_CHANNELS.map((channel) => (
              <a
                key={channel.id}
                href={channel.href}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[56px] rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] px-4 py-3 flex items-center justify-between hover:bg-[#CEE6D9] transition-colors shadow-2xs"
              >
                <span className="flex items-center gap-3 text-xs sm:text-sm font-medium text-[#182420]">
                  <span className="w-9 h-9 rounded-xl bg-[#0D2621] text-[#F59E0B] flex items-center justify-center shrink-0">
                    <Send className="w-4 h-4" />
                  </span>
                  <span>{channel.label}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#52605B]" />
              </a>
            ))}
          </div>

          <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-4 space-y-2 text-xs text-[#52605B] leading-relaxed">
            <p>
              1. Pour toute question liée à un dépôt ou un retrait Mobile Money, contactez
              notre service d’assistance avec votre référence.
            </p>
            <p>
              2. Ne partagez jamais votre mot de passe. L’équipe officielle ne vous le
              demandera jamais.
            </p>
          </div>
        </section>
      )}

      {subView === 'gift_code' && (
        <section className="space-y-4">
          <div className="h-44 rounded-2xl overflow-hidden bg-[#0D2621]">
            <ResilientImage
              src={BRAND_IMAGES.showroom}
              alt="Code cadeau HELIOS VOLTA"
              className="w-full h-full object-cover"
            />
          </div>

          <form
            onSubmit={handleRedeemGift}
            className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-5 sm:p-6 space-y-4 shadow-2xs"
          >
            <div>
              <label
                htmlFor="gift-code-field"
                className="block text-xs sm:text-sm font-medium text-[#0D2621] mb-2"
              >
                Saisissez un code cadeau officiel (ex : HELIOS2026)
              </label>
              <input
                id="gift-code-field"
                type="text"
                value={giftInput}
                onChange={(e) => setGiftInput(e.target.value.toUpperCase())}
                placeholder="HELIOS2026"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#D6EBE0] border border-[#B6D7C5] focus:border-[#047857] focus:bg-[#F4FAF7] text-center text-sm font-mono-num tracking-wider text-[#182420] focus:outline-none"
                required
              />
            </div>

            {giftFeedback && (
              <div
                className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
                  giftFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {giftFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{giftFeedback.text}</span>
              </div>
            )}

            <p className="text-xs text-[#52605B] text-center">
              Gain aléatoire de {formatFCFA(10)} à {formatFCFA(100)} · 1 utilisation par code et par compte.
            </p>

            <button
              type="submit"
              disabled={redeemingGift}
              className="w-full min-h-[46px] hv-primary-btn text-sm font-semibold cursor-pointer disabled:opacity-55"
            >
              {redeemingGift ? 'Validation...' : 'Confirmer le code'}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
