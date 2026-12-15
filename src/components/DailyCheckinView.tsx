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
    <main className="space-y-4 text-white">
      {/* Barre supérieure épurée */}
      <div className="rounded-2xl bg-[#101C16] border border-[#263A30] px-3 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-white hover:bg-[#14251C] transition-colors cursor-pointer"
          aria-label="Retour à l'accueil"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-base sm:text-lg font-semibold font-display text-white truncate">
          Pointage quotidien
        </h1>
        <button
          type="button"
          onClick={() => void syncServerCheckinData(true)}
          disabled={loadingSync}
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#10B981] hover:bg-[#14251C] transition-colors cursor-pointer disabled:opacity-50"
          aria-label="Actualiser le pointage"
        >
          <RefreshCw className={`w-4 h-4 ${loadingSync ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* 1. Grande bannière supérieure : Bonus de pointage cumulé */}
      <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#101C16] via-[#14251C] to-[#0A2E21] text-white p-6 sm:p-7 shadow-lg border border-[#263A30]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full bg-[#10B981]/15 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 -left-10 w-40 h-40 rounded-full bg-[#079B70]/15 blur-2xl"
        />

        <div className="relative flex items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#10B981]">
              <SunMedium className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <span>Programme solaire HELIOS VOLTA</span>
            </div>
            <p className="text-sm sm:text-base font-medium text-[#B5C5BC] pt-1">
              Bonus de pointage cumulé
            </p>
            <p className="text-3xl sm:text-4xl font-mono-num font-bold tracking-tight text-white">
              {formatFCFA(cumulativeBonus)}
            </p>
          </div>

          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#101C16] border border-[#263A30] flex items-center justify-center shrink-0">
            <CalendarCheck className="w-6 h-6 sm:w-7 sm:h-7 text-[#10B981]" />
          </div>
        </div>

        <div className="relative mt-5 pt-4 border-t border-[#263A30] flex flex-wrap items-center justify-between gap-2 text-xs text-[#B5C5BC]">
          <span>
            {validatedDaysCount}{' '}
            {validatedDaysCount > 1 ? 'pointages validés' : 'pointage validé'} au total
          </span>
          <span className="font-medium text-[#10B981]">
            +{formatFCFA(DAILY_CHECKIN_REWARD)} / jour
          </span>
        </div>
      </section>

      {/* 2 & 3. Carte principale + Indication visuelle de disponibilité */}
      <section className="rounded-3xl bg-[#14251C] border border-[#263A30] p-5 sm:p-6 shadow-md space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-[#101C16] border border-[#263A30] p-3.5 sm:p-4">
            <p className="text-xs font-medium text-[#B5C5BC]">
              Récompense quotidienne
            </p>
            <p className="text-xl sm:text-2xl font-mono-num font-bold text-[#10B981] mt-1">
              +{formatFCFA(DAILY_CHECKIN_REWARD)}
            </p>
          </div>

          <div className="rounded-2xl bg-[#101C16] border border-[#263A30] p-3.5 sm:p-4">
            <p className="text-xs font-medium text-[#B5C5BC]">Jours validés</p>
            <p className="text-xl sm:text-2xl font-mono-num font-bold text-white mt-1">
              {validatedDaysCount} {validatedDaysCount > 1 ? 'jours' : 'jour'}
            </p>
          </div>
        </div>

        {/* Statut visuel de disponibilité */}
        {checkedInToday ? (
          <div className="rounded-2xl bg-[#079B70]/15 border border-[#10B981]/40 p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-semibold text-white">
                Pointage effectué aujourd&apos;hui
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#B5C5BC]">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 shrink-0 text-[#10B981]" />
                  Prochain pointage disponible après minuit (00h00)
                </span>
                <span className="font-mono-num font-semibold text-white bg-[#101C16] px-2 py-0.5 rounded-lg border border-[#263A30]">
                  {formatCountdownToMidnight(msUntilMidnight)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#101C16] border border-[#263A30] p-3.5 sm:p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <CalendarCheck className="w-4 h-4 text-[#10B981] shrink-0" />
              <p className="text-xs sm:text-sm font-medium text-white">
                Pointage du jour disponible maintenant
              </p>
            </div>
            <span className="text-xs font-mono-num font-semibold text-[#10B981] shrink-0">
              +{formatFCFA(DAILY_CHECKIN_REWARD)}
            </span>
          </div>
        )}

        {inlineError && (
          <div className="rounded-2xl bg-red-500/15 border border-red-400/40 px-4 py-3 flex items-start gap-2.5 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
            <span>{inlineError}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleTriggerCheckin}
          disabled={submitting || checkedInToday}
          className={`w-full min-h-[54px] px-5 rounded-2xl text-sm sm:text-base font-semibold transition-all flex items-center justify-center gap-2 ${
            checkedInToday
              ? 'bg-[#101C16] text-[#B5C5BC] border border-[#263A30] cursor-not-allowed'
              : 'bg-gradient-to-r from-[#079B70] to-[#10B981] hover:opacity-95 active:scale-[0.99] text-white shadow-md cursor-pointer disabled:opacity-70'
          }`}
        >
          {submitting ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Validation en cours...</span>
            </>
          ) : checkedInToday ? (
            <>
              <CheckCircle2 className="w-5 h-5 text-[#10B981]" />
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
      <section className="rounded-3xl bg-[#14251C] border border-[#263A30] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#101C16] border border-[#263A30] flex items-center justify-center shrink-0">
            <HelpCircle className="w-4 h-4 text-[#10B981]" />
          </div>
          <h2 className="text-sm sm:text-base font-semibold font-display text-white">
            Comment fonctionne le pointage ?
          </h2>
        </div>

        <ul className="space-y-3">
          {CHECKIN_RULES.map((rule, index) => (
            <li key={rule} className="flex items-start gap-3 text-xs sm:text-sm text-[#B5C5BC]">
              <span className="w-6 h-6 rounded-full bg-[#101C16] border border-[#263A30] text-[#10B981] font-mono-num text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                {index + 1}
              </span>
              <span className="leading-relaxed pt-0.5">{rule}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* 5. Section Mes derniers pointages */}
      <section className="rounded-3xl bg-[#14251C] border border-[#263A30] p-5 sm:p-6 space-y-4 shadow-md">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-semibold font-display text-white">
              Mes derniers pointages
            </h2>
            <p className="text-xs text-[#B5C5BC] mt-0.5">
              Catégorie : Pointage quotidien
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenRevenueHistory}
            className="min-h-[36px] px-3 rounded-xl bg-[#101C16] hover:bg-[#192D22] border border-[#263A30] text-xs font-medium text-[#10B981] transition-colors cursor-pointer shrink-0"
          >
            Voir les revenus
          </button>
        </div>

        {recentCheckins.length === 0 ? (
          <div className="rounded-2xl bg-[#101C16] border border-[#263A30] p-6 text-center space-y-2">
            <CalendarCheck className="w-8 h-8 text-[#10B981]/70 mx-auto" />
            <p className="text-sm font-medium text-white">
              Aucun pointage enregistré pour le moment
            </p>
            <p className="text-xs text-[#B5C5BC]">
              Effectuez votre premier pointage pour recevoir +{formatFCFA(DAILY_CHECKIN_REWARD)}.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#263A30]">
            {recentCheckins.map((tx) => (
              <div
                key={tx.id}
                className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[#079B70]/20 border border-[#10B981]/35 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5 text-[#10B981]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {formatOperationDate(tx.createdAt)}
                    </p>
                    <p className="text-xs text-[#B5C5BC] mt-0.5 flex items-center gap-1.5">
                      <span>{formatOperationTime(tx.createdAt)}</span>
                      <span>·</span>
                      <span>Pointage quotidien</span>
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-sm font-mono-num font-bold text-[#10B981]">
                    +{formatFCFA(tx.amount)}
                  </p>
                  <p className="text-[11px] font-medium text-[#34D399] mt-0.5 inline-flex items-center justify-end gap-1">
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
