import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Gift,
  Headphones,
  History,
  Info,
  Lock,
  Package,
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
} from '../constants';
import type {
  AccountSubView,
  PlatformSettings,
  TransactionRecord,
  UserProfile,
} from '../types';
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
  onOpenInvestments,
  onOpenMissions,
  onOpenInvite,
  onOpenAdmin,
  onSaveWithdrawalAccount,
  onChangePassword,
  onRedeemGiftCode,
}: AccountSectionProps) {
  const [wdCountry, setWdCountry] = useState(
    userProfile.withdrawalCountry || AUTHORIZED_COUNTRIES[0].country
  );
  const [wdMethod, setWdMethod] = useState(
    userProfile.withdrawalMethod || AUTHORIZED_COUNTRIES[0].methods[0]
  );
  const [wdAccount, setWdAccount] = useState(userProfile.withdrawalAccount || '');
  const [wdHolder, setWdHolder] = useState(userProfile.withdrawalHolder || '');
  const [savingWd, setSavingWd] = useState(false);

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

  const countryMeta =
    AUTHORIZED_COUNTRIES.find((c) => c.country === wdCountry) || AUTHORIZED_COUNTRIES[0];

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

  const handleSaveWd = async (e: FormEvent) => {
    e.preventDefault();
    setSavingWd(true);
    try {
      await onSaveWithdrawalAccount({
        country: wdCountry,
        method: wdMethod,
        account: wdAccount,
        holder: wdHolder,
      });
      onChangeSubView('menu');
    } finally {
      setSavingWd(false);
    }
  };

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
    return (
      <div className="space-y-4">
        <section className="rounded-2xl bg-white border border-[#E3E7E0] p-5 sm:p-6 shadow-2xs space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-14 h-14 rounded-2xl bg-[#0D2621] text-white flex items-center justify-center font-display font-semibold text-lg shrink-0">
                HV
              </div>
              <div className="min-w-0">
                <p className="text-base sm:text-lg font-mono-num font-semibold text-[#182420] truncate">
                  {userProfile.phone}
                </p>
                <p className="text-xs sm:text-sm text-[#047857] font-medium">
                  {activeUnitsCount > 0
                    ? `Parc actif · ${activeUnitsCount} unité(s)`
                    : 'Membre Niveau 1'}
                  {isAdmin ? ' · Administrateur' : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#DCE1D8] hover:bg-[#F6F7F4] text-xs font-medium text-[#182420] cursor-pointer shrink-0"
            >
              Déconnexion
            </button>
          </div>

          <div className="py-4 border-y border-[#E3E7E0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-[#52605B]">Solde disponible</p>
              <p className="text-3xl font-mono-num font-semibold text-[#0D2621] mt-0.5 whitespace-nowrap">
                {formatFCFA(userProfile.balance)}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2.5 sm:w-auto">
              <button
                type="button"
                onClick={onOpenDeposit}
                className="min-h-[44px] px-4 hv-primary-btn text-xs font-medium cursor-pointer"
              >
                Dépôt
              </button>
              <button
                type="button"
                onClick={onOpenWithdraw}
                className="min-h-[44px] px-4 hv-amber-btn text-xs font-medium cursor-pointer"
              >
                Retrait
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeHistoryFilter('all');
                  onChangeSubView('history');
                }}
                className="min-h-[44px] px-4 rounded-xl border border-[#DCE1D8] bg-white hover:bg-[#F6F7F4] text-xs font-medium text-[#182420] cursor-pointer"
              >
                Historique
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#F1F3EE]">
            {[
              {
                label: 'À propos de HELIOS VOLTA',
                icon: Info,
                action: () => onChangeSubView('about'),
              },
              {
                label: `Mes unités solaires (${activeUnitsCount})`,
                icon: Package,
                action: onOpenInvestments,
              },
              {
                label: 'Historique des opérations',
                icon: History,
                action: () => {
                  onChangeHistoryFilter('all');
                  onChangeSubView('history');
                },
              },
              {
                label: 'Registre des retraits',
                icon: Wallet,
                action: () => {
                  onChangeHistoryFilter('withdrawal');
                  onChangeSubView('history');
                },
              },
              {
                label: 'Gestion des comptes de retrait',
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
                label: 'Inviter des partenaires',
                icon: Users,
                action: onOpenInvite,
              },
              {
                label: 'Utiliser un code cadeau',
                icon: Gift,
                action: () => {
                  setGiftFeedback(null);
                  onChangeSubView('gift_code');
                },
              },
              {
                label: 'Service client',
                icon: Headphones,
                action: () => onChangeSubView('support'),
              },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.label}
                  type="button"
                  onClick={row.action}
                  className="w-full min-h-[54px] py-3 flex items-center justify-between gap-3 hover:bg-[#F9FAF8] transition-colors text-left cursor-pointer px-1"
                >
                  <span className="flex items-center gap-3.5 text-sm text-[#182420]">
                    <Icon className="w-5 h-5 text-[#047857] shrink-0" />
                    <span>{row.label}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#8A9691] shrink-0" />
                </button>
              );
            })}

            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="w-full min-h-[54px] py-3 flex items-center justify-between gap-3 hover:bg-[#F9FAF8] transition-colors text-left cursor-pointer px-1"
              >
                <span className="flex items-center gap-3.5 text-sm font-semibold text-[#0D2621]">
                  <Shield className="w-5 h-5 text-[#B45309] shrink-0" />
                  <span>Console d’administration</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#0D2621] shrink-0" />
              </button>
            )}
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-[#E3E7E0] p-4 sm:p-5 flex items-center gap-4 shadow-2xs">
          <div className="w-24 h-20 rounded-xl overflow-hidden bg-[#0D2621] shrink-0">
            <ResilientImage
              src={BRAND_IMAGES.showroom}
              alt="Centre des missions HELIOS VOLTA"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1 min-w-0 space-y-1.5">
            <h3 className="text-sm sm:text-base font-semibold font-display text-[#0D2621] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#B45309]" />
              Centre des missions
            </h3>
            <p className="text-xs text-[#52605B]">
              Accomplissez vos paliers de parrainage et réclamez jusqu’à {formatFCFA(15000)}.
            </p>
            <button
              type="button"
              onClick={onOpenMissions}
              className="min-h-[38px] px-4 hv-primary-btn text-xs font-medium cursor-pointer"
            >
              Ouvrir les missions
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-[#E3E7E0] px-4 py-3 flex items-center justify-between shadow-2xs">
        <button
          type="button"
          onClick={() => onChangeSubView('menu')}
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#182420] hover:bg-[#F1F3EE] cursor-pointer"
          aria-label="Retour"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-sm sm:text-base font-semibold font-display text-[#0D2621]">
          {subView === 'history' && 'Historique des opérations'}
          {subView === 'withdrawal_account' && 'Compte de retrait'}
          {subView === 'password' && 'Modifier le mot de passe'}
          {subView === 'about' && 'À propos de HELIOS VOLTA'}
          {subView === 'support' && 'Service client'}
          {subView === 'gift_code' && 'Utiliser un code cadeau'}
        </h2>
        <div className="w-11" />
      </div>

      {subView === 'history' && (
        <section className="rounded-2xl bg-white border border-[#E3E7E0] p-4 sm:p-5 space-y-4 shadow-2xs">
          <div className="flex items-center gap-1.5 p-1 bg-[#F6F7F4] rounded-xl overflow-x-auto">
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
                    ? 'bg-white text-[#0D2621] shadow-2xs'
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
            <div className="divide-y divide-[#F1F3EE]">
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

      {subView === 'withdrawal_account' && (
        <form
          onSubmit={handleSaveWd}
          className="rounded-2xl bg-white border border-[#E3E7E0] p-5 sm:p-6 space-y-4 shadow-2xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374140] mb-1.5">
                Pays
              </label>
              <select
                value={wdCountry}
                onChange={(e) => {
                  const nextCountry = e.target.value;
                  setWdCountry(nextCountry);
                  const found = AUTHORIZED_COUNTRIES.find(
                    (c) => c.country === nextCountry
                  );
                  if (found) setWdMethod(found.methods[0]);
                }}
                className="w-full h-11 px-3 rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] text-xs sm:text-sm text-[#182420]"
              >
                {AUTHORIZED_COUNTRIES.map((c) => (
                  <option key={c.country} value={c.country}>
                    {c.country} ({c.dialCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374140] mb-1.5">
                Opérateur Mobile Money
              </label>
              <select
                value={wdMethod}
                onChange={(e) => setWdMethod(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] text-xs sm:text-sm text-[#182420]"
              >
                {countryMeta.methods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374140] mb-1.5">
                Nom du titulaire
              </label>
              <input
                type="text"
                value={wdHolder}
                onChange={(e) => setWdHolder(e.target.value)}
                placeholder="Nom et prénom"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] text-xs sm:text-sm text-[#182420]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374140] mb-1.5">
                Numéro de compte
              </label>
              <input
                type="text"
                value={wdAccount}
                onChange={(e) => setWdAccount(e.target.value)}
                placeholder="+226 77409899"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] text-xs sm:text-sm font-mono-num text-[#182420]"
                required
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onChangeSubView('menu')}
              className="min-h-[44px] px-5 rounded-xl bg-[#F1F3EE] text-[#182420] text-xs sm:text-sm font-medium cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={savingWd}
              className="min-h-[44px] px-6 hv-primary-btn text-xs sm:text-sm font-semibold cursor-pointer"
            >
              {savingWd ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      )}

      {subView === 'password' && (
        <form
          onSubmit={handleSavePassword}
          className="rounded-2xl bg-white border border-[#E3E7E0] p-5 sm:p-6 space-y-4 shadow-2xs"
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
                className="w-full h-11 px-3.5 rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] text-xs sm:text-sm text-[#182420]"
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
                className="w-full h-11 px-3.5 rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] text-xs sm:text-sm text-[#182420]"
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
        <section className="rounded-2xl bg-white border border-[#E3E7E0] p-4 sm:p-6 space-y-4 shadow-2xs">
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
                Stockage LFP · Onduleurs hybrides &amp; micro-réseaux Afrique de l’Ouest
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
                className="w-full min-h-[56px] rounded-2xl bg-white border border-[#E3E7E0] px-4 py-3 flex items-center justify-between hover:bg-[#F9FAF8] transition-colors shadow-2xs"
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

          <div className="rounded-2xl bg-white border border-[#E3E7E0] p-4 space-y-2 text-xs text-[#52605B] leading-relaxed">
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
            className="rounded-2xl bg-white border border-[#E3E7E0] p-5 sm:p-6 space-y-4 shadow-2xs"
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
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#F6F7F4] border border-[#DCE1D8] focus:border-[#047857] focus:bg-white text-center text-sm font-mono-num tracking-wider text-[#182420] focus:outline-none"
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
