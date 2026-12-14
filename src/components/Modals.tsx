import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  HelpCircle,
  Minus,
  Plus,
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

export function RechargeModal({
  isOpen,
  onClose,
  userProfile,
  settings,
  onInitiateAutoDeposit,
  onConfirmAutoDepositOtp,
  onRetryAutoDeposit,
  onVerifyAutoDeposit,
  onFetchRates,
}: RechargeModalProps) {
  const initialCountry = useMemo(() => {
    return (
      SASPAY_DEPOSIT_COUNTRIES.find(
        (c) => c.country === userProfile?.withdrawalCountry
      ) || SASPAY_DEPOSIT_COUNTRIES[0]
    );
  }, [userProfile?.withdrawalCountry]);

  const [flow, setFlow] = useState<'softpay' | 'checkout'>('softpay');
  const [countryIso, setCountryIso] = useState(initialCountry.iso);
  const [networkCode, setNetworkCode] = useState(initialCountry.networks[0].code);
  const [amount, setAmount] = useState('5000');
  const [phone, setPhone] = useState('');
  const [preOtp, setPreOtp] = useState('');

  const [rates, setRates] = useState<SasPayRateInfo[]>([]);

  const [pendingPayment, setPendingPayment] = useState<SasPayDepositInitResult | null>(
    null
  );
  const [paymentStatus, setPaymentStatus] = useState<'PENDING' | 'SUCCESS' | 'FAILED'>(
    'PENDING'
  );
  const [postOtp, setPostOtp] = useState('');
  const [showPostOtpBox, setShowPostOtpBox] = useState(false);

  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [attemptKey, setAttemptKey] = useState<string>('');

  const selectedCountry = useMemo(
    () =>
      SASPAY_DEPOSIT_COUNTRIES.find((c) => c.iso === countryIso) ||
      SASPAY_DEPOSIT_COUNTRIES[0],
    [countryIso]
  );

  const selectedRateInfo = useMemo(
    () =>
      rates.find(
        (r) => r.countryCode === countryIso && r.networkCode === networkCode
      ) || null,
    [rates, countryIso, networkCode]
  );

  useEffect(() => {
    if (!isOpen) return;
    setCountryIso(initialCountry.iso);
    setNetworkCode(initialCountry.networks[0].code);
    setPhone('');
    setPreOtp('');
    setPostOtp('');
    setShowPostOtpBox(false);
    setPendingPayment(null);
    setPaymentStatus('PENDING');
    setError(null);
    setInfoMsg(null);
    setAttemptKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sp_${Date.now()}_${Math.random().toString(36).slice(2)}`
    );

    void onFetchRates()
      .then((res) => {
        setRates(res.rates || []);
      })
      .catch(() => undefined);
  }, [isOpen, initialCountry, onFetchRates]);

  useEffect(() => {
    if (!selectedCountry.networks.some((n) => n.code === networkCode)) {
      setNetworkCode(selectedCountry.networks[0].code);
    }
  }, [selectedCountry, networkCode]);

  // Sondage automatique toutes les 5s pendant qu'un paiement SasPay est PENDING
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (numericAmount < settings.minDeposit) {
      setError(`Le montant minimum de recharge est de ${formatFCFA(settings.minDeposit)}.`);
      return;
    }
    if (!phone.trim() || phone.replace(/\D/g, '').length < 6) {
      setError('Veuillez saisir le numéro mobile à débiter.');
      return;
    }

    try {
      setLoading(true);
      const initRes = await onInitiateAutoDeposit({
        amount: numericAmount,
        flow,
        countryIso,
        networkCode,
        phone: phone.trim(),
        otp: preOtp.trim() || undefined,
        idempotencyKey: attemptKey || undefined,
      });

      setPendingPayment(initRes);
      setPaymentStatus(
        initRes.status === 'SUCCESS'
          ? 'SUCCESS'
          : initRes.status === 'FAILED'
          ? 'FAILED'
          : 'PENDING'
      );
      if (initRes.checkoutUrl) {
        setInfoMsg(
          'Cliquez sur le bouton ci-dessous pour finaliser le paiement, puis vérifiez le statut.'
        );
      } else {
        setInfoMsg(
          'Une demande de confirmation a été envoyée sur votre téléphone Mobile Money. Validez avec votre code PIN puis vérifiez.'
        );
      }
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
        setInfoMsg('Paiement toujours en attente de confirmation opérateur.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de vérifier le statut.');
    } finally {
      setVerifying(false);
    }
  };

  const handleConfirmPostOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingPayment || !postOtp.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await onConfirmAutoDepositOtp(
        pendingPayment.transactionId,
        postOtp.trim()
      );
      if (res.settled || res.status === 'SUCCESS') {
        setPaymentStatus('SUCCESS');
        setInfoMsg('Code OTP confirmé : solde crédité.');
      } else {
        setInfoMsg(res.message || 'Code envoyé, vérification en cours.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code OTP invalide.');
    } finally {
      setLoading(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!pendingPayment) return;
    setLoading(true);
    setError(null);
    try {
      const retried = await onRetryAutoDeposit(pendingPayment.transactionId);
      setPendingPayment(retried);
      setPaymentStatus('PENDING');
      setInfoMsg('Nouvelle tentative envoyée. Confirmez sur votre téléphone.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de relancer le paiement.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 backdrop-blur-xs overflow-y-auto p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg min-h-screen sm:min-h-0 bg-[#F6F7F4] sm:rounded-3xl shadow-2xl border border-[#E3E7E0] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-white border-b border-[#E3E7E0] px-4 py-3 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#182420] hover:bg-[#F1F3EE] cursor-pointer"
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
            <div className="p-4 rounded-2xl bg-white border border-[#E3E7E0] space-y-2">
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
                <span>Payer maintenant</span>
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

                {pendingPayment.flow === 'softpay' && (
                  <button
                    type="button"
                    onClick={() => setShowPostOtpBox((v) => !v)}
                    className="w-full text-xs text-[#047857] underline py-1 cursor-pointer"
                  >
                    {showPostOtpBox
                      ? 'Masquer la confirmation OTP'
                      : 'Votre opérateur demande un code OTP reçu par SMS ?'}
                  </button>
                )}

                {showPostOtpBox && (
                  <form
                    onSubmit={handleConfirmPostOtp}
                    className="flex gap-2 p-3 rounded-xl bg-white border border-[#E3E7E0]"
                  >
                    <input
                      type="text"
                      value={postOtp}
                      onChange={(e) => setPostOtp(e.target.value)}
                      placeholder="Code OTP reçu par SMS"
                      className="flex-1 h-10 px-3 rounded-lg border border-[#DCE1D8] text-xs font-mono-num"
                      required
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="min-h-[40px] px-4 hv-primary-btn text-xs font-semibold cursor-pointer"
                    >
                      Valider OTP
                    </button>
                  </form>
                )}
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
                  className="min-h-[46px] rounded-xl bg-white border border-[#DCE1D8] text-xs sm:text-sm font-medium text-[#182420] cursor-pointer"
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
                        : 'bg-white text-[#182420] border-[#DCE1D8] hover:border-[#047857]'
                    }`}
                  >
                    {formatFCFA(preset)}
                  </button>
                ))}
              </div>

              <div className="flex items-center bg-white rounded-xl border border-[#DCE1D8] h-12 px-3.5 focus-within:border-[#047857]">
                <span className="text-xs font-semibold text-[#0D2621] pr-3 border-r border-[#E3E7E0] shrink-0">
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

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFlow('softpay')}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                    flow === 'softpay'
                      ? 'bg-[#ECFDF5] border-[#047857] text-[#0D2621]'
                      : 'bg-white border-[#DCE1D8] text-[#52605B]'
                  }`}
                >
                  Mobile Money Direct
                </button>
                <button
                  type="button"
                  onClick={() => setFlow('checkout')}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                    flow === 'checkout'
                      ? 'bg-[#ECFDF5] border-[#047857] text-[#0D2621]'
                      : 'bg-white border-[#DCE1D8] text-[#52605B]'
                  }`}
                >
                  Page de paiement (Tous réseaux)
                </button>
              </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-[#374140] mb-1">
                      Pays
                    </label>
                    <select
                      value={countryIso}
                      onChange={(e) => setCountryIso(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl border border-[#DCE1D8] bg-white text-xs font-medium text-[#182420]"
                    >
                      {SASPAY_DEPOSIT_COUNTRIES.map((c) => (
                        <option key={c.iso} value={c.iso}>
                          {c.country} ({c.currency})
                        </option>
                      ))}
                    </select>
                  </div>

                  {flow === 'softpay' && (
                    <div>
                      <label className="block text-xs font-medium text-[#374140] mb-1">
                        Opérateur Mobile Money
                      </label>
                      <select
                        value={networkCode}
                        onChange={(e) => setNetworkCode(e.target.value)}
                        className="w-full h-11 px-3 rounded-xl border border-[#DCE1D8] bg-white text-xs font-medium text-[#182420]"
                      >
                        {selectedCountry.networks.map((n) => (
                          <option key={n.code} value={n.code}>
                            {n.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="flex items-center bg-white rounded-xl border border-[#DCE1D8] h-12 px-3.5 focus-within:border-[#047857]">
                  <span className="text-xs font-medium text-[#52605B] pr-3 border-r border-[#E3E7E0] shrink-0">
                    Tél. {selectedCountry.dialCode}
                  </span>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Veuillez saisir le numéro mobile"
                    className="w-full pl-3 bg-transparent text-xs sm:text-sm font-mono-num text-[#182420] placeholder:text-[#8A9691] focus:outline-none"
                    required
                  />
                </div>

                {flow === 'softpay' && selectedRateInfo?.otpRequired && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                    <p className="text-xs text-amber-950 leading-relaxed">
                      <strong>OTP requis :</strong>{' '}
                      {selectedRateInfo.otpInstructions ||
                        'Générez votre code de paiement temporaire par USSD puis saisissez-le ci-dessous.'}
                    </p>
                    <input
                      type="text"
                      value={preOtp}
                      onChange={(e) => setPreOtp(e.target.value)}
                      placeholder="Code OTP généré"
                      className="w-full h-10 px-3 rounded-lg border border-amber-300 bg-white text-xs font-mono-num"
                      required
                    />
                  </div>
                )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] hv-primary-btn text-sm font-semibold cursor-pointer disabled:opacity-55"
            >
              {loading
                ? 'Initialisation...'
                : `Payer maintenant (${formatFCFA(numericAmount)})`}
            </button>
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
}: WithdrawModalProps) {
  const defaultCountry =
    AUTHORIZED_COUNTRIES.find((c) => c.country === userProfile?.withdrawalCountry) ||
    AUTHORIZED_COUNTRIES[0];

  const [view, setView] = useState<'withdraw' | 'link_account'>('withdraw');
  const [accountDropdownOpen, setAccountDropdownOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setView('withdraw');
    setAccountDropdownOpen(false);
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
      setAccountDropdownOpen(true);
      setError('Veuillez d’abord ajouter un compte de retrait.');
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
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 backdrop-blur-xs overflow-y-auto p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg min-h-screen sm:min-h-0 bg-[#F6F7F4] sm:rounded-3xl shadow-2xl border border-[#E3E7E0] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {view === 'link_account' ? (
          <div className="p-4 sm:p-6">
            <LinkMobileAccountView
              defaultCountry={defaultCountry.country}
              initialMethod={hasLinkedAccount ? linkedMethod : ''}
              initialHolder={hasLinkedAccount ? linkedHolder : ''}
              onBack={() => setView('withdraw')}
              onSave={async (data) => {
                await onSaveWithdrawalAccount(data);
                setView('withdraw');
                setAccountDropdownOpen(false);
                setError(null);
              }}
            />
          </div>
        ) : (
          <>
            {/* Top Header Strip */}
            <div className="bg-[#0D2621] text-white px-4 py-3 flex items-center justify-between border-b border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                aria-label="Retour"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-sm font-semibold font-display tracking-wide">
                HELIOS VOLTA
              </span>
              <button
                type="button"
                onClick={() => setView('link_account')}
                aria-label="Gérer le compte de retrait"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-[#34D399] cursor-pointer"
              >
                <CreditCard className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4">
              {/* Sub-header with brand thumbnail */}
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-xl font-semibold font-display text-[#0D2621] flex items-center gap-2">
                    <Wallet className="w-5 h-5 text-[#047857] shrink-0" />
                    <span>Retrait</span>
                  </h3>
                  <p className="text-xs text-[#52605B]">
                    Retirez vos gains en toute sécurité
                  </p>
                </div>
                <div className="w-24 h-14 rounded-xl overflow-hidden bg-[#0D2621] border border-[#E3E7E0] shrink-0">
                  <ResilientImage
                    src={BRAND_IMAGES.brandHero}
                    alt="Station solaire HELIOS VOLTA"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              {/* Balance Card */}
              <div className="rounded-2xl bg-[#0D2621] text-white px-5 py-6 flex flex-col items-center text-center border-y-2 border-[#047857] shadow-sm">
                <div className="w-10 h-10 rounded-xl bg-[#047857]/25 flex items-center justify-center text-[#34D399]">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="w-px h-5 bg-white/15 my-2.5" />
                <p className="text-xs text-white/75">Mon solde</p>
                <p className="text-2xl sm:text-3xl font-mono-num font-semibold text-[#F59E0B] mt-1">
                  {formatFCFA(userProfile?.balance || 0)}
                </p>
              </div>

              {withdrawalBlockReason && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2">
                  <p className="leading-relaxed">{withdrawalBlockReason}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onGoToProducts();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#0D2621] text-white text-xs font-medium cursor-pointer"
                    >
                      Voir le catalogue
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onGoToTeam();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-950 text-xs font-medium cursor-pointer"
                    >
                      Inviter un partenaire
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              {/* Account Selection Card (Model from screenshots 1 & 2) */}
              <div className="rounded-2xl bg-white border border-[#E3E7E0] p-4 sm:p-5 space-y-3.5 shadow-2xs">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#52605B]">
                  <CreditCard className="w-4 h-4 text-[#047857] shrink-0" />
                  <span>Veuillez sélectionner votre compte de retrait</span>
                </div>

                <button
                  type="button"
                  onClick={() => setAccountDropdownOpen((v) => !v)}
                  className="w-full min-h-[54px] rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] hover:border-[#047857] overflow-hidden flex items-stretch text-left transition-colors cursor-pointer"
                >
                  <div className="flex-1 px-3.5 py-2.5 flex items-center gap-2.5 min-w-0">
                    <CreditCard className="w-4 h-4 text-[#52605B] shrink-0" />
                    {hasLinkedAccount ? (
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-[#0D2621] truncate">
                          {linkedMethod}
                        </p>
                        <p className="text-xs font-mono-num text-[#52605B] truncate">
                          {linkedAccount}
                          {linkedHolder ? ` · ${linkedHolder}` : ''}
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs sm:text-sm font-medium text-[#182420] truncate">
                        Sélectionnez votre compte de retrait
                      </span>
                    )}
                  </div>
                  <div className="w-12 bg-[#047857] text-white flex items-center justify-center shrink-0">
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        accountDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {!hasLinkedAccount ? (
                  <p className="text-xs sm:text-sm text-[#182420] leading-relaxed pt-1">
                    Aucun compte portefeuille enregistré.{' '}
                    <button
                      type="button"
                      onClick={() => setView('link_account')}
                      className="text-[#047857] font-semibold underline underline-offset-4 hover:text-[#065F46] cursor-pointer"
                    >
                      Ajouter un compte de retrait
                    </button>
                  </p>
                ) : (
                  accountDropdownOpen && (
                    <div className="pt-1 flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#52605B]">
                        Compte lié prêt pour le versement
                      </span>
                      <button
                        type="button"
                        onClick={() => setView('link_account')}
                        className="font-semibold text-[#047857] underline underline-offset-2 cursor-pointer whitespace-nowrap"
                      >
                        Modifier le compte
                      </button>
                    </div>
                  )
                )}
              </div>

              {/* Amount & Confirm */}
              <form
                onSubmit={handleSubmit}
                className="rounded-2xl bg-white border border-[#E3E7E0] p-4 sm:p-5 space-y-4 shadow-2xs"
              >
                <div className="space-y-2">
                  <label className="block text-xs sm:text-sm font-semibold text-[#0D2621]">
                    Montant du retrait
                  </label>
                  <div className="flex items-center min-h-[48px] px-3.5 rounded-xl bg-[#F6F7F4] border border-[#DCE1D8] focus-within:bg-white focus-within:border-[#047857]">
                    <span className="text-xs sm:text-sm font-semibold text-[#0D2621] pr-3 shrink-0">
                      FCFA
                    </span>
                    <input
                      type="number"
                      min={settings.minWithdrawal}
                      step={100}
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder={`Minimum ${settings.minWithdrawal}`}
                      className="w-full bg-transparent text-sm font-mono-num font-medium text-[#182420] focus:outline-none"
                      required
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#52605B] pt-0.5">
                    <span className="font-mono-num">
                      Montant net reçu : {formatFCFA(netReceived)}
                    </span>
                    <span className="font-mono-num">Frais : 15 %</span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || Boolean(withdrawalBlockReason)}
                  className="w-full min-h-[50px] hv-primary-btn text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {loading ? 'Traitement en cours...' : 'Confirmer le retrait'}
                </button>

                <div className="space-y-1.5 pt-2 border-t border-[#E3E7E0] text-xs text-[#52605B] leading-relaxed">
                  <p>1. Le montant minimum de retrait est de {formatFCFA(settings.minWithdrawal)}.</p>
                  <p>2. Des frais de gestion de 15 % s’appliquent sur chaque retrait.</p>
                  <p>3. Les fonds sont transférés sous 4 à 24 heures vers votre opérateur Mobile Money.</p>
                  <p>4. Au moins une unité solaire active est requise pour débloquer les retraits.</p>
                </div>
              </form>
            </div>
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
  units: SolarUnit[];
  onSelectUnit: (unit: SolarUnit) => void;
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
  units,
  onSelectUnit,
  userProfile,
  allowMultipleSameVip,
  activeOwnedCountForSelected,
  onConfirmInvest,
  onOpenDeposit,
}: PurchaseUnitModalProps) {
  const activeUnits = useMemo(
    () => units.filter((u) => u.status === 'active'),
    [units]
  );
  const selected = unit || activeUnits[0] || units[0] || null;
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQuantity(1);
    setError(null);
  }, [selected?.id, isOpen]);

  if (!isOpen || !selected) return null;

  const balance = userProfile?.balance || 0;
  const unitPrice = selected.minInvestment;
  const dailyIncome = getUnitDailyIncome(selected);
  const durationDays = selected.durationDays || 90;
  const totalCost = unitPrice * quantity;
  const totalDaily = dailyIncome * quantity;
  const totalCycleReturn = totalDaily * durationDays;
  const insufficient = totalCost > balance;
  const blockedDuplicate = !allowMultipleSameVip && activeOwnedCountForSelected > 0;

  const selectedIndex = activeUnits.findIndex((u) => u.id === selected.id);
  const canCycleUnits = activeUnits.length > 1 && selectedIndex !== -1;

  const cycleUnit = (delta: number) => {
    if (!canCycleUnits) return;
    const nextIndex = (selectedIndex + delta + activeUnits.length) % activeUnits.length;
    onSelectUnit(activeUnits[nextIndex]);
  };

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
      await onConfirmInvest(selected, quantity);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'activation.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border border-[#047857]/40 bg-[#13211D]"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit}>
          {/* Upper Showcase Stage */}
          <div className="relative px-5 pt-5 pb-6 text-center bg-gradient-to-b from-[#172823] to-[#111E1A]">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold tracking-[0.16em] text-[#FCD34D]">
                HELIOS VOLTA · UNITÉ SOLAIRE
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="w-9 h-9 -mr-1 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/85 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Product Image with optional subtle switcher */}
            <div className="flex items-center justify-center gap-2.5 my-2">
              {canCycleUnits ? (
                <button
                  type="button"
                  onClick={() => cycleUnit(-1)}
                  aria-label="Unité précédente"
                  className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-white/80 cursor-pointer shrink-0 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              ) : (
                <div className="w-2 shrink-0" />
              )}

              <div className="w-40 h-28 sm:w-44 sm:h-32 rounded-2xl overflow-hidden bg-[#0D2621] ring-1 ring-white/15 shadow-lg shrink-0">
                <ResilientImage
                  src={selected.imageUrl}
                  alt={selected.title}
                  className="w-full h-full object-cover"
                />
              </div>

              {canCycleUnits ? (
                <button
                  type="button"
                  onClick={() => cycleUnit(1)}
                  aria-label="Unité suivante"
                  className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-white/80 cursor-pointer shrink-0 transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <div className="w-2 shrink-0" />
              )}
            </div>

            <h3 className="text-xl sm:text-2xl font-semibold font-display text-white mt-3 tracking-tight">
              {selected.title}
            </h3>
            <p className="text-xs text-white/70 mt-1">
              Achat avec le solde du compte ·{' '}
              <span className="font-mono-num font-semibold text-[#6EE7B7]">
                {formatFCFA(balance)}
              </span>
            </p>
          </div>

          {/* Lower Emerald Action Panel */}
          <div className="px-5 sm:px-6 pt-5 pb-6 text-center text-white bg-gradient-to-b from-[#047857] to-[#064E3B] space-y-4">
            <div className="space-y-1">
              <p className="text-2xl sm:text-3xl font-mono-num font-bold text-[#FCD34D]">
                {formatFCFA(totalCost)}
              </p>
              <p className="text-xs sm:text-sm font-medium text-white">
                Revenus réglés toutes les 24 h
              </p>
              <p className="text-xs text-white/80 leading-relaxed max-w-xs mx-auto">
                Vous pouvez activer plusieurs unités pour augmenter vos revenus
              </p>
            </div>

            {allowMultipleSameVip && (
              <div className="inline-flex items-center gap-3 px-3 py-1 rounded-full bg-[#091C18]/45 border border-white/15">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
                  aria-label="Diminuer la quantité"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="min-w-[56px] text-xs font-mono-num font-semibold text-white">
                  {quantity} unité{quantity > 1 ? 's' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                  className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
                  aria-label="Augmenter la quantité"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 3-Column Tabular KPI Strip */}
            <div className="grid grid-cols-3 gap-2 pt-2 pb-1 border-y border-white/15">
              <div>
                <p className="text-lg sm:text-xl font-mono-num font-bold text-white">
                  {durationDays}
                </p>
                <p className="text-xs text-white/80">Jours</p>
              </div>
              <div>
                <p className="text-lg sm:text-xl font-mono-num font-bold text-white">
                  {totalDaily.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-white/80">Quotidien</p>
              </div>
              <div>
                <p className="text-lg sm:text-xl font-mono-num font-bold text-[#FCD34D]">
                  {totalCycleReturn.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-white/80">Total</p>
              </div>
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-300/40 text-red-100 text-xs flex items-center justify-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-300" />
                <span>{error}</span>
              </div>
            )}

            {insufficient && (
              <p className="text-xs font-medium text-[#FDE68A]">
                Solde insuffisant : il vous manque {formatFCFA(totalCost - balance)}.
              </p>
            )}

            <p className="text-[11px] text-white/75 leading-relaxed">
              Confirmer débite le prix indiqué du solde de votre compte et enregistre votre activation.
            </p>

            {/* Side-by-side Annuler / Confirmer Buttons */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] rounded-full bg-[#091C18] hover:bg-[#0D2621] text-white text-sm font-semibold transition-colors cursor-pointer"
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
                  className="min-h-[48px] rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0D2621] text-sm font-semibold shadow-md transition-colors cursor-pointer"
                >
                  Recharger
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={loading || blockedDuplicate}
                  className="min-h-[48px] rounded-full bg-white hover:bg-[#F6F7F4] text-[#064E3B] text-sm font-semibold shadow-md transition-colors cursor-pointer disabled:opacity-55"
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
        className="w-full max-w-md bg-white rounded-3xl p-6 space-y-4 shadow-2xl border border-[#E3E7E0]"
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
            className="w-10 h-10 rounded-full hover:bg-[#F1F3EE] flex items-center justify-center cursor-pointer"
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
        className="w-full max-w-md bg-white rounded-3xl p-6 space-y-5 shadow-2xl border border-[#E3E7E0]"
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
            className="w-10 h-10 rounded-full hover:bg-[#F1F3EE] flex items-center justify-center cursor-pointer"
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
          <div className="p-3.5 rounded-xl bg-[#F6F7F4] border border-[#E3E7E0] flex items-center justify-between gap-3">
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

          <div className="p-3.5 rounded-xl bg-[#F6F7F4] border border-[#E3E7E0] flex items-center justify-between gap-3">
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
