import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  RefreshCw,
  SunMedium,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import { WITHDRAWAL_FEE_RATE, formatFCFA } from '../constants';
import {
  fetchUserDeposits,
  fetchUserRevenues,
  fetchUserWithdrawals,
} from '../lib/heliosApi';
import {
  buildClassifiedRevenueItems,
  formatOperationDate,
  formatOperationTime,
  getDepositStatusDisplay,
  getWithdrawalStatusDisplay,
  isSameLocalDay,
  isWithinRevenuePeriod,
  toLocalDateInputValue,
  type ClassifiedRevenueItem,
  type HistorySectionTab,
  type RevenueCategory,
  type RevenuePeriodFilter,
  type WithdrawalStatusFilter,
} from '../lib/historyUtils';
import type { TransactionRecord, UserProfile } from '../types';

interface OperationHistoryViewProps {
  userProfile: UserProfile;
  transactions: TransactionRecord[];
  activeTab: HistorySectionTab;
  onChangeTab: (tab: HistorySectionTab) => void;
}

export function OperationHistoryView({
  userProfile,
  transactions,
  activeTab,
  onChangeTab,
}: OperationHistoryViewProps) {
  const [periodFilter, setPeriodFilter] = useState<RevenuePeriodFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | RevenueCategory>('all');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toLocalDateInputValue(d);
  });
  const [customEnd, setCustomEnd] = useState(() => toLocalDateInputValue(new Date()));

  const [withdrawalStatusFilter, setWithdrawalStatusFilter] =
    useState<WithdrawalStatusFilter>('all');

  const [revenuesFromDb, setRevenuesFromDb] = useState<TransactionRecord[] | null>(null);
  const [withdrawalsFromDb, setWithdrawalsFromDb] = useState<TransactionRecord[] | null>(
    null
  );
  const [depositsFromDb, setDepositsFromDb] = useState<TransactionRecord[] | null>(null);
  const [loadingTab, setLoadingTab] = useState<HistorySectionTab | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setRevenuesFromDb(null);
    setWithdrawalsFromDb(null);
    setDepositsFromDb(null);
    setLoadError(null);
  }, [userProfile.uid]);

  const loadActiveTabData = useCallback(
    async (tab: HistorySectionTab, uid: string) => {
      if (!uid) return;
      setLoadingTab(tab);
      setLoadError(null);
      try {
        if (tab === 'revenues') {
          const rows = await fetchUserRevenues(uid);
          setRevenuesFromDb(rows);
        } else if (tab === 'withdrawals') {
          const rows = await fetchUserWithdrawals(uid);
          setWithdrawalsFromDb(rows);
        } else {
          const rows = await fetchUserDeposits(uid);
          setDepositsFromDb(rows);
        }
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Impossible de charger cette section pour le moment.'
        );
      } finally {
        setLoadingTab((curr) => (curr === tab ? null : curr));
      }
    },
    []
  );

  useEffect(() => {
    void loadActiveTabData(activeTab, userProfile.uid);
  }, [activeTab, userProfile.uid, transactions, loadActiveTabData]);

  // 1. Données strictement séparées — REVENUS GÉNÉRÉS UNIQUEMENT
  const allRevenueItems = useMemo(
    () =>
      buildClassifiedRevenueItems(
        revenuesFromDb ?? transactions,
        userProfile.uid
      ),
    [revenuesFromDb, transactions, userProfile.uid]
  );

  const revenueSummary = useMemo(() => {
    const now = new Date();
    let totalRevenues = 0;
    let todayRevenues = 0;
    let checkinCount = 0;
    let missionRevenues = 0;

    for (const item of allRevenueItems) {
      if (item.tx.status === 'rejected') continue;
      totalRevenues += item.tx.amount;
      if (isSameLocalDay(item.tx.createdAt, now)) {
        todayRevenues += item.tx.amount;
      }
      if (item.category === 'checkin') {
        checkinCount += 1;
      }
      if (item.category === 'mission') {
        missionRevenues += item.tx.amount;
      }
    }

    return {
      totalRevenues,
      todayRevenues,
      checkinCount,
      missionRevenues,
    };
  }, [allRevenueItems]);

  const customRangeInvalid =
    periodFilter === 'custom' &&
    Boolean(customStart && customEnd && customStart > customEnd);

  const periodFilteredRevenues = useMemo(() => {
    if (customRangeInvalid) return [];
    return allRevenueItems.filter((item) =>
      isWithinRevenuePeriod(
        item.tx.createdAt,
        periodFilter,
        customStart,
        customEnd
      )
    );
  }, [allRevenueItems, periodFilter, customStart, customEnd, customRangeInvalid]);

  const categoryCounts = useMemo(() => {
    const counts: Record<RevenueCategory, number> = {
      checkin: 0,
      daily_yield: 0,
      mission: 0,
    };
    for (const item of periodFilteredRevenues) {
      counts[item.category] += 1;
    }
    return counts;
  }, [periodFilteredRevenues]);

  const visibleRevenuesByCategory = useMemo(() => {
    const groups: Record<RevenueCategory, ClassifiedRevenueItem[]> = {
      checkin: [],
      daily_yield: [],
      mission: [],
    };
    for (const item of periodFilteredRevenues) {
      if (categoryFilter === 'all' || categoryFilter === item.category) {
        groups[item.category].push(item);
      }
    }
    return groups;
  }, [periodFilteredRevenues, categoryFilter]);

  const filteredPeriodSubtotal = useMemo(() => {
    return periodFilteredRevenues
      .filter((item) => categoryFilter === 'all' || item.category === categoryFilter)
      .reduce(
        (sum, item) => (item.tx.status === 'rejected' ? sum : sum + item.tx.amount),
        0
      );
  }, [periodFilteredRevenues, categoryFilter]);

  const filteredPeriodCount = useMemo(() => {
    return periodFilteredRevenues.filter(
      (item) => categoryFilter === 'all' || item.category === categoryFilter
    ).length;
  }, [periodFilteredRevenues, categoryFilter]);

  // 2. Données strictement séparées — RETRAITS UNIQUEMENT
  const allWithdrawals = useMemo(
    () =>
      (withdrawalsFromDb ?? transactions)
        .filter(
          (tx) => tx.type === 'withdrawal' && tx.userId === userProfile.uid
        )
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
    [withdrawalsFromDb, transactions, userProfile.uid]
  );

  const withdrawalStats = useMemo(() => {
    let pendingCount = 0;
    let approvedCount = 0;
    let paidCount = 0;
    let rejectedCount = 0;
    let paidOrApprovedTotal = 0;

    for (const tx of allWithdrawals) {
      const st = getWithdrawalStatusDisplay(tx);
      if (st.key === 'pending') pendingCount += 1;
      else if (st.key === 'approved') {
        approvedCount += 1;
        paidOrApprovedTotal += tx.amount;
      } else if (st.key === 'paid') {
        paidCount += 1;
        paidOrApprovedTotal += tx.amount;
      } else if (st.key === 'rejected') rejectedCount += 1;
    }

    return {
      totalCount: allWithdrawals.length,
      pendingCount,
      approvedCount,
      paidCount,
      rejectedCount,
      paidOrApprovedTotal,
    };
  }, [allWithdrawals]);

  const filteredWithdrawals = useMemo(() => {
    if (withdrawalStatusFilter === 'all') return allWithdrawals;
    return allWithdrawals.filter(
      (tx) => getWithdrawalStatusDisplay(tx).key === withdrawalStatusFilter
    );
  }, [allWithdrawals, withdrawalStatusFilter]);

  // 3. Données strictement séparées — DÉPÔTS UNIQUEMENT
  const allDeposits = useMemo(
    () =>
      (depositsFromDb ?? transactions)
        .filter((tx) => tx.type === 'deposit' && tx.userId === userProfile.uid)
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
    [depositsFromDb, transactions, userProfile.uid]
  );

  const depositSummary = useMemo(() => {
    let confirmedTotal = 0;
    let confirmedCount = 0;
    for (const tx of allDeposits) {
      if (getDepositStatusDisplay(tx).key === 'confirmed') {
        confirmedTotal += tx.amount;
        confirmedCount += 1;
      }
    }
    return {
      totalCount: allDeposits.length,
      confirmedCount,
      confirmedTotal,
    };
  }, [allDeposits]);

  const revenueSectionsConfig: Array<{
    key: RevenueCategory;
    title: string;
    subtitle: string;
    icon: typeof CalendarCheck;
  }> = [
    {
      key: 'checkin',
      title: 'Pointages du jour',
      subtitle: 'Présence quotidienne validée',
      icon: CalendarCheck,
    },
    {
      key: 'daily_yield',
      title: 'Revenus journaliers',
      subtitle: 'Rendements quotidiens des unités solaires',
      icon: SunMedium,
    },
    {
      key: 'mission',
      title: 'Revenus des centres de mission',
      subtitle: 'Primes des missions partenaires validées',
      icon: Award,
    },
  ];

  const visibleSections =
    categoryFilter === 'all'
      ? revenueSectionsConfig
      : revenueSectionsConfig.filter((sec) => sec.key === categoryFilter);

  return (
    <div className="space-y-4 text-white">
      {/* Barre d'onglets principaux strictement séparés */}
      <div className="rounded-2xl bg-[#14251C] border border-[#263A30] p-2.5 shadow-sm space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <p className="text-xs font-medium text-[#B5C5BC]">
            Catégories indépendantes
          </p>
          <button
            type="button"
            onClick={() => void loadActiveTabData(activeTab, userProfile.uid)}
            disabled={loadingTab === activeTab}
            className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[#10B981] hover:bg-[#101C16] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-55"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                loadingTab === activeTab ? 'animate-spin' : ''
              }`}
            />
            <span>Actualiser</span>
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Sections de l'historique des opérations"
          className="grid grid-cols-3 gap-1.5 p-1 bg-[#101C16] border border-[#263A30] rounded-xl"
        >
          {(
            [
              { id: 'revenues' as const, label: 'Revenus' },
              { id: 'withdrawals' as const, label: 'Retraits' },
              { id: 'deposits' as const, label: 'Dépôts' },
            ] as const
          ).map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onChangeTab(tab.id)}
                className={`min-h-[42px] px-2 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#079B70] text-white shadow-xs'
                    : 'text-[#B5C5BC] hover:text-white hover:bg-[#14251C]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-400/40 text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          <span>{loadError}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* ONGLET 1 : HISTORIQUE DES REVENUS                                   */}
      {/* =================================================================== */}
      {activeTab === 'revenues' && (
        <div className="space-y-4">
          {/* 4 indicateurs clés en haut */}
          <section
            aria-label="Synthèse des revenus"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <div className="rounded-2xl bg-gradient-to-br from-[#079B70]/25 via-[#14251C] to-[#101C16] text-white p-4 border border-[#079B70]/45 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[#B5C5BC]">
                <span className="text-xs font-medium">Total des revenus</span>
                <TrendingUp className="w-4 h-4 text-[#10B981] shrink-0" />
              </div>
              <p className="font-mono-num text-lg sm:text-xl font-bold text-white leading-tight">
                {formatFCFA(revenueSummary.totalRevenues)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[#B5C5BC]">
                <span className="text-xs font-medium">Revenus du jour</span>
                <SunMedium className="w-4 h-4 text-[#10B981] shrink-0" />
              </div>
              <p className="font-mono-num text-lg sm:text-xl font-bold text-[#10B981] leading-tight">
                +{formatFCFA(revenueSummary.todayRevenues)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[#B5C5BC]">
                <span className="text-xs font-medium">Nombre de pointages</span>
                <CalendarCheck className="w-4 h-4 text-[#10B981] shrink-0" />
              </div>
              <p className="font-mono-num text-lg sm:text-xl font-bold text-white leading-tight">
                {revenueSummary.checkinCount}
              </p>
            </div>

            <div className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[#B5C5BC]">
                <span className="text-xs font-medium">Revenus missions</span>
                <Award className="w-4 h-4 text-[#F59E0B] shrink-0" />
              </div>
              <p className="font-mono-num text-lg sm:text-xl font-bold text-[#FCD34D] leading-tight">
                +{formatFCFA(revenueSummary.missionRevenues)}
              </p>
            </div>
          </section>

          {/* Filtres de période & catégories */}
          <section className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 space-y-3.5 shadow-sm">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>Période</span>
                </span>
                <span className="text-xs font-mono-num text-[#B5C5BC]">
                  {filteredPeriodCount} opération(s) ·{' '}
                  <strong className="text-[#10B981]">
                    +{formatFCFA(filteredPeriodSubtotal)}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                {(
                  [
                    { id: 'all' as const, label: 'Tout' },
                    { id: 'day' as const, label: 'Jour' },
                    { id: 'week' as const, label: 'Semaine' },
                    { id: 'month' as const, label: 'Mois' },
                    { id: 'custom' as const, label: 'Personnalisée' },
                  ] as const
                ).map((item) => {
                  const active = periodFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPeriodFilter(item.id)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#079B70] text-white border-[#10B981]'
                          : 'bg-[#101C16] text-[#B5C5BC] border-[#263A30] hover:border-[#10B981] hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {periodFilter === 'custom' && (
                <div className="pt-1 space-y-2">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="rev-date-start"
                        className="block text-[11px] font-medium text-[#B5C5BC] mb-1"
                      >
                        Du
                      </label>
                      <input
                        id="rev-date-start"
                        type="date"
                        value={customStart}
                        onChange={(e) => setCustomStart(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#101C16] border border-[#263A30] text-xs font-mono-num text-white focus:outline-none focus:border-[#10B981]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="rev-date-end"
                        className="block text-[11px] font-medium text-[#B5C5BC] mb-1"
                      >
                        Au
                      </label>
                      <input
                        id="rev-date-end"
                        type="date"
                        value={customEnd}
                        onChange={(e) => setCustomEnd(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#101C16] border border-[#263A30] text-xs font-mono-num text-white focus:outline-none focus:border-[#10B981]"
                      />
                    </div>
                  </div>
                  {customRangeInvalid && (
                    <p className="text-xs text-red-300">
                      La date de début doit être antérieure ou égale à la date de fin.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="pt-2.5 border-t border-[#263A30] flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              {(
                [
                  {
                    id: 'all' as const,
                    label: `Toutes (${periodFilteredRevenues.length})`,
                  },
                  {
                    id: 'checkin' as const,
                    label: `Pointages (${categoryCounts.checkin})`,
                  },
                  {
                    id: 'daily_yield' as const,
                    label: `Journaliers (${categoryCounts.daily_yield})`,
                  },
                  {
                    id: 'mission' as const,
                    label: `Missions (${categoryCounts.mission})`,
                  },
                ] as const
              ).map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#079B70] text-white border-[#10B981]'
                        : 'bg-[#101C16] text-[#B5C5BC] border-[#263A30] hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3 Catégories de revenus organisées clairement */}
          {loadingTab === 'revenues' && allRevenueItems.length === 0 ? (
            <div className="rounded-2xl bg-[#14251C] border border-[#263A30] py-12 px-4 text-center text-xs sm:text-sm text-[#B5C5BC]">
              Chargement de votre historique des revenus...
            </div>
          ) : (
            <div className="space-y-4">
              {visibleSections.map((section) => {
                const SectionIcon = section.icon;
                const items = visibleRevenuesByCategory[section.key];
                const sectionTotal = items.reduce(
                  (sum, it) => (it.tx.status === 'rejected' ? sum : sum + it.tx.amount),
                  0
                );

                return (
                  <section
                    key={section.key}
                    className="rounded-2xl bg-[#14251C] border border-[#263A30] overflow-hidden shadow-sm"
                  >
                    <header className="px-4 py-3.5 bg-[#101C16] border-b border-[#263A30] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#14251C] border border-[#263A30] text-[#10B981] flex items-center justify-center shrink-0">
                          <SectionIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-white truncate">
                            {section.title}
                          </h3>
                          <p className="text-[11px] text-[#B5C5BC] truncate">
                            {section.subtitle}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono-num text-sm font-bold text-[#10B981]">
                          +{formatFCFA(sectionTotal)}
                        </p>
                        <p className="text-[11px] text-[#B5C5BC]">
                          {items.length} opération(s)
                        </p>
                      </div>
                    </header>

                    {items.length === 0 ? (
                      <div className="py-8 px-4 text-center text-xs text-[#B5C5BC]">
                        Aucun revenu enregistré dans cette catégorie pour la période sélectionnée.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#263A30]">
                        {items.map((item) => {
                          const dateStr = formatOperationDate(item.tx.createdAt);
                          const timeStr = formatOperationTime(item.tx.createdAt);
                          const statusColor =
                            item.statusTone === 'success'
                              ? 'text-[#34D399]'
                              : item.statusTone === 'error'
                              ? 'text-red-300'
                              : 'text-[#FCD34D]';

                          return (
                            <article
                              key={item.tx.id}
                              className="px-4 py-3.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <p className="text-xs font-semibold text-white">
                                  {item.categoryLabel}
                                </p>
                                <p className="text-xs text-[#B5C5BC] truncate">
                                  {item.detailLabel}
                                </p>
                                <p className="text-[11px] font-mono-num text-[#B5C5BC]/80">
                                  {dateStr} · {timeStr}
                                </p>
                              </div>

                              <div className="text-right shrink-0 space-y-1">
                                <p className="font-mono-num text-sm sm:text-base font-bold text-[#10B981]">
                                  +{formatFCFA(item.tx.amount)}
                                </p>
                                <p className={`text-[11px] font-semibold ${statusColor}`}>
                                  {item.statusLabel}
                                </p>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* ONGLET 2 : HISTORIQUE DES RETRAITS                                  */}
      {/* =================================================================== */}
      {activeTab === 'withdrawals' && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-gradient-to-r from-[#14251C] to-[#101C16] text-white p-4 border border-[#263A30] flex items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <p className="text-xs text-[#B5C5BC]">Total retraits validés / payés</p>
              <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">
                {formatFCFA(withdrawalStats.paidOrApprovedTotal)}
              </p>
            </div>
            <div className="text-right shrink-0 space-y-0.5">
              <p className="font-mono-num text-lg font-semibold text-[#10B981]">
                {withdrawalStats.totalCount}
              </p>
              <p className="text-[11px] text-[#B5C5BC]">demande(s)</p>
            </div>
          </section>

          {/* Filtre par statut de retrait */}
          <div className="rounded-2xl bg-[#14251C] border border-[#263A30] p-2.5 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {(
              [
                { id: 'all' as const, label: `Tous (${withdrawalStats.totalCount})` },
                {
                  id: 'pending' as const,
                  label: `En attente (${withdrawalStats.pendingCount})`,
                },
                {
                  id: 'approved' as const,
                  label: `Approuvé (${withdrawalStats.approvedCount})`,
                },
                { id: 'paid' as const, label: `Payé (${withdrawalStats.paidCount})` },
                {
                  id: 'rejected' as const,
                  label: `Refusé (${withdrawalStats.rejectedCount})`,
                },
              ] as const
            ).map((st) => {
              const active = withdrawalStatusFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setWithdrawalStatusFilter(st.id)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#079B70] text-white border-[#10B981]'
                      : 'bg-[#101C16] text-[#B5C5BC] border-[#263A30] hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>

          {loadingTab === 'withdrawals' && allWithdrawals.length === 0 ? (
            <div className="rounded-2xl bg-[#14251C] border border-[#263A30] py-12 px-4 text-center text-xs sm:text-sm text-[#B5C5BC]">
              Chargement de votre historique des retraits...
            </div>
          ) : filteredWithdrawals.length === 0 ? (
            <div className="rounded-2xl bg-[#14251C] border border-[#263A30] py-12 px-4 text-center text-xs sm:text-sm text-[#B5C5BC]">
              Aucune demande de retrait dans cette catégorie.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredWithdrawals.map((tx) => {
                const statusInfo = getWithdrawalStatusDisplay(tx);
                const netAmount =
                  tx.netAmount != null && tx.netAmount > 0 && tx.netAmount <= tx.amount
                    ? Math.round(tx.netAmount)
                    : Math.round(tx.amount * (1 - WITHDRAWAL_FEE_RATE));
                const feeAmount = Math.max(0, Math.round(tx.amount - netAmount));
                const dateStr = formatOperationDate(tx.createdAt);
                const timeStr = formatOperationTime(tx.createdAt);

                const statusStyles =
                  statusInfo.key === 'paid'
                    ? 'bg-[#079B70]/20 text-[#34D399] border-[#10B981]/35'
                    : statusInfo.key === 'approved'
                    ? 'bg-sky-500/15 text-sky-300 border-sky-400/35'
                    : statusInfo.key === 'rejected'
                    ? 'bg-red-500/15 text-red-300 border-red-400/35'
                    : 'bg-amber-500/15 text-[#FCD34D] border-amber-400/35';

                const StatusIcon =
                  statusInfo.key === 'paid' || statusInfo.key === 'approved'
                    ? CheckCircle2
                    : statusInfo.key === 'rejected'
                    ? XCircle
                    : Clock;

                return (
                  <article
                    key={tx.id}
                    className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 space-y-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#101C16] border border-[#263A30] text-[#10B981] flex items-center justify-center shrink-0">
                          <ArrowUpRight className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-mono-num text-base sm:text-lg font-bold text-white">
                            {formatFCFA(tx.amount)}
                          </p>
                          <p className="text-[11px] font-mono-num text-[#B5C5BC]">
                            Net à recevoir : {formatFCFA(netAmount)} · Frais{' '}
                            {Math.round(WITHDRAWAL_FEE_RATE * 100)} % : {formatFCFA(feeAmount)}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 ${statusStyles}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{statusInfo.label}</span>
                      </span>
                    </div>

                    <dl className="pt-2.5 border-t border-[#263A30] grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                      <div className="flex items-center justify-between sm:block gap-2">
                        <dt className="text-[#B5C5BC] sm:text-[11px]">Moyen de paiement</dt>
                        <dd className="font-medium text-white truncate">
                          {tx.method || 'Mobile Money'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between sm:block gap-2">
                        <dt className="text-[#B5C5BC] sm:text-[11px]">
                          Numéro destinataire
                        </dt>
                        <dd className="font-mono-num font-medium text-white truncate">
                          {tx.phoneOrAccount || '—'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between sm:block gap-2">
                        <dt className="text-[#B5C5BC] sm:text-[11px]">
                          Identifiant transaction
                        </dt>
                        <dd className="font-mono-num text-[#B5C5BC] truncate">
                          {tx.reference || tx.id}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between sm:block gap-2">
                        <dt className="text-[#B5C5BC] sm:text-[11px]">Date et heure</dt>
                        <dd className="font-mono-num text-[#B5C5BC]">
                          {dateStr} · {timeStr}
                        </dd>
                      </div>
                    </dl>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* ONGLET 3 : HISTORIQUE DES DÉPÔTS (INDÉPENDANT)                      */}
      {/* =================================================================== */}
      {activeTab === 'deposits' && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-gradient-to-r from-[#14251C] to-[#101C16] text-white p-4 border border-[#263A30] flex items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <p className="text-xs text-[#B5C5BC]">Total dépôts confirmés</p>
              <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">
                {formatFCFA(depositSummary.confirmedTotal)}
              </p>
            </div>
            <div className="text-right shrink-0 space-y-0.5">
              <p className="font-mono-num text-lg font-semibold text-[#10B981]">
                {depositSummary.totalCount}
              </p>
              <p className="text-[11px] text-[#B5C5BC]">dépôt(s)</p>
            </div>
          </section>

          {loadingTab === 'deposits' && allDeposits.length === 0 ? (
            <div className="rounded-2xl bg-[#14251C] border border-[#263A30] py-12 px-4 text-center text-xs sm:text-sm text-[#B5C5BC]">
              Chargement de votre historique des dépôts...
            </div>
          ) : allDeposits.length === 0 ? (
            <div className="rounded-2xl bg-[#14251C] border border-[#263A30] py-12 px-4 text-center text-xs sm:text-sm text-[#B5C5BC] space-y-2">
              <Wallet className="w-6 h-6 text-[#10B981] mx-auto" />
              <p>Aucun dépôt enregistré pour le moment.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {allDeposits.map((tx) => {
                const statusInfo = getDepositStatusDisplay(tx);
                const dateStr = formatOperationDate(tx.createdAt);
                const timeStr = formatOperationTime(tx.createdAt);

                const statusStyles =
                  statusInfo.key === 'confirmed'
                    ? 'bg-[#079B70]/20 text-[#34D399] border-[#10B981]/35'
                    : statusInfo.key === 'failed'
                    ? 'bg-red-500/15 text-red-300 border-red-400/35'
                    : 'bg-amber-500/15 text-[#FCD34D] border-amber-400/35';

                return (
                  <article
                    key={tx.id}
                    className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 space-y-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#101C16] border border-[#263A30] text-[#10B981] flex items-center justify-center shrink-0">
                          <ArrowDownLeft className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-mono-num text-base sm:text-lg font-bold text-white">
                            {formatFCFA(tx.amount)}
                          </p>
                          <p className="text-xs text-[#B5C5BC] truncate">
                            {tx.method || 'Mobile Money'}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 ${statusStyles}`}
                      >
                        {statusInfo.label}
                      </span>
                    </div>

                    <div className="pt-2.5 border-t border-[#263A30] flex flex-wrap items-center justify-between gap-2 text-xs text-[#B5C5BC]">
                      <span className="font-mono-num truncate">
                        Réf : {tx.reference || tx.id}
                      </span>
                      <span className="font-mono-num shrink-0">
                        {dateStr} · {timeStr}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
