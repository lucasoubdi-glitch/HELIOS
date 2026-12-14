import { useState, type FormEvent } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { BRAND_IMAGES, WITHDRAWAL_NETWORKS } from '../constants';
import { ResilientImage } from './ResilientImage';

interface LinkMobileAccountViewProps {
  defaultCountry: string;
  initialMethod?: string;
  initialHolder?: string;
  onBack: () => void;
  onSave: (data: {
    country: string;
    method: string;
    account: string;
    holder: string;
  }) => Promise<void>;
}

export function LinkMobileAccountView({
  defaultCountry,
  initialMethod = '',
  initialHolder = '',
  onBack,
  onSave,
}: LinkMobileAccountViewProps) {
  const [network, setNetwork] = useState(initialMethod);
  const [holder, setHolder] = useState(initialHolder);
  const [mobileNumber, setMobileNumber] = useState('');
  const [networkSheetOpen, setNetworkSheetOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!network.trim()) {
      setError('Veuillez sélectionner un réseau mobile.');
      return;
    }
    if (holder.trim().length < 2) {
      setError('Veuillez saisir le nom complet du titulaire.');
      return;
    }
    const cleanedPhone = mobileNumber.replace(/\s+/g, '').trim();
    if (cleanedPhone.length < 6) {
      setError('Veuillez saisir un numéro mobile valide.');
      return;
    }

    try {
      setSaving(true);
      await onSave({
        country: defaultCountry,
        method: network.trim(),
        holder: holder.trim(),
        account: mobileNumber.trim(),
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer ce compte de retrait.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-[#0D2621] text-white px-4 py-3.5 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Retour"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h3 className="text-base sm:text-lg font-semibold font-display truncate">
            Lier un compte mobile
          </h3>
          <p className="text-[11px] text-white/75 truncate">
            Portefeuille Mobile Money · {defaultCountry}
          </p>
        </div>
        <div className="w-16 h-11 rounded-lg overflow-hidden shrink-0 border border-white/15">
          <ResilientImage
            src={BRAND_IMAGES.brandHero}
            alt="HELIOS VOLTA"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs leading-relaxed"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-2xl bg-white border border-[#E3E7E0] p-4 sm:p-5 space-y-4 shadow-2xs">
          {/* Réseau mobile */}
          <div className="space-y-2 pb-4 border-b border-[#E3E7E0]">
            <label className="block text-xs sm:text-sm font-semibold text-[#0D2621]">
              <span className="text-[#047857] mr-1">*</span>
              Réseau mobile
            </label>
            <button
              type="button"
              onClick={() => setNetworkSheetOpen(true)}
              className="w-full min-h-[50px] px-4 rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] hover:border-[#047857] flex items-center justify-between text-left transition-colors cursor-pointer"
            >
              <span
                className={`text-sm font-medium truncate ${
                  network ? 'text-[#0D2621]' : 'text-[#7B8883]'
                }`}
              >
                {network || 'Veuillez sélectionner'}
              </span>
              <ChevronRight className="w-4 h-4 text-[#52605B] shrink-0" />
            </button>
          </div>

          {/* Nom du titulaire */}
          <div className="space-y-2">
            <label
              htmlFor="link-holder"
              className="block text-xs sm:text-sm font-semibold text-[#0D2621]"
            >
              <span className="text-[#047857] mr-1">*</span>
              Nom du titulaire
            </label>
            <input
              id="link-holder"
              type="text"
              value={holder}
              onChange={(e) => setHolder(e.target.value)}
              placeholder="Veuillez saisir le nom du titulaire"
              className="w-full min-h-[50px] px-4 rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] focus:bg-white focus:border-[#047857] focus:outline-none text-sm text-[#182420] placeholder:text-[#8A9691] transition-colors"
              required
            />
          </div>

          {/* Numéro mobile (jamais pré-rempli) */}
          <div className="space-y-2">
            <label
              htmlFor="link-mobile"
              className="block text-xs sm:text-sm font-semibold text-[#0D2621]"
            >
              <span className="text-[#047857] mr-1">*</span>
              Numéro mobile
            </label>
            <input
              id="link-mobile"
              type="tel"
              inputMode="tel"
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              placeholder="Veuillez saisir le numéro mobile"
              className="w-full min-h-[50px] px-4 rounded-xl border border-[#DCE1D8] bg-[#F6F7F4] focus:bg-white focus:border-[#047857] focus:outline-none text-sm font-mono-num text-[#182420] placeholder:text-[#8A9691] transition-colors"
              required
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[52px] hv-primary-btn text-sm sm:text-base font-semibold cursor-pointer disabled:opacity-55"
        >
          {saving ? 'Enregistrement...' : 'Confirmer'}
        </button>
      </form>

      {/* Bottom Sheet: Sélectionner un réseau */}
      {networkSheetOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setNetworkSheetOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#0D2621] text-white rounded-t-3xl sm:rounded-3xl p-5 pb-7 border-t-2 sm:border border-[#047857] shadow-2xl max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <button
                type="button"
                onClick={() => setNetworkSheetOpen(false)}
                className="min-h-[44px] px-2 text-sm font-semibold text-[#34D399] hover:text-white cursor-pointer"
              >
                Annuler
              </button>
              <h4 className="text-base font-semibold font-display text-white text-center">
                Sélectionner un réseau
              </h4>
              <div className="w-14" />
            </div>

            <div className="space-y-2.5">
              {WITHDRAWAL_NETWORKS.map((item) => {
                const isSelected = network === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      setNetwork(item);
                      setNetworkSheetOpen(false);
                    }}
                    className={`w-full min-h-[52px] px-4 rounded-xl flex items-center justify-center text-sm font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#047857]/35 border border-[#34D399] text-[#6EE7B7]'
                        : 'bg-white/5 border border-white/15 text-white hover:bg-white/10'
                    }`}
                  >
                    {item}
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
