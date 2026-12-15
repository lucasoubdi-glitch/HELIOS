import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  Clock,
  HelpCircle,
  RefreshCw,
  SunMedium,
} from 'lucide-react';
import {
  DAILY_CHECKIN_REWARD,
  formatCountdownToMidnight,
  formatFCFA,
  getMsUntilMidnight,
  getTodayKey,
} from '../constants';
import {
  fetchCheckinStatus,
  fetchUserCheckins,
  type ServerCheckinStatus,
} from '../lib/heliosApi';
import {
  formatOperationDate,
  formatOperationTime,
} from '../lib/historyUtils';
import type { TransactionRecord, UserProfile } from '../types';

interface DailyCheckinViewProps {
  userProfile: UserProfile;
  transactions: TransactionRecord[];
  onBack: () => void;
  onPerformCheckin: (serverTodayKey?: string) => Promise<number>;
  onRefreshWorkspace: () => Promise<void>;
  onOpenRevenueHistory: () => void;
  onNotify: (message: string) => void;
}

const CHECKIN_RULES = [
  'Connectez-vous chaque jour pour recevoir 50 FCFA.',
  'Un seul pointage rémunéré est autorisé par jour.',
  'Votre récompense est automatiquement ajoutée à votre portefeuille.',
  'Revenez le lendemain pour recevoir votre prochaine récompense.',
];

export function DailyCheckinView({
  userProfile,
  transactions,
  onBack,
  onPerformCheckin,
  onRefreshWorkspace,
  onOpenRevenueHistory,
  onNotify,
}: DailyCheckinViewProps) {
  const [serverStatus, setServerStatus] = useState<ServerCheckinStatus | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [dbCheckins, setDbCheckins] = useState<TransactionRecord[] | null>(null);
  const [loadingSync, setLoadingSync] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const [nowServerMs, setNowServerMs] = useState(() => Date.now());

  useEffect(() => {
    setNowServerMs(Date.now() + serverOffsetMs);
    const timer = setInterval(() => {
      setNowServerMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => clearInterval(timer);
  }, [serverOffsetMs]);

  const syncServerCheckinData = useCallback(
    async (alsoRefreshWorkspace = false) => {
      setLoadingSync(true);
      setInlineError(null);
      try {
        const [statusRes, rows] = await Promise.all([
          fetchCheckinStatus().catch(() => null),
          fetchUserCheckins(userProfile.uid).catch(() => null),
        ]);
        if (statusRes) {
          setServerStatus(statusRes);
          const offset = statusRes.serverNowMs - Date.now();
          setServerOffsetMs(offset);
          setNowServerMs(Date.now() + offset);
        }
        if (rows) {
          setDbCheckins(rows);
        }
        if (alsoRefreshWorkspace) {
          await onRefreshWorkspace();
        }
      } finally {
        setLoadingSync(false);
      }
    },
    [userProfile.uid, onRefreshWorkspace]
  );

  useEffect(() => {
    setDbCheckins(null);
    setServerStatus(null);
    void syncServerCheckinData(false);
  }, [userProfile.uid, syncServerCheckinData]);

  const currentServerTodayKey = useMemo(
    () => getTodayKey(nowServerMs),
    [nowServerMs]
  );
  const msUntilMidnight = useMemo(
    () => getMsUntilMidnight(nowServerMs),
    [nowServerMs]
  );

  // Source de vérité stricte : pointages réels validés (type === 'checkin')
  const validatedCheckins = useMemo(() => {
    const source = dbCheckins ?? transactions;
    const seenIds = new Set<string>();
    const list: TransactionRecord[] = [];
    for (const tx of source) {
      if (tx.userId !== userProfile.uid || tx.type !== 'checkin') continue;
      if (tx.status === 'rejected') continue;
      if (seenIds.has(tx.id)) continue;
      seenIds.add(tx.id);
      list.push(tx);
    }
    return list.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [dbCheckins, transactions, userProfile.uid]);

  const validatedDaysCount = validatedCheckins.length;
  const cumulativeBonus = useMemo(
    () =>
      validatedCheckins.reduce(
        (sum, tx) => sum + Math.max(0, Math.round(Number(tx.amount || 0))),
        0
      ),
    [validatedCheckins]
  );

  const expectedTodayTxId = `tx_checkin_${userProfile.uid}_${currentServerTodayKey}`;
  const hasTodayRecord = useMemo(
    () =>
      validatedCheckins.some(
        (tx) =>
          tx.id === expectedTodayTxId ||
          getTodayKey(new Date(tx.createdAt).getTime()) === currentServerTodayKey
      ),
    [validatedCheckins, expectedTodayTxId, currentServerTodayKey]
  );

  const checkedInToday =
    userProfile.lastCheckinDate === currentServerTodayKey ||
    hasTodayRecord ||
    (serverStatus?.serverDateKey === currentServerTodayKey &&
      serverStatus?.alreadyCheckedInToday === true);

  const handleTriggerCheckin = async () => {
    if (submitting || checkedInToday) return;
    setSubmitting(true);
    setInlineError(null);
    try {
      await onPerformCheckin(currentServerTodayKey);
      await syncServerCheckinData(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de valider votre pointage pour le moment.';
      setInlineError(msg);
      onNotify(msg);
      await syncServerCheckinData(true).catch(() => undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const recentCheckins = validatedCheckins.slice(0, 12);

  return (
    <main className="space-y-4">
      {/* Barre supérieure épurée */}
      <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] px-3 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#0D2621] hover:bg-[#D6EBE0] transition-colors cursor-pointer"
          aria-label="Retour à l'accueil"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-base sm:text-lg font-semibold font-display text-[#0D2621] truncate">
          Pointage quotidien
        </h1>
        <button
          type="button"
          onClick={() => void syncServerCheckinData(true)}
          disabled={loadingSync}
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#047857] hover:bg-[#D6EBE0] transition-colors cursor-pointer disabled:opacity-50"
          aria-label="Actualiser le pointage"
        >
          <RefreshCw className={`w-4 h-4 ${loadingSync ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* 1. Grande bannière supérieure : Bonus de pointage cumulé */}
      <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#0A1310] via-[#0D2621] to-[#064E3B] text-white p-6 sm:p-7 shadow-md border border-[#047857]/40">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full bg-[#10B981]/20 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 -left-10 w-40 h-40 rounded-full bg-[#F59E0B]/15 blur-2xl"
        />

        <div className="relative flex items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A7F3D0]">
              <SunMedium className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <span>Programme solaire HELIOS VOLTA</span>
            </div>
            <p className="text-sm sm:text-base font-medium text-white/85 pt-1">
              Bonus de pointage cumulé
            </p>
            <p className="text-3xl sm:text-4xl font-mono-num font-bold tracking-tight text-white">
              {formatFCFA(cumulativeBonus)}
            </p>
          </div>

          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
            <CalendarCheck className="w-6 h-6 sm:w-7 sm:h-7 text-[#34D399]" />
          </div>
        </div>

        <div className="relative mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-white/75">
          <span>
            {validatedDaysCount}{' '}
            {validatedDaysCount > 1 ? 'pointages validés' : 'pointage validé'} au total
          </span>
          <span className="font-medium text-[#FCD34D]">
            +{formatFCFA(DAILY_CHECKIN_REWARD)} / jour
          </span>
        </div>
      </section>

      {/* 2 & 3. Carte principale + Indication visuelle de disponibilité */}
      <section className="rounded-3xl bg-white border border-[#C3DFCF] p-5 sm:p-6 shadow-sm space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-[#F4FAF7] border border-[#D2E8DC] p-3.5 sm:p-4">
            <p className="text-xs font-medium text-[#52605B]">
              Récompense quotidienne
            </p>
            <p className="text-xl sm:text-2xl font-mono-num font-bold text-[#047857] mt-1">
              +{formatFCFA(DAILY_CHECKIN_REWARD)}
            </p>
          </div>

          <div className="rounded-2xl bg-[#F4FAF7] border border-[#D2E8DC] p-3.5 sm:p-4">
            <p className="text-xs font-medium text-[#52605B]">Jours validés</p>
            <p className="text-xl sm:text-2xl font-mono-num font-bold text-[#0D2621] mt-1">
              {validatedDaysCount} {validatedDaysCount > 1 ? 'jours' : 'jour'}
            </p>
          </div>
        </div>

        {/* Statut visuel de disponibilité */}
        {checkedInToday ? (
          <div className="rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#047857] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-semibold text-[#065F46]">
                Pointage effectué aujourd&apos;hui
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#047857]">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  Prochain pointage disponible après minuit (00h00)
                </span>
                <span className="font-mono-num font-semibold text-[#0D2621] bg-white/80 px-2 py-0.5 rounded-lg border border-[#A7F3D0]">
                  {formatCountdownToMidnight(msUntilMidnight)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#F4FAF7] border border-[#C3DFCF] p-3.5 sm:p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] shrink-0" />
              <p className="text-xs sm:text-sm font-medium text-[#0D2621]">
                Pointage du jour disponible maintenant
              </p>
            </div>
            <span className="text-xs font-mono-num font-semibold text-[#047857] shrink-0">
              +{formatFCFA(DAILY_CHECKIN_REWARD)}
            </span>
          </div>
        )}

        {inlineError && (
          <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 flex items-start gap-2.5 text-xs text-[#991B1B]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{inlineError}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleTriggerCheckin}
          disabled={submitting || checkedInToday}
          className={`w-full min-h-[54px] px-5 rounded-2xl text-sm sm:text-base font-semibold transition-all flex items-center justify-center gap-2 ${
            checkedInToday
              ? 'bg-[#D6EBE0] text-[#52605B] border border-[#C3DFCF] cursor-not-allowed'
              : 'bg-[#047857] hover:bg-[#065F46] active:scale-[0.99] text-white shadow-sm cursor-pointer disabled:opacity-70'
          }`}
        >
          {submitting ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Validation en cours...</span>
            </>
          ) : checkedInToday ? (
            <>
              <CheckCircle2 className="w-5 h-5 text-[#047857]" />
              <span>Pointage effectué aujourd&apos;hui</span>
            </>
          ) : (
            <>
              <CalendarCheck className="w-5 h-5" />
              <span>Pointer (+{formatFCFA(DAILY_CHECKIN_REWARD)})</span>
            </>
          )}
        </button>
      </section>

      {/* 4. Section d'informations : Comment fonctionne le pointage ? */}
      <section className="rounded-3xl bg-[#EBF6F0] border border-[#C3DFCF] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white border border-[#C3DFCF] flex items-center justify-center shrink-0">
            <HelpCircle className="w-4 h-4 text-[#047857]" />
          </div>
          <h2 className="text-sm sm:text-base font-semibold font-display text-[#0D2621]">
            Comment fonctionne le pointage ?
          </h2>
        </div>

        <ul className="space-y-3">
          {CHECKIN_RULES.map((rule, index) => (
            <li key={rule} className="flex items-start gap-3 text-xs sm:text-sm text-[#182420]">
              <span className="w-6 h-6 rounded-full bg-white border border-[#C3DFCF] text-[#047857] font-mono-num text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                {index + 1}
              </span>
              <span className="leading-relaxed pt-0.5">{rule}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* 5. Section Mes derniers pointages */}
      <section className="rounded-3xl bg-white border border-[#C3DFCF] p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-semibold font-display text-[#0D2621]">
              Mes derniers pointages
            </h2>
            <p className="text-xs text-[#52605B] mt-0.5">
              Catégorie : Pointage quotidien
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenRevenueHistory}
            className="min-h-[36px] px-3 rounded-xl bg-[#F4FAF7] hover:bg-[#EBF6F0] border border-[#C3DFCF] text-xs font-medium text-[#047857] transition-colors cursor-pointer shrink-0"
          >
            Voir les revenus
          </button>
        </div>

        {recentCheckins.length === 0 ? (
          <div className="rounded-2xl bg-[#F4FAF7] border border-[#D2E8DC] p-6 text-center space-y-2">
            <CalendarCheck className="w-8 h-8 text-[#047857]/60 mx-auto" />
            <p className="text-sm font-medium text-[#0D2621]">
              Aucun pointage enregistré pour le moment
            </p>
            <p className="text-xs text-[#52605B]">
              Effectuez votre premier pointage pour recevoir +{formatFCFA(DAILY_CHECKIN_REWARD)}.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2F0E8]">
            {recentCheckins.map((tx) => (
              <div
                key={tx.id}
                className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5 text-[#047857]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0D2621] truncate">
                      {formatOperationDate(tx.createdAt)}
                    </p>
                    <p className="text-xs text-[#52605B] mt-0.5 flex items-center gap-1.5">
                      <span>{formatOperationTime(tx.createdAt)}</span>
                      <span>·</span>
                      <span>Pointage quotidien</span>
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-sm font-mono-num font-bold text-[#047857]">
                    +{formatFCFA(tx.amount)}
                  </p>
                  <p className="text-[11px] font-medium text-[#047857] mt-0.5 inline-flex items-center justify-end gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Validé</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
