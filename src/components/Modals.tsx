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
  DAILY_CHECKIN_REWARD,
  DEFAULT_DEPOSIT_PAYMENT_URL,
  DEFAULT_SENEGAL_DEPOSIT_PAYMENT_URL,
  PRESET_RECHARGE_AMOUNTS,
  SASPAY_DEPOSIT_COUNTRIES,
  WITHDRAWAL_FEE_RATE,
  formatFCFA,
  formatShortDate,
  getUnitDailyIncome,
  hasLinkedWithdrawalWallet,
  sanitizeExternalUrl,
} from '../constants';
import { fetchUserDeposits, fetchUserWithdrawals } from '../lib/heliosApi';
import {
  formatOperationDate,
  formatOperationTime,
  getDepositStatusDisplay,
  getWithdrawalStatusDisplay,
} from '../lib/historyUtils';
import type {
  PlatformSettings,
  SasPayDepositInitResult,
  SasPayDepositVerifyResult,
  SasPayRateInfo,
  SolarUnit,
  TransactionRecord,
  UserProfile,
} from '../types';
import { LinkMobileAccountView } from './LinkMobileAccountView';
import { ResilientImage } from './ResilientImage';

interface RechargeModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  transactions?: TransactionRecord[];
  settings: PlatformSettings;
  onSubmitDeposit: (
    amount: number,
    method: string,
    phoneOrAccount: string,
    instantCredit: boolean
  ) => Promise<string | void>;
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
  transactions,
  settings,
  onSubmitDeposit,
  onInitiateAutoDeposit,
  onRetryAutoDeposit,
  onVerifyAutoDeposit,
}: RechargeModalProps) {
  const defaultCountryIso = useMemo(
    () => inferCountryIsoFromUser(userProfile),
    [userProfile]
  );

  const [amount, setAmount] = useState('5000');
  const [selectedChannel, setSelectedChannel] = useState<'channel1' | 'channel2'>(
    defaultCountryIso === 'SN' ? 'channel2' : 'channel1'
  );
  const [showHistory, setShowHistory] = useState(false);
  const [depositHistory, setDepositHistory] = useState<TransactionRecord[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [pendingPayment, setPendingPayment] = useState<SasPayDepositInitResult | null>(
    null
  );
  const [pendingLinkPayment, setPendingLinkPayment] = useState<{
    txId: string;
    amount: number;
    checkoutUrl: string;
    channelLabel: string;
    providerLabel: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'PENDING' | 'SUCCESS' | 'FAILED'>(
    'PENDING'
  );

  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [attemptKey, setAttemptKey] = useState<string>('');

  const fallbackDeposits = useMemo(
    () =>
      (transactions || []).filter(
        (tx) =>
          Boolean(userProfile?.uid) &&
          tx.type === 'deposit' &&
          tx.userId === userProfile?.uid
      ),
    [transactions, userProfile?.uid]
  );

  const loadDepositHistory = async (uid: string) => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const rows = await fetchUserDeposits(uid);
      setDepositHistory(rows);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Impossible de charger l’historique des dépôts.'
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    setDepositHistory(null);
    setHistoryError(null);
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedChannel(defaultCountryIso === 'SN' ? 'channel2' : 'channel1');
    setShowHistory(false);
    setDepositHistory(null);
    setHistoryError(null);
    setPendingPayment(null);
    setPendingLinkPayment(null);
    setCopiedLink(false);
    setPaymentStatus('PENDING');
    setLoading(false);
    setError(null);
    setInfoMsg(null);
    setAttemptKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sp_${Date.now()}_${Math.random().toString(36).slice(2)}`
    );
  }, [isOpen, defaultCountryIso]);

  useEffect(() => {
    if (!isOpen || !showHistory || !userProfile?.uid) return;
    void loadDepositHistory(userProfile.uid);
  }, [isOpen, showHistory, userProfile?.uid, transactions]);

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

  const channel1PaymentUrl =
    sanitizeExternalUrl(settings.depositPaymentUrl) || DEFAULT_DEPOSIT_PAYMENT_URL;
  const channel2PaymentUrl =
    sanitizeExternalUrl(settings.senegalDepositPaymentUrl) ||
    DEFAULT_SENEGAL_DEPOSIT_PAYMENT_URL;
  const activePaymentUrl =
    selectedChannel === 'channel2' ? channel2PaymentUrl : channel1PaymentUrl;
  const activeChannelLabel =
    selectedChannel === 'channel2'
      ? 'Chaîne 2 · Sénégal (Wave)'
      : 'Chaîne 1 · Autres pays';
  const activeProviderLabel =
    selectedChannel === 'channel2' ? 'Wave Sénégal' : 'AlphaPay';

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
      if (activePaymentUrl) {
        const methodText =
          selectedChannel === 'channel2'
            ? 'Chaîne 2 · Wave Sénégal (Payliv)'
            : 'Chaîne 1 · AlphaPay';
        const txId = await onSubmitDeposit(
          numericAmount,
          methodText,
          (userProfile?.phone || '').trim(),
          false
        );
        const resolvedTxId = typeof txId === 'string' ? txId : `dep_${Date.now()}`;
        setPendingLinkPayment({
          txId: resolvedTxId,
          amount: numericAmount,
          checkoutUrl: activePaymentUrl,
          channelLabel: activeChannelLabel,
          providerLabel: activeProviderLabel,
        });
        tryOpenPaymentPage(activePaymentUrl, resolvedTxId);
        return;
      }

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

  const handleCopyPaymentLink = async () => {
    const urlToCopy = pendingLinkPayment?.checkoutUrl || activePaymentUrl;
    if (!urlToCopy) return;
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignorer si clipboard indisponible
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
    <div className="p-4 rounded-2xl bg-[#14251C] border border-[#263A30] space-y-2.5">
      <h4 className="text-xs sm:text-sm font-semibold text-white">
        Instructions de recharge
      </h4>
      <ol className="space-y-1.5 text-xs text-[#B5C5BC] leading-relaxed list-decimal pl-4">
        <li>
          Sélectionnez ou saisissez le montant à recharger (minimum{' '}
          <span className="font-mono-num font-semibold text-white">
            {formatFCFA(settings.minDeposit)}
          </span>
          ).
        </li>
        <li>
          Choisissez votre chaîne : <strong className="text-white">Chaîne 1</strong> (autres pays) ou{' '}
          <strong className="text-white">Chaîne 2</strong> (Sénégal · Wave), puis appuyez sur{' '}
          <strong className="text-white">Payer maintenant</strong>.
        </li>
        <li>
          Finalisez votre paiement sur la page sécurisée ouverte pour le montant
          sélectionné.
        </li>
        <li>
          Dès validation du paiement, votre solde HELIOS est crédité.
        </li>
      </ol>
    </div>
  );

  const visibleDeposits = (depositHistory ?? fallbackDeposits).filter(
    (tx) =>
      Boolean(userProfile?.uid) &&
      tx.type === 'deposit' &&
      tx.userId === userProfile?.uid
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/75 backdrop-blur-xs overflow-y-auto p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg min-h-screen sm:min-h-0 bg-[#080F0C] sm:bg-[#101C16] text-white sm:rounded-3xl shadow-2xl border border-[#263A30] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#101C16] border-b border-[#263A30] px-4 py-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              if (showHistory) {
                setShowHistory(false);
              } else if (pendingLinkPayment) {
                setPendingLinkPayment(null);
                setError(null);
                setInfoMsg(null);
              } else if (pendingPayment) {
                setPendingPayment(null);
                setError(null);
                setInfoMsg(null);
              } else {
                onClose();
              }
            }}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-white hover:bg-[#14251C] cursor-pointer"
            aria-label="Retour"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h3 className="text-base font-semibold font-display text-white">
            {showHistory ? 'Historique des dépôts' : 'Recharger'}
          </h3>
          {showHistory ? (
            <div className="w-11" />
          ) : (
            <button
              type="button"
              onClick={() => setShowHistory(true)}
              aria-label="Historique des dépôts"
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-white hover:bg-[#14251C] cursor-pointer"
            >
              <FileText className="w-5 h-5" />
            </button>
          )}
        </div>

        {showHistory ? (
          <div className="p-4 sm:p-6 space-y-3 max-h-[82vh] overflow-y-auto">
            {historyError && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/40 text-red-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{historyError}</span>
              </div>
            )}

            {historyLoading && visibleDeposits.length === 0 ? (
              <div className="rounded-2xl bg-[#14251C] border border-[#263A30] py-12 px-4 text-center text-xs sm:text-sm text-[#B5C5BC]">
                Chargement de l’historique des dépôts...
              </div>
            ) : visibleDeposits.length === 0 ? (
              <div className="rounded-2xl bg-[#14251C] border border-[#263A30] py-12 px-4 text-center text-xs sm:text-sm text-[#B5C5BC]">
                Aucun dépôt enregistré pour le moment.
              </div>
            ) : (
              <div className="space-y-3">
                {visibleDeposits.map((tx) => {
                  const statusInfo = getDepositStatusDisplay(tx);
                  const statusClass =
                    statusInfo.key === 'confirmed'
                      ? 'bg-[#079B70]/20 text-[#34D399] border-[#10B981]/35'
                      : statusInfo.key === 'failed'
                      ? 'bg-red-500/15 text-red-300 border-red-400/35'
                      : 'bg-amber-500/15 text-[#FCD34D] border-amber-400/35';

                  return (
                    <div
                      key={tx.id}
                      className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-mono-num text-base font-semibold text-white">
                            {formatFCFA(tx.amount)}
                          </p>
                          <p className="text-xs text-[#B5C5BC] mt-0.5 truncate">
                            {tx.method || 'Mobile Money'}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 ${statusClass}`}
                        >
                          {statusInfo.label}
                        </span>
                      </div>

                      <div className="pt-2 border-t border-[#263A30] flex flex-wrap items-center justify-between gap-2 text-xs text-[#B5C5BC]">
                        <span className="font-mono-num truncate">
                          Réf : {tx.reference || tx.id}
                        </span>
                        <span className="font-mono-num shrink-0">
                          {formatOperationDate(tx.createdAt)} ·{' '}
                          {formatOperationTime(tx.createdAt)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="relative h-32 sm:h-36 w-full bg-[#101C16]">
              <ResilientImage
                src={BRAND_IMAGES.nomad}
                alt="Station solaire HELIOS"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#080F0C]/90 via-[#101C16]/65 to-[#080F0C]/35 flex flex-col justify-center px-5 text-white">
                <p className="text-xs font-medium text-[#10B981]">Solde du compte</p>
                <p className="text-2xl font-mono-num font-semibold mt-0.5 text-white">
                  {formatFCFA(userProfile?.balance || 0)}
                </p>
              </div>
            </div>

            {pendingLinkPayment ? (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="p-4 rounded-2xl bg-[#14251C] border border-[#263A30] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#B5C5BC]">Montant du dépôt</span>
                <span className="font-mono-num text-base font-semibold text-white">
                  {formatFCFA(pendingLinkPayment.amount)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#B5C5BC]">Chaîne choisie</span>
                <span className="text-xs font-semibold text-[#10B981]">
                  {pendingLinkPayment.channelLabel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#B5C5BC]">Statut</span>
                <span className="text-xs font-semibold text-[#FCD34D]">EN ATTENTE</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#079B70]/15 border border-[#10B981]/35 text-white text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#10B981] mt-0.5" />
              <span>
                Votre demande de dépôt est enregistrée. Ouvrez la page {pendingLinkPayment.providerLabel} ci-dessous pour finaliser le paiement du montant indiqué.
              </span>
            </div>

            <a
              href={pendingLinkPayment.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[48px] hv-amber-btn text-sm font-semibold flex items-center justify-center gap-2"
            >
              <span>Ouvrir la page de paiement ({pendingLinkPayment.providerLabel})</span>
              <ExternalLink className="w-4 h-4" />
            </a>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleCopyPaymentLink}
                className="min-h-[42px] rounded-xl bg-[#14251C] border border-[#263A30] hover:border-[#10B981] text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-[#10B981]" />
                <span>{copiedLink ? 'Lien copié !' : 'Copier le lien'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowHistory(true)}
                className="min-h-[42px] rounded-xl bg-[#14251C] border border-[#263A30] hover:border-[#10B981] text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#10B981]" />
                <span>Mes dépôts</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] hv-primary-btn text-sm font-semibold cursor-pointer"
            >
              Terminer
            </button>
          </div>
            ) : pendingPayment ? (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="p-4 rounded-2xl bg-[#14251C] border border-[#263A30] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#B5C5BC]">Montant</span>
                <span className="font-mono-num text-base font-semibold text-white">
                  {formatFCFA(numericAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#B5C5BC]">Statut du paiement</span>
                <span
                  className={`text-xs font-semibold ${
                    paymentStatus === 'SUCCESS'
                      ? 'text-[#34D399]'
                      : paymentStatus === 'FAILED'
                      ? 'text-red-300'
                      : 'text-[#FCD34D]'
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
              <div className="p-3 rounded-xl bg-[#079B70]/15 border border-[#10B981]/35 text-white text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#10B981] mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/40 text-red-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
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
                  className="w-full min-h-[44px] rounded-xl bg-[#14251C] border border-[#263A30] hover:border-[#10B981] text-xs font-medium text-white cursor-pointer"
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
                  className="min-h-[46px] rounded-xl bg-[#14251C] border border-[#263A30] hover:border-[#10B981] text-xs sm:text-sm font-medium text-white cursor-pointer"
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
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/40 text-red-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <label className="text-xs sm:text-sm font-semibold text-white">
                  Montant de la recharge
                </label>
                <span className="text-xs text-[#B5C5BC]">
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
                        ? 'bg-[#079B70] text-white border-[#10B981]'
                        : 'bg-[#14251C] text-[#B5C5BC] border-[#263A30] hover:border-[#10B981] hover:text-white'
                    }`}
                  >
                    {formatFCFA(preset)}
                  </button>
                ))}
              </div>

              <div className="flex items-center bg-[#14251C] rounded-xl border border-[#263A30] h-12 px-3.5 focus-within:border-[#10B981]">
                <span className="text-xs font-semibold text-[#10B981] pr-3 border-r border-[#263A30] shrink-0">
                  FCFA
                </span>
                <input
                  type="number"
                  min={settings.minDeposit}
                  step={500}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Saisissez le montant"
                  className="w-full pl-3 bg-transparent text-sm font-mono-num font-medium text-white placeholder:text-[#B5C5BC]/50 focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs sm:text-sm font-semibold text-white">
                Chaîne de paiement
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedChannel('channel1')}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    selectedChannel === 'channel1'
                      ? 'bg-[#079B70]/20 border-[#10B981] text-white'
                      : 'bg-[#14251C] border-[#263A30] text-[#B5C5BC] hover:border-[#10B981]/60 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">Chaîne 1</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#101C16] border border-[#263A30] text-[#34D399]">
                      Autres pays
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B5C5BC] mt-1">
                    Burkina, Côte d’Ivoire, Bénin, Togo, Cameroun
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedChannel('channel2')}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    selectedChannel === 'channel2'
                      ? 'bg-[#079B70]/20 border-[#10B981] text-white'
                      : 'bg-[#14251C] border-[#263A30] text-[#B5C5BC] hover:border-[#10B981]/60 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">Chaîne 2</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#101C16] border border-[#263A30] text-[#FCD34D]">
                      Wave Sénégal
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B5C5BC] mt-1">
                    Dépôt Wave pour le Sénégal
                  </p>
                </button>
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
          </>
        )}
      </div>
    </div>
  );
}

interface WithdrawModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  transactions?: TransactionRecord[];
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
}

export function WithdrawModal({
  isOpen,
  onClose,
  userProfile,
  transactions,
  withdrawalBlockReason,
  settings,
  onSubmitWithdraw,
  onSaveWithdrawalAccount,
  onGoToProducts,
  onGoToTeam,
}: WithdrawModalProps) {
  const defaultCountry =
    AUTHORIZED_COUNTRIES.find((c) => c.country === userProfile?.withdrawalCountry) ||
    AUTHORIZED_COUNTRIES[0];

  const [view, setView] = useState<'withdraw' | 'wallet_list' | 'link_account' | 'history'>(
    'withdraw'
  );
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [withdrawalHistory, setWithdrawalHistory] = useState<TransactionRecord[] | null>(
    null
  );
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const fallbackWithdrawals = useMemo(
    () =>
      (transactions || []).filter(
        (tx) =>
          Boolean(userProfile?.uid) &&
          tx.type === 'withdrawal' &&
          tx.userId === userProfile?.uid
      ),
    [transactions, userProfile?.uid]
  );

  const loadWithdrawalHistory = async (uid: string) => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const rows = await fetchUserWithdrawals(uid);
      setWithdrawalHistory(rows);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Impossible de charger l’historique des retraits.'
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    setWithdrawalHistory(null);
    setHistoryError(null);
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!isOpen) return;
    setView('withdraw');
    setWithdrawalHistory(null);
    setError(null);
    setHistoryError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || view !== 'history' || !userProfile?.uid) return;
    void loadWithdrawalHistory(userProfile.uid);
  }, [isOpen, view, userProfile?.uid, transactions]);

  if (!isOpen) return null;

  const visibleWithdrawals = (withdrawalHistory ?? fallbackWithdrawals).filter(
    (tx) =>
      Boolean(userProfile?.uid) &&
      tx.type === 'withdrawal' &&
      tx.userId === userProfile?.uid
  );

  const hasLinkedAccount = hasLinkedWithdrawalWallet(userProfile);
  const linkedAccount = hasLinkedAccount ? userProfile?.withdrawalAccount?.trim() || '' : '';
  const linkedMethod = hasLinkedAccount ? userProfile?.withdrawalMethod?.trim() || '' : '';
  const linkedHolder = hasLinkedAccount ? userProfile?.withdrawalHolder?.trim() || '' : '';

  const numericAmount = Math.max(0, Number(amount) || 0);
  const netReceived = Math.round(numericAmount * (1 - WITHDRAWAL_FEE_RATE));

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
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/75 backdrop-blur-xs overflow-y-auto p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg min-h-screen sm:min-h-0 bg-[#080F0C] sm:bg-[#101C16] text-white sm:rounded-3xl shadow-2xl border border-[#263A30] overflow-hidden"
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
            <div className="bg-[#101C16] border-b border-[#263A30] px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setView('withdraw')}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#14251C] flex items-center justify-center text-white cursor-pointer"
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
                  className="w-full rounded-xl bg-[#14251C] border border-[#10B981]/60 p-4 flex items-center justify-between gap-3 text-left hover:bg-[#192D22] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CreditCard className="w-5 h-5 text-[#10B981] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {linkedMethod}
                      </p>
                      <p className="text-xs font-mono-num text-[#B5C5BC] truncate">
                        {linkedAccount}
                        {linkedHolder ? ` · ${linkedHolder}` : ''}
                      </p>
                    </div>
                  </div>
                  <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />
                </button>
              ) : (
                <div className="h-12 rounded-xl bg-[#14251C] border border-[#263A30] px-4 flex items-center text-xs text-[#B5C5BC]">
                  Aucun portefeuille enregistré
                </div>
              )}

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setView('link_account')}
                  className="w-3/4 max-w-xs min-h-[48px] rounded-xl bg-gradient-to-r from-[#079B70] to-[#10B981] hover:opacity-95 text-white text-sm sm:text-base font-semibold shadow-lg cursor-pointer"
                >
                  {hasLinkedAccount ? 'Modifier le portefeuille' : 'Ajouter'}
                </button>
              </div>
            </div>
          </div>
        ) : view === 'history' ? (
          <div className="min-h-[420px] flex flex-col">
            <div className="bg-[#101C16] border-b border-[#263A30] px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setView('withdraw')}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#14251C] flex items-center justify-center text-white cursor-pointer"
                aria-label="Retour"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h3 className="text-base sm:text-lg font-semibold font-display text-white">
                Historique des retraits
              </h3>
              <div className="w-11" />
            </div>

            <div className="p-4 sm:p-5 space-y-3 max-h-[78vh] overflow-y-auto">
              {historyError && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/40 text-red-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{historyError}</span>
                </div>
              )}

              {historyLoading && visibleWithdrawals.length === 0 ? (
                <div className="rounded-xl bg-[#14251C] border border-[#263A30] py-12 px-4 text-center text-xs sm:text-sm text-[#B5C5BC]">
                  Chargement de l’historique des retraits...
                </div>
              ) : visibleWithdrawals.length === 0 ? (
                <div className="rounded-xl bg-[#14251C] border border-[#263A30] py-12 px-4 text-center text-xs sm:text-sm text-[#B5C5BC]">
                  Aucune demande de retrait enregistrée pour le moment.
                </div>
              ) : (
                visibleWithdrawals.map((tx) => {
                  const netAmount =
                    tx.netAmount != null && tx.netAmount > 0 && tx.netAmount <= tx.amount
                      ? Math.round(tx.netAmount)
                      : Math.round(tx.amount * (1 - WITHDRAWAL_FEE_RATE));
                  const feeAmount = Math.max(0, Math.round(tx.amount - netAmount));
                  const statusInfo = getWithdrawalStatusDisplay(tx);
                  const statusClass =
                    statusInfo.key === 'paid'
                      ? 'bg-[#079B70]/20 text-[#34D399] border-[#10B981]/35'
                      : statusInfo.key === 'approved'
                      ? 'bg-sky-500/15 text-sky-300 border-sky-400/35'
                      : statusInfo.key === 'rejected'
                      ? 'bg-red-500/15 text-red-300 border-red-400/35'
                      : 'bg-amber-500/15 text-[#FCD34D] border-amber-400/35';

                  return (
                    <div
                      key={tx.id}
                      className="rounded-xl bg-[#14251C] border border-[#263A30] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-white truncate">
                            {tx.method || 'Portefeuille Mobile Money'}
                          </p>
                          <p className="text-xs font-mono-num text-[#B5C5BC] truncate">
                            {tx.phoneOrAccount} · {tx.reference || tx.id}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 ${statusClass}`}
                        >
                          {statusInfo.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[#263A30] text-xs">
                        <div>
                          <span className="block text-[11px] text-[#B5C5BC]">Montant retiré</span>
                          <span className="font-mono-num font-semibold text-white">
                            {formatFCFA(tx.amount)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-[#B5C5BC]">
                            Frais ({Math.round(WITHDRAWAL_FEE_RATE * 100)} %)
                          </span>
                          <span className="font-mono-num font-medium text-[#FCD34D]">
                            {formatFCFA(feeAmount)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[11px] text-[#B5C5BC]">Net reçu</span>
                          <span className="font-mono-num font-semibold text-[#10B981]">
                            {formatFCFA(netAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="text-[11px] font-mono-num text-[#B5C5BC]/80">
                        {formatOperationDate(tx.createdAt)} ·{' '}
                        {formatOperationTime(tx.createdAt)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Barre supérieure Retrait */}
            <div className="bg-[#101C16] border-b border-[#263A30] px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#14251C] flex items-center justify-center text-white cursor-pointer"
                aria-label="Retour"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h3 className="text-base sm:text-lg font-semibold font-display text-white">
                Retrait
              </h3>
              <button
                type="button"
                onClick={() => setView('history')}
                aria-label="Historique des retraits"
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#14251C] flex items-center justify-center text-white cursor-pointer"
              >
                <FileText className="w-5 h-5" />
              </button>
            </div>

            {/* En-tête Solde */}
            <div className="bg-[#14251C] border-b border-[#263A30] px-5 py-5 flex items-center gap-4">
              <Wallet className="w-11 h-11 text-[#10B981] stroke-[1.75] shrink-0" />
              <div className="min-w-0">
                <p className="text-2xl sm:text-3xl font-mono-num font-semibold text-white">
                  {formatFCFA(userProfile?.balance || 0)}
                </p>
                <p className="text-xs text-[#B5C5BC] mt-0.5">Solde</p>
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
                      className="px-3 py-1.5 rounded-lg bg-[#10B981] text-[#080F0C] text-xs font-semibold cursor-pointer"
                    >
                      Voir le catalogue
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onGoToTeam();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#14251C] border border-[#263A30] text-white text-xs font-medium cursor-pointer"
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
                  className="w-full min-h-[52px] px-4 rounded-xl border border-[#263A30] bg-[#14251C] hover:border-[#10B981] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CreditCard className="w-5 h-5 text-[#10B981] shrink-0" />
                    {hasLinkedAccount ? (
                      <span className="text-sm font-mono-num font-medium text-white truncate">
                        {linkedMethod} · {linkedAccount}
                      </span>
                    ) : (
                      <span className="text-sm font-mono-num tracking-widest text-[#B5C5BC] truncate">
                        ---- - -----------
                      </span>
                    )}
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#B5C5BC] shrink-0" />
                </button>
              </div>

              {/* Montant */}
              <div className="space-y-2.5">
                <label className="block text-sm sm:text-base font-medium text-white">
                  Montant
                </label>

                <div className="flex items-baseline gap-3 border-b border-[#263A30] focus-within:border-[#10B981] pb-2.5">
                  <span className="text-xl sm:text-2xl font-mono-num font-semibold text-[#10B981] shrink-0">
                    FCFA
                  </span>
                  <input
                    type="number"
                    min={settings.minWithdrawal}
                    step={100}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Saisissez le montant du retrait"
                    className="w-full bg-transparent text-base sm:text-lg font-mono-num text-white placeholder:text-[#B5C5BC]/50 focus:outline-none"
                    required
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-[#B5C5BC] pt-0.5">
                  <span className="font-mono-num">
                    Montant reçu : {formatFCFA(netReceived)}
                  </span>
                  <span className="font-mono-num">
                    Taux de frais : {Math.round(WITHDRAWAL_FEE_RATE * 100)}%
                  </span>
                </div>
              </div>

              {/* Bouton Confirmer centré */}
              <div className="pt-1 flex justify-center">
                <button
                  type="submit"
                  disabled={loading || Boolean(withdrawalBlockReason)}
                  className="w-4/5 max-w-xs min-h-[48px] rounded-xl bg-gradient-to-r from-[#079B70] to-[#10B981] hover:opacity-95 text-white text-sm sm:text-base font-semibold shadow-lg cursor-pointer disabled:opacity-50"
                >
                  {loading ? 'Traitement...' : 'Confirmer'}
                </button>
              </div>

              {/* 4 instructions numérotées */}
              <div className="space-y-2.5 pt-1 text-xs text-[#B5C5BC] leading-relaxed">
                <p>
                  1. Le montant minimum de retrait est de{' '}
                  {formatFCFA(settings.minWithdrawal)}.
                </p>
                <p>
                  2. Des frais de retrait correspondant à{' '}
                  {Math.round(WITHDRAWAL_FEE_RATE * 100)} % du montant retiré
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
  const isUnavailable = selected.status !== 'active';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isUnavailable) {
      setError('Cette unité solaire est actuellement indisponible.');
      return;
    }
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[360px] rounded-2xl overflow-hidden shadow-2xl border border-[#263A30] bg-[#14251C]"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit}>
          {/* Compact Showcase Stage */}
          <div className="px-4 pt-3.5 pb-4 text-center bg-gradient-to-b from-[#14251C] to-[#101C16]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold tracking-[0.16em] text-[#10B981]">
                HELIOS · UNITÉ SOLAIRE
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="w-8 h-8 -mr-1 rounded-full bg-[#101C16] hover:bg-[#192D22] border border-[#263A30] flex items-center justify-center text-white cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-center my-1">
              <div className="w-28 h-20 rounded-xl overflow-hidden bg-[#101C16] ring-1 ring-[#263A30] shadow-md">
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
            <p className="text-[11px] text-[#B5C5BC] mt-0.5">
              Solde :{' '}
              <span className="font-mono-num font-semibold text-[#10B981]">
                {formatFCFA(balance)}
              </span>
            </p>
          </div>

          {/* Compact Emerald Action Panel */}
          <div className="px-4 pt-3.5 pb-4 text-center text-white bg-gradient-to-b from-[#079B70]/25 via-[#14251C] to-[#101C16] border-t border-[#263A30] space-y-3">
            <div className="text-center">
              <p className="text-xl font-mono-num font-bold text-[#FCD34D] leading-tight">
                {formatFCFA(totalCost)}
              </p>
              <p className="text-[11px] text-[#B5C5BC] mt-0.5">
                Gains versés toutes les 24h
              </p>
            </div>

            {/* 3-Column Tabular KPI Strip */}
            <div className="grid grid-cols-3 gap-2 py-2 border-y border-[#263A30]">
              <div>
                <p className="text-base font-mono-num font-bold text-white">
                  {durationDays}
                </p>
                <p className="text-[11px] text-[#B5C5BC]">Jours</p>
              </div>
              <div>
                <p className="text-base font-mono-num font-bold text-white">
                  {totalDaily.toLocaleString('en-US')}
                </p>
                <p className="text-[11px] text-[#B5C5BC]">Quotidien</p>
              </div>
              <div>
                <p className="text-base font-mono-num font-bold text-[#10B981]">
                  {totalCycleReturn.toLocaleString('en-US')}
                </p>
                <p className="text-[11px] text-[#B5C5BC]">Total</p>
              </div>
            </div>

            {error && (
              <div className="p-2 rounded-xl bg-red-500/15 border border-red-400/40 text-red-200 text-[11px] flex items-center justify-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-300" />
                <span>{error}</span>
              </div>
            )}

              {isUnavailable && (
                <p className="text-[11px] font-medium text-red-300">
                  Cette unité solaire est actuellement indisponible.
                </p>
              )}

              {insufficient && !isUnavailable && (
                <p className="text-[11px] font-medium text-[#FCD34D]">
                  Solde insuffisant : il manque {formatFCFA(totalCost - balance)}.
                </p>
              )}

              {/* Side-by-side Annuler / Confirmer Buttons */}
              <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-full bg-[#101C16] hover:bg-[#192D22] border border-[#263A30] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  Annuler
                </button>

                {insufficient && !isUnavailable ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDeposit();
                    }}
                    className="min-h-[44px] rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#080F0C] text-xs sm:text-sm font-semibold shadow-md transition-colors cursor-pointer"
                  >
                    Recharger
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={loading || blockedDuplicate || isUnavailable}
                    className="min-h-[44px] rounded-full bg-gradient-to-r from-[#079B70] to-[#10B981] hover:opacity-95 text-white text-xs sm:text-sm font-semibold shadow-md transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                  >
                    {loading ? 'Activation...' : isUnavailable ? 'Indisponible' : 'Confirmer'}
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#14251C] text-white rounded-3xl p-6 space-y-4 shadow-2xl border border-[#263A30]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-[#10B981]" />
            <h3 className="text-base font-semibold font-display text-white">
              Guide HELIOS
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full hover:bg-[#101C16] text-[#B5C5BC] hover:text-white flex items-center justify-center cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 text-xs sm:text-sm text-[#B5C5BC] leading-relaxed">
          <p>
            <strong className="text-white">1. Rechargez votre solde :</strong>{' '}
            utilisez Orange Money, Moov Money ou Wave pour approvisionner votre compte dès{' '}
            {formatFCFA(4000)}.
          </p>
          <p>
            <strong className="text-white">2. Activez une unité solaire :</strong>{' '}
            choisissez l’unité adaptée à votre budget et percevez vos revenus toutes les 24h
            pendant 90 jours.
          </p>
          <p>
            <strong className="text-white">3. Pointage &amp; Parrainage :</strong>{' '}
            validez votre pointage quotidien (+{formatFCFA(DAILY_CHECKIN_REWARD)}/jour) et invitez vos partenaires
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#14251C] text-white rounded-3xl p-6 space-y-5 shadow-2xl border border-[#263A30]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-5 h-5 text-[#10B981]" />
            <h3 className="text-base font-semibold font-display text-white">
              Inviter des partenaires
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full hover:bg-[#101C16] text-[#B5C5BC] hover:text-white flex items-center justify-center cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#B5C5BC] leading-relaxed">
          Percevez instantanément{' '}
          <strong className="text-white">{settings.referralRate} %</strong> sur les
          activations de niveau 1, <strong className="text-white">2 %</strong> au
          niveau 2 et <strong className="text-white">1 %</strong> au niveau 3.
        </p>

        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-[#101C16] border border-[#263A30] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-[#B5C5BC]">Code d’invitation</p>
              <p className="font-mono-num text-base font-semibold text-white truncate">
                {code}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyValue(code, 'code', 'Code d’invitation copié !')}
              className="min-h-[40px] px-4 rounded-xl bg-[#14251C] border border-[#263A30] hover:border-[#10B981] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {copiedKey === 'code' ? (
                <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
              ) : (
                <Copy className="w-4 h-4 text-[#10B981]" />
              )}
              <span>{copiedKey === 'code' ? 'Copié' : 'Copier'}</span>
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-[#101C16] border border-[#263A30] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-[#B5C5BC]">Lien de parrainage</p>
              <p className="font-mono-num text-xs text-white truncate">{inviteLink}</p>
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
