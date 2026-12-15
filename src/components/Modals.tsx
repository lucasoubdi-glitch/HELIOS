import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  HelpCircle,
  RefreshCw,
  RotateCcw,
  Share2,
  Wallet,
  X,
} from 'lucide-react';
import {
  AUTHORIZED_COUNTRIES,
  BRAND_IMAGES,
  PRESET_RECHARGE_AMOUNTS,
  SASPAY_DEPOSIT_COUNTRIES,
  formatFCFA,
  getUnitDailyIncome,
  hasLinkedWithdrawalWallet,
} from '../constants';
import type {
  PlatformSettings,
  SasPayDepositInitResult,
  SasPayDepositVerifyResult,
  SasPayRateInfo,
  SolarUnit,
  UserProfile,
} from '../types';
import { LinkMobileAccountView } from './LinkMobileAccountView';
import { ResilientImage } from './ResilientImage';

interface RechargeModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  settings: PlatformSettings;
  onInitiateAutoDeposit: (payload: {
    amount: number;
    flow: 'softpay' | 'checkout';
    countryIso: string;
    networkCode: string;
    phone: string;
    otp?: string;
    idempotencyKey?: string;
  }) => Promise<SasPayDepositInitResult>;
  onConfirmAutoDepositOtp: (
    txId: string,
    otp: string
  ) => Promise<{ transactionId: string; status: string; message: string; settled: boolean }>;
  onRetryAutoDeposit: (txId: string) => Promise<SasPayDepositInitResult>;
  onVerifyAutoDeposit: (txId: string) => Promise<SasPayDepositVerifyResult>;
  onFetchRates: () => Promise<{ configured: boolean; rates: SasPayRateInfo[] }>;
}

function inferCountryIsoFromUser(profile: UserProfile | null): string {
  const country = (profile?.withdrawalCountry || '').trim();
  if (country) {
    const found = SASPAY_DEPOSIT_COUNTRIES.find((c) => c.country === country);
    if (found) return found.iso;
  }
  const cleanPhone = (profile?.phone || '').replace(/\s+/g, '');
  if (cleanPhone.startsWith('+225')) return 'CI';
  if (cleanPhone.startsWith('+221')) return 'SN';
  if (cleanPhone.startsWith('+229')) return 'BJ';
  if (cleanPhone.startsWith('+228')) return 'TG';
  if (cleanPhone.startsWith('+237')) return 'CM';
  return 'BF';
}

export function RechargeModal({
  isOpen,
  onClose,
  userProfile,
  settings,
  onInitiateAutoDeposit,
  onRetryAutoDeposit,
  onVerifyAutoDeposit,
}: RechargeModalProps) {
  const defaultCountryIso = useMemo(
    () => inferCountryIsoFromUser(userProfile),
    [userProfile]
  );

  const [amount, setAmount] = useState('5000');

  const [pendingPayment, setPendingPayment] = useState<SasPayDepositInitResult | null>(
    null
  );
  const [paymentStatus, setPaymentStatus] = useState<'PENDING' | 'SUCCESS' | 'FAILED'>(
    'PENDING'
  );

  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [attemptKey, setAttemptKey] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setPendingPayment(null);
    setPaymentStatus('PENDING');
    setLoading(false);
    setError(null);
    setInfoMsg(null);
    setAttemptKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sp_${Date.now()}_${Math.random().toString(36).slice(2)}`
    );
  }, [isOpen]);

  // Réinitialiser l'état de chargement et vérifier le statut si l'utilisateur revient en arrière depuis la page de paiement
  useEffect(() => {
    if (!isOpen) return;
    const handlePageShow = () => {
      setLoading(false);
      if (pendingPayment && paymentStatus === 'PENDING') {
        void onVerifyAutoDeposit(pendingPayment.transactionId)
          .then((res) => {
            if (res.status === 'SUCCESS') {
              setPaymentStatus('SUCCESS');
              setInfoMsg('Paiement confirmé et crédité sur votre solde.');
            } else if (res.status === 'FAILED' || res.status === 'CANCELLED') {
              setPaymentStatus('FAILED');
              setError('Le paiement a échoué ou a été annulé.');
            }
          })
          .catch(() => undefined);
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [isOpen, pendingPayment, paymentStatus, onVerifyAutoDeposit]);

  // Sondage automatique toutes les 5s pendant qu'un paiement est PENDING
  useEffect(() => {
    if (!isOpen || !pendingPayment || paymentStatus !== 'PENDING') return;
    const interval = setInterval(() => {
      void onVerifyAutoDeposit(pendingPayment.transactionId)
        .then((res) => {
          if (res.status === 'SUCCESS') {
            setPaymentStatus('SUCCESS');
            setInfoMsg('Paiement confirmé et crédité sur votre solde.');
          } else if (res.status === 'FAILED' || res.status === 'CANCELLED') {
            setPaymentStatus('FAILED');
            setError('Le paiement a échoué ou expiré.');
          }
        })
        .catch(() => undefined);
    }, 5000);
    return () => clearInterval(interval);
  }, [isOpen, pendingPayment, paymentStatus, onVerifyAutoDeposit]);

  if (!isOpen) return null;

  const numericAmount = Number(amount) || 0;

  const tryOpenPaymentPage = (checkoutUrl: string, transactionId: string): boolean => {
    try {
      window.sessionStorage.setItem('hv_pending_deposit_tx', transactionId);
    } catch {
      // Ignorer si sessionStorage est bloqué
    }

    let isEmbedded = false;
    try {
      isEmbedded = window.self !== window.top;
    } catch {
      isEmbedded = true;
    }

    if (!isEmbedded) {
      window.location.assign(checkoutUrl);
      return true;
    }

    try {
      if (window.top) {
        window.top.location.assign(checkoutUrl);
        return true;
      }
    } catch {
      // Aperçu intégré cross-origin : afficher le bouton d'ouverture directe
    }

    return false;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (numericAmount < settings.minDeposit) {
      setError(`Le montant minimum de recharge est de ${formatFCFA(settings.minDeposit)}.`);
      return;
    }

    try {
      setLoading(true);
      const initRes = await onInitiateAutoDeposit({
        amount: numericAmount,
        flow: 'checkout',
        countryIso: defaultCountryIso,
        networkCode: 'checkout',
        phone: (userProfile?.phone || '').trim(),
        idempotencyKey: attemptKey || undefined,
      });

      const resolvedStatus =
        initRes.status === 'SUCCESS'
          ? 'SUCCESS'
          : initRes.status === 'FAILED'
          ? 'FAILED'
          : 'PENDING';

      if (initRes.checkoutUrl && resolvedStatus === 'PENDING') {
        tryOpenPaymentPage(initRes.checkoutUrl, initRes.transactionId);
        setPendingPayment(initRes);
        setPaymentStatus('PENDING');
        setInfoMsg(
          'Paiement en attente. Cliquez ci-dessous pour ouvrir la page de paiement puis vérifiez le statut.'
        );
        return;
      }

      setPendingPayment(initRes);
      setPaymentStatus(resolvedStatus);
      setInfoMsg(
        'Votre demande de paiement est prête. Vérifiez le statut après validation.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la recharge.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleManualVerify = async () => {
    if (!pendingPayment || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await onVerifyAutoDeposit(pendingPayment.transactionId);
      if (res.status === 'SUCCESS') {
        setPaymentStatus('SUCCESS');
        setInfoMsg('Paiement confirmé et crédité sur votre solde.');
      } else if (res.status === 'FAILED' || res.status === 'CANCELLED') {
        setPaymentStatus('FAILED');
        setError('Le paiement n’a pas abouti côté opérateur.');
      } else {
        setInfoMsg('Paiement toujours en attente de confirmation.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de vérifier le statut.');
    } finally {
      setVerifying(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!pendingPayment) return;
    setLoading(true);
    setError(null);
    try {
      const retried = await onRetryAutoDeposit(pendingPayment.transactionId);
      if (retried.checkoutUrl) {
        tryOpenPaymentPage(retried.checkoutUrl, retried.transactionId);
        setPendingPayment(retried);
        setPaymentStatus('PENDING');
        setInfoMsg('Cliquez ci-dessous pour ouvrir la page de paiement.');
        return;
      }
      setPendingPayment(retried);
      setPaymentStatus('PENDING');
      setInfoMsg('Nouvelle tentative initialisée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de relancer le paiement.');
    } finally {
      setLoading(false);
    }
  };

  const rechargeInstructionsBlock = (
    <div className="p-4 rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] space-y-2.5">
      <h4 className="text-xs sm:text-sm font-semibold text-[#0D2621]">
        Instructions de recharge
      </h4>
      <ol className="space-y-1.5 text-xs text-[#52605B] leading-relaxed list-decimal pl-4">
        <li>
          Sélectionnez ou saisissez le montant à recharger (minimum{' '}
          <span className="font-mono-num font-semibold text-[#0D2621]">
            {formatFCFA(settings.minDeposit)}
          </span>
          ).
        </li>
        <li>
          Appuyez sur <strong className="text-[#0D2621]">Payer maintenant</strong> pour
          ouvrir directement la page de paiement.
        </li>
        <li>
          Choisissez votre pays et votre réseau Mobile Money sur la page de paiement,
          puis confirmez l’opération avec votre code secret.
        </li>
        <li>
          Dès la validation opérateur, votre solde HELIOS VOLTA est crédité
          automatiquement.
        </li>
      </ol>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 backdrop-blur-xs overflow-y-auto p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg min-h-screen sm:min-h-0 bg-[#DFEFE6] sm:rounded-3xl shadow-2xl border border-[#C3DFCF] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#EDF7F2] border-b border-[#C3DFCF] px-4 py-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              if (pendingPayment) {
                setPendingPayment(null);
                setError(null);
                setInfoMsg(null);
              } else {
                onClose();
              }
            }}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#182420] hover:bg-[#CEE6D9] cursor-pointer"
            aria-label="Retour"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h3 className="text-base font-semibold font-display text-[#0D2621]">Recharger</h3>
          <div className="w-11" />
        </div>

        <div className="relative h-32 sm:h-36 w-full bg-[#0D2621]">
          <ResilientImage
            src={BRAND_IMAGES.nomad}
            alt="Station solaire HELIOS VOLTA"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0D2621]/90 via-[#0D2621]/55 to-black/25 flex flex-col justify-center px-5 text-white">
            <p className="text-xs font-medium text-[#F59E0B]">Solde du compte</p>
            <p className="text-2xl font-mono-num font-semibold mt-0.5">
              {formatFCFA(userProfile?.balance || 0)}
            </p>
          </div>
        </div>

        {pendingPayment ? (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="p-4 rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#52605B]">Montant</span>
                <span className="font-mono-num text-base font-semibold text-[#0D2621]">
                  {formatFCFA(numericAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#52605B]">Statut du paiement</span>
                <span
                  className={`text-xs font-semibold ${
                    paymentStatus === 'SUCCESS'
                      ? 'text-[#047857]'
                      : paymentStatus === 'FAILED'
                      ? 'text-red-600'
                      : 'text-[#B45309]'
                  }`}
                >
                  {paymentStatus === 'SUCCESS'
                    ? 'CONFIRMÉ'
                    : paymentStatus === 'FAILED'
                    ? 'ÉCHOUÉ'
                    : 'EN ATTENTE'}
                </span>
              </div>
            </div>

            {infoMsg && (
              <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#047857]/25 text-[#0D2621] text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#047857] mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {pendingPayment.checkoutUrl && paymentStatus === 'PENDING' && (
              <a
                href={pendingPayment.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] hv-amber-btn text-sm font-semibold flex items-center justify-center gap-2"
              >
                <span>Ouvrir la page de paiement</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            )}

            {paymentStatus === 'PENDING' && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={handleManualVerify}
                  className="w-full min-h-[46px] hv-primary-btn text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
                >
                  <RefreshCw className={`w-4 h-4 ${verifying ? 'animate-spin' : ''}`} />
                  <span>
                    {verifying ? 'Vérification en cours...' : 'Vérifier le paiement'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPendingPayment(null);
                    setError(null);
                    setInfoMsg(null);
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#EBF6F0] border border-[#B6D7C5] text-xs font-medium text-[#182420] cursor-pointer"
                >
                  Modifier le montant
                </button>
              </div>
            )}

            {paymentStatus === 'FAILED' && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleRetryPayment}
                  className="min-h-[46px] hv-primary-btn text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Réessayer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPendingPayment(null)}
                  className="min-h-[46px] rounded-xl bg-[#EBF6F0] border border-[#B6D7C5] text-xs sm:text-sm font-medium text-[#182420] cursor-pointer"
                >
                  Modifier
                </button>
              </div>
            )}

            {paymentStatus === 'SUCCESS' && (
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[46px] hv-primary-btn text-sm font-semibold cursor-pointer"
              >
                Terminer
              </button>
            )}

            {rechargeInstructionsBlock}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <label className="text-xs sm:text-sm font-semibold text-[#0D2621]">
                  Montant de la recharge
                </label>
                <span className="text-xs text-[#52605B]">
                  Minimum {formatFCFA(settings.minDeposit)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PRESET_RECHARGE_AMOUNTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(String(preset))}
                    className={`min-h-[42px] px-2 rounded-xl border text-xs font-mono-num font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      numericAmount === preset
                        ? 'bg-[#0D2621] text-white border-[#0D2621]'
                        : 'bg-[#EBF6F0] text-[#182420] border-[#B6D7C5] hover:border-[#047857]'
                    }`}
                  >
                    {formatFCFA(preset)}
                  </button>
                ))}
              </div>

              <div className="flex items-center bg-[#EBF6F0] rounded-xl border border-[#B6D7C5] h-12 px-3.5 focus-within:border-[#047857]">
                <span className="text-xs font-semibold text-[#0D2621] pr-3 border-r border-[#C3DFCF] shrink-0">
                  FCFA
                </span>
                <input
                  type="number"
                  min={settings.minDeposit}
                  step={500}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Saisissez le montant"
                  className="w-full pl-3 bg-transparent text-sm font-mono-num font-medium text-[#182420] focus:outline-none"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] hv-primary-btn text-sm font-semibold cursor-pointer disabled:opacity-55"
            >
              {loading
                ? 'Ouverture de la page de paiement...'
                : `Payer maintenant (${formatFCFA(numericAmount)})`}
            </button>

            {rechargeInstructionsBlock}
          </form>
        )}
      </div>
    </div>
  );
}

interface WithdrawModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  withdrawalBlockReason: string | null;
  settings: PlatformSettings;
  onSubmitWithdraw: (amount: number, method: string, phoneOrAccount: string) => Promise<void>;
  onSaveWithdrawalAccount: (data: {
    country: string;
    method: string;
    account: string;
    holder: string;
  }) => Promise<void>;
  onGoToProducts: () => void;
  onGoToTeam: () => void;
  onOpenHistory?: () => void;
}

export function WithdrawModal({
  isOpen,
  onClose,
  userProfile,
  withdrawalBlockReason,
  settings,
  onSubmitWithdraw,
  onSaveWithdrawalAccount,
  onGoToProducts,
  onGoToTeam,
  onOpenHistory,
}: WithdrawModalProps) {
  const defaultCountry =
    AUTHORIZED_COUNTRIES.find((c) => c.country === userProfile?.withdrawalCountry) ||
    AUTHORIZED_COUNTRIES[0];

  const [view, setView] = useState<'withdraw' | 'wallet_list' | 'link_account'>('withdraw');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setView('withdraw');
    setError(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const hasLinkedAccount = hasLinkedWithdrawalWallet(userProfile);
  const linkedAccount = hasLinkedAccount ? userProfile?.withdrawalAccount?.trim() || '' : '';
  const linkedMethod = hasLinkedAccount ? userProfile?.withdrawalMethod?.trim() || '' : '';
  const linkedHolder = hasLinkedAccount ? userProfile?.withdrawalHolder?.trim() || '' : '';

  const numericAmount = Math.max(0, Number(amount) || 0);
  const netReceived = Math.round(numericAmount * 0.85);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (withdrawalBlockReason) {
      setError(withdrawalBlockReason);
      return;
    }
    if (!hasLinkedAccount) {
      setError('Veuillez d’abord sélectionner ou ajouter un portefeuille de retrait.');
      setView('wallet_list');
      return;
    }
    if (numericAmount < settings.minWithdrawal) {
      setError(
        `Le montant minimum de retrait est de ${formatFCFA(settings.minWithdrawal)}.`
      );
      return;
    }
    try {
      setLoading(true);
      await onSubmitWithdraw(numericAmount, linkedMethod, linkedAccount);
      setAmount('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la demande.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/70 backdrop-blur-xs overflow-y-auto p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg min-h-screen sm:min-h-0 bg-[#0A1310] text-white sm:rounded-3xl shadow-2xl border border-[#192F26] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {view === 'link_account' ? (
          <LinkMobileAccountView
            defaultCountry={defaultCountry.country}
            initialMethod={hasLinkedAccount ? linkedMethod : ''}
            initialHolder={hasLinkedAccount ? linkedHolder : ''}
            onBack={() => setView('wallet_list')}
            onSave={async (data) => {
              await onSaveWithdrawalAccount(data);
              setView('withdraw');
              setError(null);
            }}
          />
        ) : view === 'wallet_list' ? (
          <div className="min-h-[420px] flex flex-col">
            <div className="bg-[#101D18] border-b border-[#1D322A] px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setView('withdraw')}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
                aria-label="Retour"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h3 className="text-base sm:text-lg font-semibold font-display text-white">
                Liste des portefeuilles de retrait
              </h3>
              <div className="w-11" />
            </div>

            <div className="p-5 sm:p-6 space-y-6">
              {hasLinkedAccount ? (
                <button
                  type="button"
                  onClick={() => setView('withdraw')}
                  className="w-full rounded-xl bg-[#162721] border border-[#10B981]/60 p-4 flex items-center justify-between gap-3 text-left hover:bg-[#1A3028] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CreditCard className="w-5 h-5 text-[#10B981] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {linkedMethod}
                      </p>
                      <p className="text-xs font-mono-num text-white/75 truncate">
                        {linkedAccount}
                        {linkedHolder ? ` · ${linkedHolder}` : ''}
                      </p>
                    </div>
                  </div>
                  <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
                </button>
              ) : (
                <div className="h-12 rounded-xl bg-[#162721] border border-[#1F372D] px-4 flex items-center text-xs text-white/45">
                  Aucun portefeuille enregistré
                </div>
              )}

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setView('link_account')}
                  className="w-3/4 max-w-xs min-h-[48px] rounded-xl bg-gradient-to-r from-[#047857] to-[#10B981] hover:opacity-95 text-white text-sm sm:text-base font-semibold shadow-lg cursor-pointer"
                >
                  {hasLinkedAccount ? 'Modifier le portefeuille' : 'Ajouter'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Barre supérieure Retrait */}
            <div className="bg-[#101D18] border-b border-[#1D322A] px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
                aria-label="Retour"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h3 className="text-base sm:text-lg font-semibold font-display text-white">
                Retrait
              </h3>
              <button
                type="button"
                onClick={() => {
                  if (onOpenHistory) {
                    onClose();
                    onOpenHistory();
                  } else {
                    setView('wallet_list');
                  }
                }}
                aria-label="Historique des retraits"
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
              >
                <FileText className="w-5 h-5" />
              </button>
            </div>

            {/* En-tête Solde */}
            <div className="bg-[#14251E] border-b border-[#1D322A] px-5 py-5 flex items-center gap-4">
              <Wallet className="w-11 h-11 text-white stroke-[1.75] shrink-0" />
              <div className="min-w-0">
                <p className="text-2xl sm:text-3xl font-mono-num font-semibold text-white">
                  {formatFCFA(userProfile?.balance || 0)}
                </p>
                <p className="text-xs text-white/65 mt-0.5">Solde</p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-6">
              {withdrawalBlockReason && (
                <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-100 text-xs space-y-2.5">
                  <p className="leading-relaxed">{withdrawalBlockReason}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onGoToProducts();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#10B981] text-[#05140E] text-xs font-semibold cursor-pointer"
                    >
                      Voir le catalogue
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onGoToTeam();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/25 text-white text-xs font-medium cursor-pointer"
                    >
                      Inviter un partenaire
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/40 text-red-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Sélecteur portefeuille de retrait */}
              <div className="space-y-2.5">
                <label className="block text-sm sm:text-base font-medium text-white">
                  Veuillez sélectionner votre portefeuille de retrait
                </label>

                <button
                  type="button"
                  onClick={() => setView('wallet_list')}
                  className="w-full min-h-[52px] px-4 rounded-xl border border-white/25 bg-[#101D18] hover:border-[#10B981] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CreditCard className="w-5 h-5 text-white/85 shrink-0" />
                    {hasLinkedAccount ? (
                      <span className="text-sm font-mono-num font-medium text-white truncate">
                        {linkedMethod} · {linkedAccount}
                      </span>
                    ) : (
                      <span className="text-sm font-mono-num tracking-widest text-white/55 truncate">
                        ---- - -----------
                      </span>
                    )}
                  </div>
                  <ChevronRight className="w-5 h-5 text-white/65 shrink-0" />
                </button>
              </div>

              {/* Montant */}
              <div className="space-y-2.5">
                <label className="block text-sm sm:text-base font-medium text-white">
                  Montant
                </label>

                <div className="flex items-baseline gap-3 border-b border-white/30 focus-within:border-[#10B981] pb-2.5">
                  <span className="text-xl sm:text-2xl font-mono-num font-semibold text-white shrink-0">
                    FCFA
                  </span>
                  <input
                    type="number"
                    min={settings.minWithdrawal}
                    step={100}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Saisissez le montant du retrait"
                    className="w-full bg-transparent text-base sm:text-lg font-mono-num text-white placeholder:text-white/40 focus:outline-none"
                    required
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-white/60 pt-0.5">
                  <span className="font-mono-num">
                    Montant reçu : {formatFCFA(netReceived)}
                  </span>
                  <span className="font-mono-num">Taux de frais : 15%</span>
                </div>
              </div>

              {/* Bouton Confirmer centré */}
              <div className="pt-1 flex justify-center">
                <button
                  type="submit"
                  disabled={loading || Boolean(withdrawalBlockReason)}
                  className="w-4/5 max-w-xs min-h-[48px] rounded-xl bg-gradient-to-r from-[#047857] to-[#10B981] hover:opacity-95 text-white text-sm sm:text-base font-semibold shadow-lg cursor-pointer disabled:opacity-50"
                >
                  {loading ? 'Traitement...' : 'Confirmer'}
                </button>
              </div>

              {/* 4 instructions numérotées */}
              <div className="space-y-2.5 pt-1 text-xs text-white/75 leading-relaxed">
                <p>
                  1. Le montant minimum de retrait est de{' '}
                  {formatFCFA(settings.minWithdrawal)}.
                </p>
                <p>
                  2. Des frais de retrait correspondant à 15 % du montant retiré
                  s’appliquent.
                </p>
                <p>
                  3. Vous pouvez demander un retrait à tout moment. Les fonds sont
                  crédités dans un délai de 4 à 24 heures.
                </p>
                <p>
                  4. Afin de protéger les intérêts de la plateforme et de ses membres,
                  vous devez posséder au moins une unité solaire active pour pouvoir
                  effectuer un retrait.
                </p>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

interface PurchaseUnitModalProps {
  isOpen: boolean;
  onClose: () => void;
  unit: SolarUnit | null;
  userProfile: UserProfile | null;
  allowMultipleSameVip: boolean;
  activeOwnedCountForSelected: number;
  onConfirmInvest: (unit: SolarUnit, quantity: number) => Promise<void>;
  onOpenDeposit: () => void;
}

export function PurchaseUnitModal({
  isOpen,
  onClose,
  unit,
  userProfile,
  allowMultipleSameVip,
  activeOwnedCountForSelected,
  onConfirmInvest,
  onOpenDeposit,
}: PurchaseUnitModalProps) {
  const selected = unit;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [selected?.id, isOpen]);

  if (!isOpen || !selected) return null;

  const balance = userProfile?.balance || 0;
  const totalCost = selected.minInvestment;
  const totalDaily = getUnitDailyIncome(selected);
  const durationDays = selected.durationDays || 90;
  const totalCycleReturn = totalDaily * durationDays;
  const insufficient = totalCost > balance;
  const blockedDuplicate = !allowMultipleSameVip && activeOwnedCountForSelected > 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (blockedDuplicate) {
      setError(`Vous possédez déjà un contrat ${selected.title} actif.`);
      return;
    }
    if (insufficient) {
      setError('Solde insuffisant pour activer cette unité solaire.');
      return;
    }
    try {
      setLoading(true);
      await onConfirmInvest(selected, 1);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'activation.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[360px] rounded-2xl overflow-hidden shadow-2xl border border-[#047857]/40 bg-[#13211D]"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit}>
          {/* Compact Showcase Stage */}
          <div className="px-4 pt-3.5 pb-4 text-center bg-gradient-to-b from-[#172823] to-[#111E1A]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold tracking-[0.16em] text-[#FCD34D]">
                HELIOS VOLTA · UNITÉ SOLAIRE
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="w-8 h-8 -mr-1 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/85 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-center my-1">
              <div className="w-28 h-20 rounded-xl overflow-hidden bg-[#0D2621] ring-1 ring-white/15 shadow-md">
                <ResilientImage
                  src={selected.imageUrl}
                  alt={selected.title}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <h3 className="text-lg font-semibold font-display text-white mt-2 tracking-tight truncate">
              {selected.title}
            </h3>
            <p className="text-[11px] text-white/70 mt-0.5">
              Solde :{' '}
              <span className="font-mono-num font-semibold text-[#6EE7B7]">
                {formatFCFA(balance)}
              </span>
            </p>
          </div>

          {/* Compact Emerald Action Panel */}
          <div className="px-4 pt-3.5 pb-4 text-center text-white bg-gradient-to-b from-[#047857] to-[#064E3B] space-y-3">
            <div className="text-center">
              <p className="text-xl font-mono-num font-bold text-[#FCD34D] leading-tight">
                {formatFCFA(totalCost)}
              </p>
              <p className="text-[11px] text-white/85 mt-0.5">
                Gains versés toutes les 24h
              </p>
            </div>

            {/* 3-Column Tabular KPI Strip */}
            <div className="grid grid-cols-3 gap-2 py-2 border-y border-white/15">
              <div>
                <p className="text-base font-mono-num font-bold text-white">
                  {durationDays}
                </p>
                <p className="text-[11px] text-white/80">Jours</p>
              </div>
              <div>
                <p className="text-base font-mono-num font-bold text-white">
                  {totalDaily.toLocaleString('en-US')}
                </p>
                <p className="text-[11px] text-white/80">Quotidien</p>
              </div>
              <div>
                <p className="text-base font-mono-num font-bold text-[#FCD34D]">
                  {totalCycleReturn.toLocaleString('en-US')}
                </p>
                <p className="text-[11px] text-white/80">Total</p>
              </div>
            </div>

            {error && (
              <div className="p-2 rounded-xl bg-red-950/60 border border-red-300/40 text-red-100 text-[11px] flex items-center justify-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-300" />
                <span>{error}</span>
              </div>
            )}

            {insufficient && (
              <p className="text-[11px] font-medium text-[#FDE68A]">
                Solde insuffisant : il manque {formatFCFA(totalCost - balance)}.
              </p>
            )}

            {/* Side-by-side Annuler / Confirmer Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-full bg-[#091C18] hover:bg-[#0D2621] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                Annuler
              </button>

              {insufficient ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDeposit();
                  }}
                  className="min-h-[44px] rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0D2621] text-xs sm:text-sm font-semibold shadow-md transition-colors cursor-pointer"
                >
                  Recharger
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={loading || blockedDuplicate}
                  className="min-h-[44px] rounded-full bg-white hover:bg-[#E6F4EC] text-[#064E3B] text-xs sm:text-sm font-semibold shadow-md transition-colors cursor-pointer disabled:opacity-55"
                >
                  {loading ? 'Activation...' : 'Confirmer'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function QuickHelpModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#EBF6F0] rounded-3xl p-6 space-y-4 shadow-2xl border border-[#C3DFCF]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-[#047857]" />
            <h3 className="text-base font-semibold font-display text-[#0D2621]">
              Guide HELIOS VOLTA
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full hover:bg-[#CEE6D9] flex items-center justify-center cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 text-xs sm:text-sm text-[#374140] leading-relaxed">
          <p>
            <strong className="text-[#0D2621]">1. Rechargez votre solde :</strong>{' '}
            utilisez Orange Money, Moov Money ou Wave pour approvisionner votre compte dès{' '}
            {formatFCFA(4000)}.
          </p>
          <p>
            <strong className="text-[#0D2621]">2. Activez une unité solaire :</strong>{' '}
            choisissez l’unité adaptée à votre budget et percevez vos revenus toutes les 24h
            pendant 90 jours.
          </p>
          <p>
            <strong className="text-[#0D2621]">3. Pointage &amp; Parrainage :</strong>{' '}
            validez votre pointage quotidien (+{formatFCFA(30)}/jour) et invitez vos partenaires
            pour recevoir 30 %, 2 % et 1 % sur 3 niveaux.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] hv-primary-btn text-xs sm:text-sm font-semibold cursor-pointer"
        >
          Compris
        </button>
      </div>
    </div>
  );
}

export function InviteModal({
  isOpen,
  onClose,
  userProfile,
  settings,
  onCopied,
}: {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  settings: PlatformSettings;
  onCopied: (msg: string) => void;
}) {
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | null>(null);

  if (!isOpen || !userProfile) return null;

  const code = userProfile.referralCode || 'HV-215980';
  const inviteLink = `${window.location.origin}/?code=${encodeURIComponent(code)}`;

  const copyValue = (text: string, which: 'code' | 'link', label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(which);
    onCopied(label);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#EBF6F0] rounded-3xl p-6 space-y-5 shadow-2xl border border-[#C3DFCF]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-5 h-5 text-[#047857]" />
            <h3 className="text-base font-semibold font-display text-[#0D2621]">
              Inviter des partenaires
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full hover:bg-[#CEE6D9] flex items-center justify-center cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#52605B] leading-relaxed">
          Percevez instantanément{' '}
          <strong className="text-[#0D2621]">{settings.referralRate} %</strong> sur les
          activations de niveau 1, <strong className="text-[#0D2621]">2 %</strong> au
          niveau 2 et <strong className="text-[#0D2621]">1 %</strong> au niveau 3.
        </p>

        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-[#D6EBE0] border border-[#C3DFCF] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-[#52605B]">Code d’invitation</p>
              <p className="font-mono-num text-base font-semibold text-[#0D2621] truncate">
                {code}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyValue(code, 'code', 'Code d’invitation copié !')}
              className="min-h-[40px] px-4 rounded-xl bg-[#0D2621] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {copiedKey === 'code' ? (
                <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>{copiedKey === 'code' ? 'Copié' : 'Copier'}</span>
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-[#D6EBE0] border border-[#C3DFCF] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-[#52605B]">Lien de parrainage</p>
              <p className="font-mono-num text-xs text-[#182420] truncate">{inviteLink}</p>
            </div>
            <button
              type="button"
              onClick={() => copyValue(inviteLink, 'link', 'Lien d’invitation copié !')}
              className="min-h-[40px] px-4 rounded-xl hv-primary-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {copiedKey === 'link' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>{copiedKey === 'link' ? 'Copié' : 'Copier'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
