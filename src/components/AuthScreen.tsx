import { useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Copy,
  Database,
  Eye,
  EyeOff,
  Lock,
  Phone,
  ShieldCheck,
  Ticket,
  X,
} from 'lucide-react';
import {
  AUTHORIZED_COUNTRIES,
  BRAND_IMAGES,
  OFFICIAL_SOLAR_UNITS,
  formatFCFA,
  getUnitDailyIncome,
} from '../constants';
import type { AuthMode, CountryConfig } from '../types';
import schemaSql from '../../supabase/migrations/001_helios_volta_schema.sql?raw';
import { BrandMark } from './BrandMark';
import { ResilientImage } from './ResilientImage';

interface AuthScreenProps {
  initialInvitationCode: string;
  schemaMissing?: boolean;
  onSubmitPhoneAuth: (payload: {
    mode: AuthMode;
    country: string;
    dialCode: string;
    phone: string;
    password: string;
    invitationCode: string;
  }) => Promise<void>;
}

export function AuthScreen({
  initialInvitationCode,
  schemaMissing = false,
  onSubmitPhoneAuth,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(
    initialInvitationCode ? 'register' : 'login'
  );
  const [selectedCountry, setSelectedCountry] = useState<CountryConfig>(
    AUTHORIZED_COUNTRIES[0]
  );
  const [countryModalOpen, setCountryModalOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [invitationCode, setInvitationCode] = useState(initialInvitationCode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);

  const authPanelRef = useRef<HTMLDivElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  const focusAuth = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    authPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => phoneInputRef.current?.focus(), 250);
  };

  const handleCopySql = () => {
    navigator.clipboard?.writeText(schemaSql);
    setSqlCopied(true);
    setTimeout(() => setSqlCopied(false), 3000);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmitPhoneAuth({
        mode,
        country: selectedCountry.country,
        dialCode: selectedCountry.dialCode,
        phone,
        password,
        invitationCode,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Une erreur est survenue lors de la validation.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const previewUnits = OFFICIAL_SOLAR_UNITS.slice(0, 4);

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#182420] flex flex-col">
      {/* Top Bar Contract (3 zones) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E3E7E0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="focus:outline-none shrink-0">
            <BrandMark />
          </a>

          <nav
            aria-label="Découvrir HELIOS VOLTA"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#52605B]"
          >
            <a
              href="#gamme"
              className="hover:text-[#0D2621] transition-colors whitespace-nowrap shrink-0"
            >
              Équipements
            </a>
            <a
              href="#fonctionnement"
              className="hover:text-[#0D2621] transition-colors whitespace-nowrap shrink-0"
            >
              Fonctionnement
            </a>
            <a
              href="#couverture"
              className="hover:text-[#0D2621] transition-colors whitespace-nowrap shrink-0"
            >
              Couverture
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => focusAuth(mode === 'login' ? 'register' : 'login')}
              className="min-h-[40px] px-4 py-2 hv-primary-btn text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {mode === 'login' ? 'Créer un compte' : 'Se connecter'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Opening */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-10 sm:pb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
            {/* Editorial Presentation & Visual */}
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-3">
                <p className="text-xs font-medium text-[#047857] tracking-wide">
                  Afrique de l’Ouest &amp; Centrale · Cycle 90 jours
                </p>
                <h1 className="text-[1.85rem] sm:text-4xl lg:text-[2.75rem] font-semibold font-display leading-[1.12] tracking-tight text-[#0D2621]">
                  Énergie solaire autonome et rendement quotidien.
                </h1>
                <p className="text-sm sm:text-base text-[#52605B] leading-relaxed max-w-xl">
                  Équipez des stations solaires LFP haute capacité dès{' '}
                  <span className="font-mono-num font-semibold text-[#0D2621]">
                    {formatFCFA(4000)}
                  </span>
                  , recevez vos gains toutes les 24 heures et retirez par Mobile Money.
                </p>
              </div>

              <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-[#0D2621] border border-[#E3E7E0]">
                <ResilientImage
                  src={BRAND_IMAGES.hero}
                  alt="Station solaire autonome HELIOS VOLTA"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D2621]/92 via-[#0D2621]/20 to-transparent flex items-end p-4 sm:p-6">
                  <div className="w-full grid grid-cols-3 gap-3 pt-3 border-t border-white/20 text-white">
                    <div>
                      <p className="text-[11px] text-white/75">Accès initial</p>
                      <p className="text-sm sm:text-base font-mono-num font-semibold text-[#F59E0B] whitespace-nowrap">
                        {formatFCFA(4000)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-white/75">Versement</p>
                      <p className="text-sm sm:text-base font-mono-num font-semibold whitespace-nowrap">
                        Toutes les 24h
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-white/75">Zone couverte</p>
                      <p className="text-sm sm:text-base font-mono-num font-semibold whitespace-nowrap">
                        6 pays
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Auth Card */}
            <div
              ref={authPanelRef}
              id="auth-panel"
              className="lg:col-span-5 bg-white border border-[#E3E7E0] rounded-2xl p-5 sm:p-7 space-y-5"
            >
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F3EE] rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className={`min-h-[42px] px-4 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-white text-[#0D2621] shadow-2xs'
                        : 'text-[#52605B] hover:text-[#182420]'
                    }`}
                  >
                    Connexion
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                    }}
                    className={`min-h-[42px] px-4 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      mode === 'register'
                        ? 'bg-white text-[#0D2621] shadow-2xs'
                        : 'text-[#52605B] hover:text-[#182420]'
                    }`}
                  >
                    Inscription
                  </button>
                </div>

                <div>
                  <h2 className="text-xl font-semibold font-display text-[#0D2621]">
                    {mode === 'login' ? 'Accéder à votre espace' : 'Ouvrir votre compte'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#52605B] mt-0.5">
                    {mode === 'login'
                      ? 'Entrez votre numéro de téléphone et votre mot de passe.'
                      : `Bonus de bienvenue de ${formatFCFA(500)} offert dès l’inscription.`}
                  </p>
                </div>
              </div>

              {schemaMissing && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2.5">
                  <div className="flex items-start gap-2">
                    <Database className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      <strong>Configuration Supabase requise :</strong> exécutez le script SQL
                      dans votre projet Supabase (<strong>SQL Editor</strong>).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopySql}
                    className="min-h-[36px] px-3.5 rounded-lg bg-[#0D2621] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {sqlCopied ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {sqlCopied ? 'Script SQL copié !' : 'Copier le script SQL d’initialisation'}
                    </span>
                  </button>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs leading-relaxed"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#374140] mb-1.5">
                    Pays de résidence
                  </label>
                  <button
                    type="button"
                    onClick={() => setCountryModalOpen(true)}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#F6F7F4] border border-[#DCE1D8] hover:border-[#047857] flex items-center justify-between text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono-num text-sm font-semibold text-[#047857] shrink-0">
                        {selectedCountry.dialCode}
                      </span>
                      <span className="text-sm font-medium text-[#182420] truncate">
                        {selectedCountry.country}
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#52605B] shrink-0" />
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="auth-phone"
                    className="block text-xs font-medium text-[#374140] mb-1.5"
                  >
                    Numéro de téléphone
                  </label>
                  <div className="flex items-center min-h-[48px] rounded-xl bg-[#F6F7F4] border border-[#DCE1D8] focus-within:border-[#047857] focus-within:bg-white transition-colors px-3.5">
                    <Phone className="w-4 h-4 text-[#52605B] shrink-0 mr-2.5" />
                    <span className="font-mono-num text-xs font-medium text-[#52605B] pr-2.5 border-r border-[#DCE1D8] shrink-0">
                      {selectedCountry.dialCode}
                    </span>
                    <input
                      ref={phoneInputRef}
                      id="auth-phone"
                      type="tel"
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="77409899"
                      className="w-full pl-3 bg-transparent text-sm font-mono-num text-[#182420] placeholder:text-[#8A9691] focus:outline-none"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[#374140] mb-1.5"
                  >
                    Mot de passe
                  </label>
                  <div className="flex items-center min-h-[48px] rounded-xl bg-[#F6F7F4] border border-[#DCE1D8] focus-within:border-[#047857] focus-within:bg-white transition-colors px-3.5">
                    <Lock className="w-4 h-4 text-[#52605B] shrink-0 mr-2.5" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 caractères"
                      className="w-full bg-transparent text-sm text-[#182420] placeholder:text-[#8A9691] focus:outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#52605B] hover:text-[#182420] cursor-pointer"
                      aria-label={
                        showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
                      }
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-invite"
                      className="block text-xs font-medium text-[#374140] mb-1.5"
                    >
                      Code d’invitation (optionnel)
                    </label>
                    <div className="flex items-center min-h-[48px] rounded-xl bg-[#F6F7F4] border border-[#DCE1D8] focus-within:border-[#047857] focus-within:bg-white transition-colors px-3.5">
                      <Ticket className="w-4 h-4 text-[#52605B] shrink-0 mr-2.5" />
                      <input
                        id="auth-invite"
                        type="text"
                        value={invitationCode}
                        onChange={(e) => setInvitationCode(e.target.value.toUpperCase())}
                        placeholder="Ex: HV-215980"
                        className="w-full bg-transparent text-sm font-mono-num text-[#182420] placeholder:text-[#8A9691] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] hv-primary-btn text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
                >
                  <span>
                    {submitting
                      ? 'Vérification...'
                      : mode === 'login'
                      ? 'Se connecter'
                      : 'Créer mon compte'}
                  </span>
                  {!submitting && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>

              <div className="pt-3 border-t border-[#E3E7E0] flex items-center justify-between gap-2 text-xs text-[#52605B]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#047857]" />
                  Accès sécurisé 24h/24
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === 'login' ? 'register' : 'login');
                    setError(null);
                  }}
                  className="font-medium text-[#047857] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {mode === 'login' ? 'Nouveau membre ?' : 'Déjà inscrit ?'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Solar Units Preview */}
        <section
          id="gamme"
          className="border-t border-[#E3E7E0] bg-white py-10 sm:py-14"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#047857]">01. Gamme solaire</p>
                <h2 className="text-2xl sm:text-3xl font-semibold font-display text-[#0D2621] mt-1">
                  Stations disponibles dès l’ouverture
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-[#52605B]">
                Cycle standard de 90 jours · Revenus versés chaque jour
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {previewUnits.map((unit) => {
                const daily = getUnitDailyIncome(unit);
                return (
                  <button
                    key={unit.id}
                    type="button"
                    onClick={() => focusAuth('register')}
                    className="group rounded-2xl bg-[#F6F7F4] border border-[#E3E7E0] hover:border-[#047857] overflow-hidden text-left transition-colors flex flex-col cursor-pointer"
                  >
                    <div className="aspect-[4/3] w-full bg-[#0D2621] overflow-hidden">
                      <ResilientImage
                        src={unit.imageUrl}
                        alt={unit.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-[11px] text-[#52605B] truncate">{unit.category}</p>
                        <h3 className="text-sm font-semibold text-[#0D2621] mt-0.5 truncate">
                          {unit.title}
                        </h3>
                      </div>
                      <div className="pt-3 border-t border-[#E3E7E0] flex items-baseline justify-between gap-2">
                        <div>
                          <span className="block text-[11px] text-[#52605B]">Tarif</span>
                          <span className="font-mono-num text-sm font-semibold text-[#0D2621] whitespace-nowrap">
                            {formatFCFA(unit.minInvestment)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[11px] text-[#52605B]">Gain / jour</span>
                          <span className="font-mono-num text-sm font-semibold text-[#047857] whitespace-nowrap">
                            +{formatFCFA(daily)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="fonctionnement" className="py-10 sm:py-14 border-t border-[#E3E7E0]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
            <div>
              <p className="text-xs font-medium text-[#047857]">02. Fonctionnement</p>
              <h2 className="text-2xl sm:text-3xl font-semibold font-display text-[#0D2621] mt-1">
                Trois étapes simples pour démarrer
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  step: '01. Inscription rapide',
                  text: 'Créez votre compte avec votre numéro de téléphone et recevez un bonus de bienvenue de FCFA 500.',
                },
                {
                  step: '02. Recharge instantanée',
                  text: 'Alimentez votre portefeuille automatiquement par Mobile Money (Orange, Moov, MTN ou Wave).',
                },
                {
                  step: '03. Revenus quotidiens',
                  text: 'Activez une unité solaire et suivez vos gains crédités toutes les 24 heures pendant 90 jours.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="p-5 rounded-2xl bg-white border border-[#E3E7E0] space-y-2"
                >
                  <h3 className="text-base font-semibold text-[#0D2621]">{item.step}</h3>
                  <p className="text-xs sm:text-sm text-[#52605B] leading-relaxed">
                    {item.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Regional Coverage */}
        <section
          id="couverture"
          className="border-t border-[#E3E7E0] bg-white py-10 sm:py-12"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#047857]">03. Couverture régionale</p>
                <h2 className="text-xl sm:text-2xl font-semibold font-display text-[#0D2621] mt-1">
                  Opérateurs Mobile Money pris en charge
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {AUTHORIZED_COUNTRIES.map((country) => (
                <div
                  key={country.dialCode}
                  className="p-3.5 rounded-xl bg-[#F6F7F4] border border-[#E3E7E0] space-y-1"
                >
                  <p className="font-mono-num text-xs font-semibold text-[#047857]">
                    {country.dialCode}
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-[#0D2621] truncate">
                    {country.country}
                  </p>
                  <p className="text-[11px] text-[#52605B] truncate">
                    {country.methods.filter((m) => !m.includes('Virement')).slice(0, 2).join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E3E7E0] bg-[#F6F7F4] py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#52605B]">
          <div className="flex items-center gap-4">
            <BrandMark />
            <span>Énergie solaire &amp; rendement quotidien</span>
          </div>
          <button
            type="button"
            onClick={() => focusAuth('login')}
            className="font-medium text-[#0D2621] hover:text-[#047857] cursor-pointer"
          >
            Accéder à mon compte
          </button>
        </div>
      </footer>

      {countryModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setCountryModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-7 shadow-xl max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#D1D5DB] mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <button
                type="button"
                onClick={() => setCountryModalOpen(false)}
                className="min-w-[40px] min-h-[40px] -ml-2 rounded-lg flex items-center justify-center text-[#182420] hover:bg-[#F1F3EE] cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-base font-semibold font-display text-[#0D2621]">
                Sélectionnez votre pays
              </h3>
              <div className="w-10" />
            </div>

            <div className="space-y-2">
              {AUTHORIZED_COUNTRIES.map((country) => {
                const isSelected = country.dialCode === selectedCountry.dialCode;
                return (
                  <button
                    key={country.dialCode}
                    type="button"
                    onClick={() => {
                      setSelectedCountry(country);
                      setCountryModalOpen(false);
                    }}
                    className={`w-full min-h-[52px] px-4 rounded-xl flex items-center justify-between text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#ECFDF5] border-2 border-[#047857]'
                        : 'bg-[#F6F7F4] border border-transparent hover:bg-[#ECEFE9]'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <span className="text-sm font-semibold font-mono-num text-[#047857] min-w-[44px]">
                        {country.dialCode}
                      </span>
                      <span className="text-sm font-medium text-[#182420]">
                        {country.country}
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#52605B]" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
