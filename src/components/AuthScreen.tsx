import { useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Eye,
  EyeOff,
  Lock,
  Smartphone,
  Ticket,
  X,
} from 'lucide-react';
import { AUTHORIZED_COUNTRIES, BRAND_IMAGES, formatFCFA } from '../constants';
import type { AuthMode, CountryConfig } from '../types';
import schemaSql from '../../supabase/migrations/001_helios_volta_schema.sql?raw';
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

  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setTimeout(() => phoneInputRef.current?.focus(), 120);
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
        err instanceof Error
          ? err.message
          : 'Une erreur est survenue lors de la validation.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col justify-center px-5 py-8 sm:px-8 lg:px-12 bg-[#080F0C] text-white"
      style={{
        background:
          'radial-gradient(circle at top center, rgba(7, 155, 112, 0.20) 0%, #080F0C 52%, #080F0C 100%)',
      }}
    >
      <div className="w-full max-w-md lg:max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-12 items-center">
        {/* Brand Identity & Professional Visual */}
        <div className="lg:col-span-6 flex flex-col items-center lg:items-start text-center lg:text-left space-y-4">
          <div className="w-full max-w-[300px] sm:max-w-[340px] lg:max-w-none aspect-[16/9] rounded-2xl overflow-hidden shadow-xl ring-1 ring-[#263A30] bg-[#14251C]">
            <ResilientImage
              src={BRAND_IMAGES.brandHero}
              alt="Station solaire autonome HELIOS VOLTA"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="space-y-1 pt-1">
            <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold font-display tracking-[0.06em] text-white leading-tight">
              HELIOS VOLTA
            </h1>
            <p className="text-xs sm:text-sm font-medium tracking-[0.34em] text-[#10B981]">
              ÉNERGIE SOLAIRE
            </p>
          </div>
        </div>

        {/* Clean Floating Auth Form */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto space-y-4">
          {schemaMissing && (
            <div className="p-3.5 rounded-2xl bg-[#14251C] border border-[#F59E0B]/40 text-amber-200 text-xs space-y-2.5 shadow-sm">
              <div className="flex items-start gap-2">
                <Database className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong className="text-white">Configuration Supabase requise :</strong> exécutez le script SQL
                  dans votre projet Supabase (<strong className="text-white">SQL Editor</strong>).
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopySql}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#101C16] border border-[#263A30] hover:border-[#10B981] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                {sqlCopied ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#B5C5BC]" />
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
              className="p-3.5 rounded-2xl bg-[#14251C] border border-red-400/45 text-red-200 text-xs sm:text-sm leading-relaxed shadow-sm"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {/* Phone Field with Country Selector */}
            <div className="flex items-center min-h-[54px] rounded-2xl bg-[#14251C] shadow-sm border border-[#263A30] focus-within:border-[#10B981] focus-within:ring-2 focus-within:ring-[#10B981]/25 transition-all px-3.5">
              <Smartphone className="w-5 h-5 text-[#10B981] shrink-0 mr-2.5" />
              <button
                type="button"
                onClick={() => setCountryModalOpen(true)}
                aria-label={`Pays sélectionné : ${selectedCountry.country}`}
                className="min-h-[44px] pr-2.5 mr-2.5 border-r border-[#263A30] inline-flex items-center gap-1 font-mono-num text-sm font-semibold text-white hover:text-[#10B981] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <span>{selectedCountry.dialCode}</span>
                <ChevronDown className="w-4 h-4 text-[#B5C5BC]" />
              </button>
              <input
                ref={phoneInputRef}
                id="auth-phone"
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Votre numéro de téléphone"
                className="w-full min-h-[44px] bg-transparent text-sm sm:text-base font-mono-num text-white placeholder:text-[#7B9286] focus:outline-none"
                required
              />
            </div>

            {/* Password Field */}
            <div className="flex items-center min-h-[54px] rounded-2xl bg-[#14251C] shadow-sm border border-[#263A30] focus-within:border-[#10B981] focus-within:ring-2 focus-within:ring-[#10B981]/25 transition-all px-3.5">
              <Lock className="w-5 h-5 text-[#10B981] shrink-0 mr-2.5" />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Entrez le mot de passe"
                className="w-full min-h-[44px] bg-transparent text-sm sm:text-base text-white placeholder:text-[#7B9286] focus:outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[#B5C5BC] hover:text-white cursor-pointer"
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

            {/* Invitation Code (Register Only) */}
            {mode === 'register' && (
              <div className="space-y-1.5">
                <div className="flex items-center min-h-[54px] rounded-2xl bg-[#14251C] shadow-sm border border-[#263A30] focus-within:border-[#10B981] focus-within:ring-2 focus-within:ring-[#10B981]/25 transition-all px-3.5">
                  <Ticket className="w-5 h-5 text-[#10B981] shrink-0 mr-2.5" />
                  <input
                    id="auth-invite"
                    type="text"
                    value={invitationCode}
                    onChange={(e) => setInvitationCode(e.target.value.toUpperCase())}
                    placeholder="Code d’invitation (optionnel)"
                    className="w-full min-h-[44px] bg-transparent text-sm sm:text-base font-mono-num text-white placeholder:text-[#7B9286] focus:outline-none"
                  />
                </div>
                <p className="text-center text-xs font-medium text-[#10B981]">
                  Bonus de bienvenue de {formatFCFA(500)} offert à l’inscription
                </p>
              </div>
            )}

            {/* Primary Emerald CTA */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[54px] rounded-full bg-gradient-to-r from-[#079B70] to-[#10B981] hover:brightness-105 active:scale-[0.985] text-white text-base font-semibold shadow-lg transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {submitting
                  ? 'Vérification...'
                  : mode === 'login'
                  ? 'Se connecter'
                  : 'S’inscrire'}
              </button>
            </div>
          </form>

          {/* Bottom Centered Switch Link */}
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
              className="min-h-[44px] px-4 inline-flex items-center justify-center gap-1 text-sm font-semibold text-[#10B981] underline underline-offset-4 hover:text-[#34D399] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>
                {mode === 'login'
                  ? 'Aller à l’inscription'
                  : 'Aller à la connexion'}
              </span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Country Selector Bottom Sheet */}
      {countryModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setCountryModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#14251C] text-white rounded-t-3xl sm:rounded-3xl p-5 pb-7 shadow-2xl max-h-[82vh] overflow-y-auto border border-[#263A30]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#263A30] mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <button
                type="button"
                onClick={() => setCountryModalOpen(false)}
                className="min-w-[44px] min-h-[44px] -ml-2 rounded-lg flex items-center justify-center text-[#B5C5BC] hover:text-white hover:bg-[#101C16] cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
              <h2 className="text-base font-semibold font-display text-white">
                Sélectionnez votre pays
              </h2>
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
                        ? 'bg-[#079B70]/20 border-2 border-[#10B981]'
                        : 'bg-[#101C16] border border-[#263A30] hover:border-[#079B70]'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <span className="text-sm font-semibold font-mono-num text-[#10B981] min-w-[44px]">
                        {country.dialCode}
                      </span>
                      <span className="text-sm font-medium text-white">
                        {country.country}
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#B5C5BC]" />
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
