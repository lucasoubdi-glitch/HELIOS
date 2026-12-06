import { useState, type FormEvent } from 'react';
import {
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
import { AUTHORIZED_COUNTRIES, BRAND_IMAGES, formatFCFA } from '../constants';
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
  const [mode, setMode] = useState<AuthMode>('login');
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

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#182420] flex flex-col justify-center px-4 py-8 sm:px-6">
      <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#E3E7E0] rounded-3xl overflow-hidden shadow-sm">
        <div className="lg:col-span-6 relative min-h-[240px] lg:min-h-[600px] bg-[#0D2621]">
          <ResilientImage
            src={BRAND_IMAGES.hero}
            alt="Station solaire autonome HELIOS VOLTA"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D2621]/95 via-[#0D2621]/45 to-[#0D2621]/20 flex flex-col justify-between p-6 sm:p-8 text-white">
            <div className="flex items-center justify-between">
              <BrandMark light />
              <span className="text-xs text-white/80 font-medium">Afrique de l’Ouest</span>
            </div>

            <div className="space-y-3 max-w-md">
              <p className="text-xs font-medium text-[#F59E0B] tracking-wide">
                Infrastructure Solaire · Cycle 90 jours
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold font-display leading-tight text-white">
                L’énergie solaire autonome, le rendement au quotidien.
              </h1>
              <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                Activez des stations solaires portables ou industrielles LFP et suivez vos
                versements quotidiens directement depuis votre espace membre.
              </p>
              <div className="pt-2 flex items-center gap-3 text-xs text-white/75">
                <span>6 pays UEMOA / CEMAC</span>
                <span aria-hidden="true">·</span>
                <span>Retraits Mobile Money</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1 p-1 bg-[#F1F3EE] rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`min-h-[40px] px-5 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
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
                  className={`min-h-[40px] px-5 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white text-[#0D2621] shadow-2xs'
                      : 'text-[#52605B] hover:text-[#182420]'
                  }`}
                >
                  Inscription
                </button>
              </div>
              <h2 className="text-xl sm:text-2xl font-semibold font-display text-[#0D2621] pt-1">
                {mode === 'login' ? 'Accéder à votre espace' : 'Créer votre compte'}
              </h2>
              <p className="text-xs sm:text-sm text-[#52605B]">
                {mode === 'login'
                  ? 'Sélectionnez votre pays et saisissez votre numéro de téléphone.'
                  : `Recevez un bonus de bienvenue de ${formatFCFA(500)} dès l’ouverture.`}
              </p>
            </div>

            {schemaMissing && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2.5">
                <div className="flex items-start gap-2">
                  <Database className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    <strong>Configuration Supabase requise :</strong> exécutez le script SQL
                    dans votre projet Supabase (<strong>SQL Editor</strong>) puis désactivez
                    « Confirm email » dans <strong>Authentication → Providers → Email</strong>.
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
                    {sqlCopied
                      ? 'Script SQL copié !'
                      : 'Copier le script SQL d’initialisation'}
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
                className="w-full min-h-[48px] hv-primary-btn text-sm font-semibold cursor-pointer disabled:opacity-55"
              >
                {submitting
                  ? 'Vérification...'
                  : mode === 'login'
                  ? 'Se connecter'
                  : 'Créer mon compte'}
              </button>
            </form>

            <div className="pt-2 border-t border-[#E3E7E0] flex items-center justify-between gap-2 text-xs text-[#52605B]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#047857]" />
                Authentification Supabase
              </span>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login');
                  setError(null);
                }}
                className="font-medium text-[#047857] hover:underline cursor-pointer"
              >
                {mode === 'login' ? "Aller à l'inscription" : 'Aller à la connexion'}
              </button>
            </div>
          </div>
        </div>
      </div>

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
