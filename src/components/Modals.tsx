import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  HelpCircle,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  Smartphone,
  SunMedium,
  Wallet,
  X,
} from 'lucide-react';
import {
  AUTHORIZED_COUNTRIES,
  BRAND_IMAGES,
  PRESET_RECHARGE_AMOUNTS,
  RECHARGE_CHANNELS,
  SASPAY_DEPOSIT_COUNTRIES,
  formatFCFA,
  getUnitDailyIncome,
} from '../constants';
import type {
  PlatformSettings,
  SasPayDepositInitResult,
  SasPayDepositVerifyResult,
  SasPayRateInfo,
  SolarUnit,
  UserProfile,
} from '../types';
import { ResilientImage } from './ResilientImage';

interface RechargeModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  settings: PlatformSettings;
  onSubmitDeposit: (
    amount: number,
    method: string,
    phoneOrAccount: string,
    instantCredit: boolean
  ) => Promise<void>;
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
  onSubmitDeposit,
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

  const [mode, setMode] = useState<'saspay' | 'manual'>('saspay');
  const [flow, setFlow] = useState<'softpay' | 'checkout'>('softpay');
  const [countryIso, setCountryIso] = useState(initialCountry.iso);
  const [networkCode, setNetworkCode] = useState(initialCountry.networks[0].code);
  const [amount, setAmount] = useState('5000');
  const [phone, setPhone] = useState(userProfile?.phone || '+226 ');
  const [preOtp, setPreOtp] = useState('');
  const [manualChannel, setManualChannel] = useState(RECHARGE_CHANNELS[0].id);

  const [ratesConfigured, setRatesConfigured] = useState<boolean | null>(null);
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
    if (userProfile?.phone) setPhone(userProfile.phone);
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
        setRatesConfigured(res.configured);
        setRates(res.rates || []);
      })
      .catch(() => {
        setRatesConfigured(null);
      });
  }, [isOpen, initialCountry, userProfile?.phone, onFetchRates]);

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

    try {
      setLoading(true);
      if (mode === 'manual') {
        await onSubmitDeposit(
          numericAmount,
          manualChannel,
          phone.trim() || userProfile?.phone || 'Mobile Money',
          false
        );
        onClose();
        return;
      }

      const initRes = await onInitiateAutoDeposit({
        amount: numericAmount,
        flow,
        countryIso,
        networkCode,
        phone: phone.trim() || userProfile?.phone || '',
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
          'Cliquez sur le bouton ci-dessous pour finaliser le paiement sur SasPay, puis vérifiez le statut.'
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
                <span className="text-xs text-[#52605B]">Statut SasPay</span>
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
                <span>Payer maintenant sur SasPay</span>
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
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-white rounded-xl border border-[#E3E7E0]">
              <button
                type="button"
                onClick={() => {
                  setMode('saspay');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'saspay'
                    ? 'bg-[#0D2621] text-white'
                    : 'text-[#52605B] hover:text-[#182420]'
                }`}
              >
                SasPay Automatique
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('manual');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'manual'
                    ? 'bg-[#0D2621] text-white'
                    : 'text-[#52605B] hover:text-[#182420]'
                }`}
              >
                Dépôt manuel
              </button>
            </div>

            {ratesConfigured === false && mode === 'saspay' && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs">
                Passerelle SasPay en attente de clé API serveur (<code>SASPAY_API_KEY</code>). Vous pouvez utiliser le dépôt manuel en attendant.
              </div>
            )}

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

            {mode === 'saspay' ? (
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
                    Page SasPay (Tous réseaux)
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
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={`${selectedCountry.dialCode} ...`}
                    className="w-full pl-3 bg-transparent text-xs sm:text-sm font-mono-num text-[#182420] focus:outline-none"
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
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-2">
                  {RECHARGE_CHANNELS.map((item) => {
                    const selected = manualChannel === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setManualChannel(item.id)}
                        className={`w-full min-h-[44px] px-4 py-2 rounded-xl border text-xs font-medium text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#ECFDF5] border-[#047857] text-[#0D2621]'
                            : 'bg-white border-[#DCE1D8] text-[#374140] hover:bg-[#F9FAF8]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center bg-white rounded-xl border border-[#DCE1D8] h-12 px-3.5 focus-within:border-[#047857]">
                  <span className="text-xs font-medium text-[#52605B] pr-3 border-r border-[#E3E7E0] shrink-0">
                    Tél. Mobile Money
                  </span>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+226 77409899"
                    className="w-full pl-3 bg-transparent text-xs sm:text-sm font-mono-num text-[#182420] focus:outline-none"
                    required
                  />
                </div>
                <p className="text-[11px] text-[#52605B]">
                  Les demandes manuelles restent en attente jusqu’à validation par l’administrateur.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] hv-primary-btn text-sm font-semibold cursor-pointer disabled:opacity-55"
            >
              {loading
                ? 'Initialisation...'
                : mode === 'saspay'
                ? `Payer via SasPay (${formatFCFA(numericAmount)})`
                : `Envoyer la demande (${formatFCFA(numericAmount)})`}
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
  onConfigureWithdrawalAccount: () => void;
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
  onConfigureWithdrawalAccount,
  onGoToProducts,
  onGoToTeam,
}: WithdrawModalProps) {
  const defaultCountry =
    AUTHORIZED_COUNTRIES.find((c) => c.country === userProfile?.withdrawalCountry) ||
    AUTHORIZED_COUNTRIES[0];

  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState(
    userProfile?.withdrawalMethod || defaultCountry.methods[0]
  );
  const [account, setAccount] = useState(userProfile?.withdrawalAccount || '');
  const [editingAccount, setEditingAccount] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile) {
      setMethod(userProfile.withdrawalMethod || defaultCountry.methods[0]);
      setAccount(userProfile.withdrawalAccount || userProfile.phone || '');
    }
    setError(null);
    setEditingAccount(false);
  }, [userProfile, isOpen, defaultCountry.methods]);

  if (!isOpen) return null;

  const numericAmount = Math.max(0, Number(amount) || 0);
  const netReceived = Math.round(numericAmount * 0.85);
  const availableMethods = Array.from(
    new Set(AUTHORIZED_COUNTRIES.flatMap((c) => c.methods))
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (withdrawalBlockReason) {
      setError(withdrawalBlockReason);
      return;
    }
    if (!account.trim() || account.trim().length < 4) {
      setError('Veuillez renseigner un numéro de compte de retrait valide.');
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
      await onSubmitWithdraw(numericAmount, method, account.trim());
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
        className="w-full max-w-lg min-h-screen sm:min-h-0 bg-white sm:rounded-3xl shadow-2xl border border-[#E3E7E0] overflow-hidden"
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
          <h3 className="text-base font-semibold font-display text-[#0D2621]">Retrait</h3>
          <div className="w-11" />
        </div>

        <div className="bg-[#0D2621] px-6 py-5 text-white flex items-center justify-between">
          <div>
            <p className="text-xs text-white/75">Solde retirable</p>
            <p className="text-2xl font-mono-num font-semibold text-[#F59E0B] mt-0.5">
              {formatFCFA(userProfile?.balance || 0)}
            </p>
          </div>
          <Wallet className="w-8 h-8 text-white/30" />
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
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

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setEditingAccount((v) => !v)}
              className="w-full min-h-[54px] py-3 px-1 border-b border-[#E3E7E0] flex items-center justify-between gap-3 text-left hover:bg-[#F9FAF8] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Smartphone className="w-5 h-5 text-[#047857] shrink-0" />
                {account ? (
                  <div className="min-w-0">
                    <span className="block text-xs sm:text-sm font-semibold text-[#182420] truncate">
                      {method}
                    </span>
                    <span className="block text-xs font-mono-num text-[#52605B] truncate">
                      {account}
                    </span>
                  </div>
                ) : (
                  <span className="text-xs sm:text-sm font-medium text-[#182420]">
                    Sélectionner votre compte de retrait
                  </span>
                )}
              </div>
              <ChevronRight
                className={`w-4 h-4 text-[#52605B] shrink-0 transition-transform ${
                  editingAccount ? 'rotate-90' : ''
                }`}
              />
            </button>

            {editingAccount && (
              <div className="p-4 rounded-xl bg-[#F6F7F4] border border-[#E3E7E0] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#374140] mb-1">
                      Opérateur Mobile Money
                    </label>
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl border border-[#DCE1D8] bg-white text-xs font-medium text-[#182420]"
                    >
                      {availableMethods.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#374140] mb-1">
                      Numéro du compte
                    </label>
                    <input
                      type="text"
                      value={account}
                      onChange={(e) => setAccount(e.target.value)}
                      placeholder="Ex: +226 77409899"
                      className="w-full h-11 px-3 rounded-xl border border-[#DCE1D8] bg-white text-xs font-mono-num text-[#182420]"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onConfigureWithdrawalAccount();
                    }}
                    className="text-xs font-medium text-[#047857] underline cursor-pointer"
                  >
                    Gestion complète des comptes
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingAccount(false)}
                    className="min-h-[36px] px-4 rounded-lg bg-[#0D2621] text-white text-xs font-medium cursor-pointer"
                  >
                    Valider
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-xs sm:text-sm font-semibold text-[#0D2621]">
              Montant du retrait
            </label>
            <div className="flex items-center border-b border-[#E3E7E0] pb-2.5 focus-within:border-[#047857]">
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
            <div className="flex items-center justify-between text-xs text-[#52605B] pt-1">
              <span className="font-mono-num">Montant net reçu : {formatFCFA(netReceived)}</span>
              <span className="font-mono-num">Frais : 15 %</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || Boolean(withdrawalBlockReason)}
            className="w-full min-h-[48px] hv-amber-btn text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Traitement en cours...' : 'Confirmer le retrait'}
          </button>

          <div className="space-y-2 pt-2 border-t border-[#E3E7E0]">
            <h4 className="text-xs font-semibold text-[#0D2621]">
              Instructions de retrait
            </h4>
            <div className="space-y-1.5 text-xs text-[#52605B] leading-relaxed">
              <p>1. Le montant minimum de retrait est de {formatFCFA(settings.minWithdrawal)}.</p>
              <p>2. Des frais de gestion de 15 % s’appliquent sur chaque retrait.</p>
              <p>3. Les fonds sont transférés sous 4 à 24 heures vers votre opérateur Mobile Money.</p>
              <p>4. Au moins une unité solaire active est requise pour débloquer les retraits.</p>
            </div>
          </div>
        </form>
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
  const selected = unit || units[0] || null;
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#E3E7E0] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0D2621] px-6 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-[#F59E0B]">
              <SunMedium className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-semibold font-display">
                Activer une unité solaire
              </h3>
              <p className="text-xs text-white/75">
                Solde disponible :{' '}
                <span className="font-mono-num font-semibold text-[#F59E0B]">
                  {formatFCFA(balance)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 max-h-[84vh] overflow-y-auto">
          {units.length > 1 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#52605B]">
                Modèle sélectionné (Cycle {durationDays} jours)
              </label>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {units
                  .filter((u) => u.status === 'active')
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectUnit(item)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                        item.id === selected.id
                          ? 'bg-[#0D2621] text-white border-[#0D2621]'
                          : 'bg-white text-[#182420] border-[#DCE1D8] hover:bg-[#F6F7F4]'
                      }`}
                    >
                      {item.title} · {formatFCFA(item.minInvestment)}
                    </button>
                  ))}
              </div>
            </div>
          )}

          <div className="flex gap-4 items-center p-3.5 rounded-2xl bg-[#F6F7F4] border border-[#E3E7E0]">
            <div className="w-20 h-20 rounded-xl overflow-hidden bg-white shrink-0">
              <ResilientImage
                src={selected.imageUrl}
                alt={selected.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <h4 className="text-sm sm:text-base font-semibold text-[#0D2621] truncate">
                {selected.title}
              </h4>
              <p className="text-xs text-[#52605B] truncate">{selected.category}</p>
              <p className="text-xs text-[#047857] font-mono-num font-semibold">
                +{formatFCFA(dailyIncome)} / jour · {durationDays} jours
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-medium text-[#182420]">
              Quantité d’unités
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-10 h-10 rounded-xl border border-[#DCE1D8] bg-white hover:bg-[#F6F7F4] flex items-center justify-center cursor-pointer"
                aria-label="Diminuer la quantité"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-10 text-center font-mono-num text-sm font-semibold">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                className="w-10 h-10 rounded-xl border border-[#DCE1D8] bg-white hover:bg-[#F6F7F4] flex items-center justify-center cursor-pointer"
                aria-label="Augmenter la quantité"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E3E7E0] divide-y divide-[#F1F3EE] text-xs sm:text-sm">
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-[#52605B]">Coût total</span>
              <span className="font-mono-num font-semibold text-[#0D2621]">
                {formatFCFA(totalCost)}
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-[#52605B]">Revenu quotidien</span>
              <span className="font-mono-num font-semibold text-[#047857]">
                +{formatFCFA(totalDaily)}
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-[#52605B]">Revenu cumulé ({durationDays}j)</span>
              <span className="font-mono-num font-semibold text-[#B45309]">
                {formatFCFA(totalCycleReturn)}
              </span>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {insufficient ? (
            <div className="space-y-2.5">
              <p className="text-xs text-[#B45309] text-center">
                Solde insuffisant : il vous manque {formatFCFA(totalCost - balance)}.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDeposit();
                }}
                className="w-full min-h-[48px] hv-amber-btn text-sm font-semibold cursor-pointer"
              >
                Recharger mon solde
              </button>
            </div>
          ) : (
            <button
              type="submit"
              disabled={loading || blockedDuplicate}
              className="w-full min-h-[48px] hv-primary-btn text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Activation...' : `Confirmer l'activation (${formatFCFA(totalCost)})`}
            </button>
          )}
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
