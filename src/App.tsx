import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  CalendarCheck,
  CheckCircle2,
  Copy,
  CreditCard,
  Headphones,
  Home,
  Shield,
  SunMedium,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import {
  BRAND_IMAGES,
  MISSIONS_CATALOG,
  computeContractMetrics,
  formatCountdownToMidnight,
  formatFCFA,
  formatShortDate,
  getMsUntilMidnight,
  getTodayKey,
  getTransactionTypeLabel,
  getUnitDailyIncome,
  maskPhoneNumber,
} from './constants';
import type { HistorySectionTab } from './lib/historyUtils';
import type { AccountSubView, SolarUnit, TabId } from './types';
import { useHeliosStore } from './store/useHeliosStore';
import { AuthScreen } from './components/AuthScreen';
import { BrandMark } from './components/BrandMark';
import { ResilientImage } from './components/ResilientImage';
import {
  InviteModal,
  PurchaseUnitModal,
  QuickHelpModal,
  RechargeModal,
  WithdrawModal,
} from './components/Modals';
import { AccountSection } from './components/AccountSection';
import { AdminConsole } from './components/AdminConsole';

export default function App() {
  const initialInviteCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('code') || '').trim().toUpperCase();
  }, []);

  const {
    authLoading,
    schemaMissing,
    userProfile,
    contracts,
    transactions,
    referrals,
    level1InvestorsCount: serverLevel1InvestorsCount,
    units,
    settings,
    giftCodes,
    isAdmin,
    allUsers,
    allTransactions,
    allContracts,
    allReferrals,
    withdrawalBlockReason,
    toast,
    notify,
    refreshWorkspace,
    submitPhoneAuth,
    logout,
    performDailyCheckin,
    claimMissionReward,
    initiateAutoDeposit,
    confirmAutoDepositOtp,
    retryAutoDeposit,
    verifyAutoDeposit,
    fetchSasPayConfigCheck,
    fetchSasPayRates,
    submitWithdrawal,
    purchaseSolarUnit,
    updateWithdrawalAccount,
    changePassword,
    redeemGiftCode,
    adminSaveUnit,
    adminResetCatalog,
    adminProcessTransaction,
    adminAdjustBalance,
    adminGiftUnit,
    adminSaveGiftCode,
    adminSaveSettings,
  } = useHeliosStore();

  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [accountSubView, setAccountSubView] = useState<AccountSubView>('menu');
  const [historyFilter, setHistoryFilter] = useState<HistorySectionTab>('revenues');

  // Team detail state
  const [showTeamDetails, setShowTeamDetails] = useState(false);
  const [teamLevelTab, setTeamLevelTab] = useState<1 | 2 | 3>(1);

  // Modals
  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [selectedUnit, setSelectedUnit] = useState<SolarUnit | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);

  // Check-in live countdown
  const [msUntilMidnight, setMsUntilMidnight] = useState(getMsUntilMidnight());
  const [checkingIn, setCheckingIn] = useState(false);
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setMsUntilMidnight(getMsUntilMidnight());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!userProfile) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment') !== 'return') return;

    const txFromUrl = (params.get('tx') || '').trim();
    let txFromStorage = '';
    try {
      txFromStorage = (window.sessionStorage.getItem('hv_pending_deposit_tx') || '').trim();
      window.sessionStorage.removeItem('hv_pending_deposit_tx');
    } catch {
      // Ignorer si sessionStorage indisponible
    }
    const txId = txFromUrl || txFromStorage;

    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // Ignorer
    }

    if (!txId) {
      notify('Retour de paiement détecté : actualisation de votre solde...');
      void refreshWorkspace();
      return;
    }

    let cancelled = false;
    void verifyAutoDeposit(txId)
      .then((res) => {
        if (cancelled) return;
        if (res.status === 'PENDING') {
          notify('Paiement en cours de validation : votre solde sera crédité sous peu.');
          setTimeout(() => {
            if (!cancelled) void verifyAutoDeposit(txId).catch(() => undefined);
          }, 4000);
        } else if (res.status === 'FAILED' || res.status === 'CANCELLED') {
          notify('Le paiement n’a pas abouti ou a été annulé.');
        }
      })
      .catch(() => {
        if (!cancelled) void refreshWorkspace();
      });

    return () => {
      cancelled = true;
    };
  }, [userProfile, notify, refreshWorkspace, verifyAutoDeposit]);

  const activeCatalog = useMemo(() => {
    return [...units]
      .filter((u) => u.visibility === 'public' && (u.status === 'active' || isAdmin))
      .sort((a, b) => a.minInvestment - b.minInvestment);
  }, [units, isAdmin]);

  const enrichedContracts = useMemo(() => {
    const now = Date.now();
    return contracts
      .map((inv) => ({ inv, metrics: computeContractMetrics(inv, now) }))
      .sort((a, b) =>
        a.metrics.isExpired === b.metrics.isExpired
          ? b.inv.amount - a.inv.amount
          : a.metrics.isExpired
          ? 1
          : -1
      );
  }, [contracts]);

  const activeContractsCount = useMemo(
    () => enrichedContracts.filter((c) => !c.metrics.isExpired).length,
    [enrichedContracts]
  );

  const dailyRateTotal = useMemo(
    () =>
      enrichedContracts
        .filter((c) => !c.metrics.isExpired)
        .reduce((sum, c) => sum + c.metrics.dailyIncome, 0),
    [enrichedContracts]
  );

  const ownershipByUnit = useMemo(() => {
    const map: Record<
      string,
      { activeCount: number; expiredCount: number; maxDaysRemaining: number }
    > = {};
    for (const { inv, metrics } of enrichedContracts) {
      const prev = map[inv.projectId] || {
        activeCount: 0,
        expiredCount: 0,
        maxDaysRemaining: 0,
      };
      if (metrics.isExpired) {
        prev.expiredCount += 1;
      } else {
        prev.activeCount += 1;
        prev.maxDaysRemaining = Math.max(prev.maxDaysRemaining, metrics.daysRemaining);
      }
      map[inv.projectId] = prev;
    }
    return map;
  }, [enrichedContracts]);

  const teamStats = useMemo(() => {
    const lv1 = referrals.filter((r) => !r.level || r.level === 1);
    const lv2 = referrals.filter((r) => r.level === 2);
    const lv3 = referrals.filter((r) => r.level === 3);
    const sumComm = (arr: typeof referrals) =>
      arr.reduce((s, r) => s + Math.round(r.commissionEarned || 0), 0);

    return {
      1: lv1,
      2: lv2,
      3: lv3,
      totalUsers: lv1.length + lv2.length + lv3.length,
      revenue: {
        1: sumComm(lv1),
        2: sumComm(lv2),
        3: sumComm(lv3),
      },
      totalRevenue: sumComm(referrals),
    };
  }, [referrals]);

  const level1InvestorsCount = useMemo(() => {
    const localCount = teamStats[1].filter((r) => {
      if (r.status === 'rewarded' || (r.commissionEarned || 0) > 0) return true;
      const foundUser = allUsers.find((u) => u.uid === r.referredUid);
      return Boolean(foundUser && (foundUser.totalInvested || 0) > 0);
    }).length;
    return Math.max(serverLevel1InvestorsCount, localCount);
  }, [teamStats, allUsers, serverLevel1InvestorsCount]);

  const checkedInToday = userProfile?.lastCheckinDate === getTodayKey();

  const handleCheckin = async () => {
    if (checkingIn || checkedInToday) return;
    setCheckingIn(true);
    try {
      await performDailyCheckin();
    } finally {
      setCheckingIn(false);
    }
  };

  const handleClaimMission = async (missionId: string) => {
    if (claimingMissionId) return;
    setClaimingMissionId(missionId);
    try {
      await claimMissionReward(missionId);
    } finally {
      setClaimingMissionId(null);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0D2621] text-white flex flex-col items-center justify-center gap-5 p-6">
        <BrandMark light />
        <div className="w-44 h-1 rounded-full bg-white/15 overflow-hidden">
          <div className="w-1/2 h-full bg-[#F59E0B] rounded-full animate-pulse" />
        </div>
        <p className="text-xs text-white/75 tracking-wide">
          Ouverture de votre espace HELIOS VOLTA...
        </p>
      </div>
    );
  }

  if (!userProfile) {
    return (
      <>
        {toast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-md w-[92%] px-4 py-3 rounded-2xl bg-[#0D2621] text-white shadow-lg border border-[#047857]/50 flex items-center gap-2.5 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
            <span>{toast}</span>
          </div>
        )}
        <AuthScreen
          initialInvitationCode={initialInviteCode}
          schemaMissing={schemaMissing}
          onSubmitPhoneAuth={submitPhoneAuth}
        />
      </>
    );
  }

  const inviteCode = userProfile.referralCode || 'HV-215980';
  const inviteLink = `${window.location.origin}/?code=${encodeURIComponent(inviteCode)}`;

  return (
    <div className="min-h-screen bg-[#DFEFE6] text-[#10241C] pb-24 md:pb-12">
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-md w-[92%] px-4 py-3 rounded-2xl bg-[#0D2621] text-white shadow-lg border border-[#047857]/50 flex items-center gap-2.5 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Clean 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#EDF7F2]/95 backdrop-blur-md border-b border-[#C3DFCF]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveTab('home');
              setShowTeamDetails(false);
            }}
            className="text-left focus:outline-none cursor-pointer shrink-0"
          >
            <BrandMark />
          </button>

          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#52605B]"
          >
            {[
              { id: 'home' as const, label: 'Accueil' },
              { id: 'projects' as const, label: 'Catalogue' },
              { id: 'investments' as const, label: 'Mes unités' },
              { id: 'team' as const, label: 'Équipe' },
              { id: 'account' as const, label: 'Compte' },
            ].map((item) => {
              const isActive =
                activeTab === item.id ||
                (item.id === 'home' &&
                  (activeTab === 'checkin' || activeTab === 'missions')) ||
                (item.id === 'account' && activeTab === 'admin');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.id === 'account') setAccountSubView('menu');
                    if (item.id === 'team') setShowTeamDetails(false);
                  }}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[#0D2621] border-[#047857]'
                      : 'border-transparent hover:text-[#0D2621]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className="min-h-[40px] px-4 py-2 hv-primary-btn text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Shield className="w-4 h-4" />
                <span>Administration</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setDepositOpen(true)}
                className="min-h-[40px] px-4 py-2 hv-primary-btn text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Recharger
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {activeTab === 'home' && (() => {
          const totalWithdrawn = transactions
            .filter(
              (tx) =>
                tx.type === 'withdrawal' &&
                (tx.status === 'completed' || tx.status === 'approved')
            )
            .reduce((sum, tx) => sum + tx.amount, 0);

          const tickerText =
            transactions.length > 0
              ? `${getTransactionTypeLabel(transactions[0].type)} ${formatFCFA(
                  transactions[0].amount
                )} · ${settings.announcement}`
              : settings.announcement;

          return (
            <main className="rounded-3xl bg-[#0A1310] text-white overflow-hidden border border-[#192F26] shadow-xl pb-4">
              {/* Bannière Héro 3D + barre d'actions rapide superposée en bas */}
              <section className="relative h-60 sm:h-72 md:h-80 bg-[#0D2621]">
                <ResilientImage
                  src={BRAND_IMAGES.hero}
                  alt="Gamme solaire autonome HELIOS VOLTA"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07110E] via-[#0D2621]/25 to-black/20" />

                <div className="absolute top-4 left-4 sm:top-5 sm:left-6">
                  <p className="text-[11px] font-semibold tracking-wider uppercase text-[#34D399]">
                    HELIOS VOLTA · Énergie Solaire LFP
                  </p>
                </div>

                {/* 4 Actions rapides superposées sur le bas du héro */}
                <div
                  aria-label="Actions rapides"
                  className="absolute inset-x-0 bottom-0 bg-[#0B1713]/82 backdrop-blur-md border-t border-white/10 grid grid-cols-4"
                >
                  {[
                    {
                      label: 'Dépôt',
                      icon: Wallet,
                      action: () => setDepositOpen(true),
                    },
                    {
                      label: 'Retrait',
                      icon: CreditCard,
                      action: () => setWithdrawOpen(true),
                    },
                    {
                      label: 'Aide',
                      icon: Headphones,
                      action: () => setHelpOpen(true),
                    },
                    {
                      label: 'Pointage',
                      icon: CalendarCheck,
                      action: () => setActiveTab('checkin'),
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={item.action}
                        className="min-h-[68px] py-2.5 px-1 flex flex-col items-center justify-center gap-1.5 hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <Icon className="w-6 h-6 text-white stroke-[1.9]" />
                        <span className="text-xs font-medium text-white whitespace-nowrap">
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Barre de notification / annonce défilante */}
              <section
                aria-label="Annonce et activité récente"
                className="mx-3 sm:mx-5 mt-3 rounded-xl bg-[#0E1B16] border border-[#2A473B] px-3.5 py-2.5 flex items-center gap-3 overflow-hidden"
              >
                <Bell className="w-5 h-5 text-white shrink-0" />
                <div className="flex-1 min-w-0 overflow-hidden whitespace-nowrap text-xs sm:text-sm text-white/90">
                  <div className="hv-marquee-track">
                    <span className="pr-12">{tickerText}</span>
                    <span className="pr-12" aria-hidden="true">
                      {tickerText}
                    </span>
                  </div>
                </div>
              </section>

              {/* Bloc Aperçu Bento + Bannière Notre mission */}
              <section
                aria-label="Aperçu financier"
                className="mx-3 sm:mx-5 mt-3.5 rounded-2xl bg-[#11201A] border border-[#1F372D] overflow-hidden"
              >
                <div className="bg-gradient-to-r from-[#047857] via-[#059669] to-[#10B981] px-5 py-3">
                  <h2 className="text-base sm:text-lg font-semibold font-display text-white">
                    Aperçu
                  </h2>
                </div>

                <div className="p-3 sm:p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    {/* Grande carte gauche : Solde */}
                    <button
                      type="button"
                      onClick={() => setDepositOpen(true)}
                      className="relative min-h-[224px] sm:min-h-[260px] rounded-xl overflow-hidden border border-[#1F372D] bg-[#0D2621] text-left group cursor-pointer"
                    >
                      <ResilientImage
                        src={BRAND_IMAGES.nomad}
                        alt="Solde HELIOS VOLTA"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#04100C]/95 via-[#071D15]/55 to-transparent flex flex-col justify-end p-3.5 sm:p-4">
                        <p className="text-[17px] sm:text-2xl font-mono-num font-bold text-white leading-tight break-words">
                          {formatFCFA(userProfile.balance)}
                        </p>
                        <p className="text-xs sm:text-base font-medium text-white/95 mt-1">
                          Solde
                        </p>
                      </div>
                    </button>

                    {/* Colonne droite : Cumulé + Retrait */}
                    <div className="flex flex-col gap-3">
                      <button
                        type="button"
                        onClick={() => setActiveTab('investments')}
                        className="relative flex-1 min-h-[106px] sm:min-h-[124px] rounded-xl overflow-hidden border border-[#1F372D] bg-[#0D2621] text-left group cursor-pointer"
                      >
                        <ResilientImage
                          src={BRAND_IMAGES.hybrid}
                          alt="Cumul des revenus HELIOS VOLTA"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#04100C]/94 via-[#071D15]/55 to-black/20 flex flex-col justify-end p-3 sm:p-4">
                          <p className="text-[15px] sm:text-2xl font-mono-num font-bold text-white leading-tight break-words">
                            {formatFCFA(userProfile.totalEarned)}
                          </p>
                          <p className="text-xs sm:text-sm font-medium text-white/95 mt-1">
                            Cumulé
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setWithdrawOpen(true)}
                        className="relative flex-1 min-h-[106px] sm:min-h-[124px] rounded-xl overflow-hidden border border-[#1F372D] bg-[#0D2621] text-left group cursor-pointer"
                      >
                        <ResilientImage
                          src={BRAND_IMAGES.ultraLfp}
                          alt="Retraits HELIOS VOLTA"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#04100C]/94 via-[#071D15]/55 to-black/20 flex flex-col justify-end p-3 sm:p-4">
                          <p className="text-[15px] sm:text-2xl font-mono-num font-bold text-white leading-tight break-words">
                            {formatFCFA(totalWithdrawn)}
                          </p>
                          <p className="text-xs sm:text-sm font-medium text-white/95 mt-1">
                            Retrait
                          </p>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Bannière inférieure : Notre mission + bouton ALLER */}
                  <button
                    type="button"
                    onClick={() => setActiveTab('missions')}
                    className="relative w-full min-h-[92px] sm:h-28 rounded-xl overflow-hidden border border-[#1F372D] flex items-center justify-between gap-3 px-4 sm:px-6 py-3 text-left group cursor-pointer"
                  >
                    <ResilientImage
                      src={BRAND_IMAGES.showroom}
                      alt="Notre mission HELIOS VOLTA"
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#047857]/92 via-[#065F46]/78 to-[#0B221A]/75" />

                    <div className="relative z-10 min-w-0">
                      <p className="text-base sm:text-xl font-semibold font-display text-white">
                        Notre mission
                      </p>
                      <p className="text-xs sm:text-sm text-white/90 mt-0.5">
                        Plus de récompenses
                      </p>
                    </div>

                    <span className="relative z-10 px-5 py-2.5 rounded-xl bg-white text-[#047857] text-xs sm:text-sm font-bold tracking-wide whitespace-nowrap shadow-md group-hover:scale-105 transition-transform shrink-0">
                      ALLER
                    </span>
                  </button>
                </div>
              </section>
            </main>
          );
        })()}

        {activeTab === 'projects' && (
          <main className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold font-display text-[#0D2621]">
                  Catalogue solaire HELIOS VOLTA
                </h1>
                <p className="text-xs sm:text-sm text-[#52605B]">
                  Cycles de 90 jours · Versement automatique toutes les 24 heures
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:w-auto">
                <button
                  type="button"
                  onClick={() => setActiveTab('investments')}
                  className="min-h-[48px] px-4 py-2 rounded-xl bg-[#EBF6F0] border border-[#C3DFCF] hover:border-[#047857] text-left cursor-pointer"
                >
                  <span className="block text-[11px] text-[#52605B]">Mes unités</span>
                  <span className="font-mono-num text-sm font-semibold text-[#0D2621]">
                    {activeContractsCount} active(s)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('investments')}
                  className="min-h-[48px] px-4 py-2 rounded-xl bg-[#EBF6F0] border border-[#C3DFCF] hover:border-[#047857] text-left cursor-pointer"
                >
                  <span className="block text-[11px] text-[#52605B]">Mes revenus</span>
                  <span className="font-mono-num text-sm font-semibold text-[#047857]">
                    {formatFCFA(userProfile.totalEarned)}
                  </span>
                </button>
              </div>
            </div>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeCatalog.map((unit) => {
                const daily = getUnitDailyIncome(unit);
                const duration = unit.durationDays || 90;
                const totalCycle = daily * duration;
                const own = ownershipByUnit[unit.id];
                return (
                  <article
                    key={unit.id}
                    className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-2xs"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-[#D6EBE0] shrink-0">
                        <ResilientImage
                          src={unit.imageUrl}
                          alt={unit.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="text-base sm:text-lg font-semibold font-display text-[#0D2621] leading-snug">
                          {unit.title}
                        </h2>
                        <p className="text-xs text-[#52605B] mt-1 leading-relaxed">
                          {unit.category} · {unit.location}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#D2E8DC] space-y-2 text-xs sm:text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#52605B]">Prix unitaire</span>
                        <span className="font-mono-num font-semibold text-[#0D2621] whitespace-nowrap">
                          {formatFCFA(unit.minInvestment)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#52605B]">Durée du cycle</span>
                        <span className="font-mono-num text-[#182420] whitespace-nowrap">
                          {duration} jours
                          {own && own.activeCount > 0 ? ` (×${own.activeCount})` : ''}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#52605B]">Revenu quotidien</span>
                        <span className="font-mono-num font-semibold text-[#047857] whitespace-nowrap">
                          +{formatFCFA(daily)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#52605B]">Revenu total</span>
                        <span className="font-mono-num font-semibold text-[#B45309] whitespace-nowrap">
                          {formatFCFA(totalCycle)}
                        </span>
                      </div>
                    </div>

                    {unit.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUnit(unit);
                          setPurchaseOpen(true);
                        }}
                        className="min-h-[44px] w-full hv-primary-btn text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        Activer cette unité
                      </button>
                    ) : (
                      <span className="min-h-[44px] flex items-center justify-center rounded-xl bg-[#D6EBE0] text-xs font-medium text-[#52605B]">
                        Bientôt disponible
                      </span>
                    )}
                  </article>
                );
              })}
            </section>
          </main>
        )}

        {activeTab === 'investments' && (
          <main className="space-y-5">
            <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setActiveTab('projects')}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#182420] hover:bg-[#CEE6D9] cursor-pointer"
                aria-label="Retour au catalogue"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-base font-semibold font-display text-[#0D2621]">
                Mes unités solaires
              </h1>
              <div className="w-11" />
            </div>

            <section className="grid grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#0D2621] text-white p-5 text-center">
                <p className="text-2xl sm:text-3xl font-mono-num font-semibold text-[#F59E0B]">
                  {activeContractsCount}
                </p>
                <p className="text-xs text-white/80 mt-1">Unités actives</p>
              </div>
              <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-5 text-center">
                <p className="text-xl sm:text-3xl font-mono-num font-semibold text-[#047857]">
                  {formatFCFA(userProfile.totalEarned)}
                </p>
                <p className="text-xs text-[#52605B] mt-1">Revenus cumulés</p>
              </div>
            </section>

            {enrichedContracts.length === 0 ? (
              <section className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] py-14 px-6 text-center space-y-4">
                <p className="text-sm text-[#52605B]">
                  Vous n’avez pas encore activé d’unité solaire.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('projects')}
                  className="min-h-[44px] px-6 hv-primary-btn text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Explorer le catalogue
                </button>
              </section>
            ) : (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {enrichedContracts.map(({ inv, metrics }) => {
                  const sourceUnit =
                    units.find((u) => u.id === inv.projectId) || units[0];
                  return (
                    <article
                      key={inv.id}
                      className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-4 flex items-center gap-4"
                    >
                      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-[#D6EBE0] shrink-0">
                        <ResilientImage
                          src={sourceUnit?.imageUrl || BRAND_IMAGES.nomad}
                          alt={inv.projectTitle}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-sm sm:text-base font-semibold text-[#0D2621] truncate">
                            {inv.projectTitle}
                          </h2>
                          <span
                            className={`text-xs font-medium shrink-0 ${
                              metrics.isExpired ? 'text-[#52605B]' : 'text-[#047857]'
                            }`}
                          >
                            {metrics.displayStatus}
                          </span>
                        </div>
                        <div className="space-y-0.5 text-xs text-[#374140]">
                          <p>
                            Prix :{' '}
                            <span className="font-mono-num font-semibold">
                              {formatFCFA(inv.amount)}
                            </span>
                          </p>
                          <p>
                            Revenu quotidien :{' '}
                            <span className="font-mono-num font-semibold text-[#047857]">
                              +{formatFCFA(metrics.dailyIncome)}
                            </span>
                          </p>
                          <p>
                            Durée restante :{' '}
                            <span className="font-mono-num">
                              {metrics.daysRemaining} / {metrics.durationDays} jours
                            </span>
                          </p>
                          <p>
                            Cumulé :{' '}
                            <span className="font-mono-num font-semibold text-[#B45309]">
                              {formatFCFA(metrics.totalEarnedSoFar)}
                            </span>
                          </p>
                        </div>
                        {metrics.isExpired && sourceUnit && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedUnit(sourceUnit);
                              setPurchaseOpen(true);
                            }}
                            className="min-h-[38px] px-4 hv-primary-btn text-xs font-medium cursor-pointer"
                          >
                            Renouveler
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </main>
        )}

        {activeTab === 'missions' && (
          <main className="space-y-4">
            <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#182420] hover:bg-[#CEE6D9] cursor-pointer"
                aria-label="Retour"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-base font-semibold font-display text-[#0D2621]">
                Centre des missions
              </h1>
              <div className="w-11" />
            </div>

            <section className="rounded-2xl bg-[#0D2621] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-lg">
                <p className="text-xs font-medium text-[#F59E0B]">
                  Programme partenaires · Niveau 1
                </p>
                <h2 className="text-2xl font-semibold font-display">
                  Débloquez vos primes de parrainage
                </h2>
                <p className="text-xs sm:text-sm text-white/80">
                  Vous comptez actuellement{' '}
                  <strong className="font-mono-num text-white">
                    {level1InvestorsCount}
                  </strong>{' '}
                  partenaire(s) actif(s) de niveau 1.
                </p>
              </div>
              <div className="w-full sm:w-44 h-28 rounded-xl overflow-hidden bg-[#13382F] shrink-0">
                <ResilientImage
                  src={BRAND_IMAGES.showroom}
                  alt="Showroom HELIOS VOLTA"
                  className="w-full h-full object-cover"
                />
              </div>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {MISSIONS_CATALOG.map((mission) => {
                const progress = Math.min(mission.target, level1InvestorsCount);
                const pct = Math.min(100, Math.round((progress / mission.target) * 100));
                const claimed = userProfile.claimedMissions.includes(mission.id);
                const ready = progress >= mission.target && !claimed;
                return (
                  <article
                    key={mission.id}
                    className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#D6EBE0] text-[#047857] flex items-center justify-center shrink-0">
                          <Award className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-base font-semibold text-[#0D2621]">
                            {mission.title}
                          </h3>
                          <p className="text-xs text-[#52605B] mt-0.5">
                            {mission.description}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono-num text-sm font-semibold text-[#B45309] whitespace-nowrap">
                        +{formatFCFA(mission.reward)}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="h-2 w-full rounded-full bg-[#D6EBE0] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#047857] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-mono-num text-[#52605B]">
                          {progress} / {mission.target} partenaires
                        </span>
                        {claimed ? (
                          <span className="text-xs font-medium text-[#047857]">
                            Réclamé ✓
                          </span>
                        ) : ready ? (
                          <button
                            type="button"
                            disabled={claimingMissionId === mission.id}
                            onClick={() => handleClaimMission(mission.id)}
                            className="min-h-[38px] px-4 hv-primary-btn text-xs font-semibold cursor-pointer"
                          >
                            {claimingMissionId === mission.id
                              ? 'Validation...'
                              : 'Réclamer'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setInviteOpen(true)}
                            className="min-h-[38px] px-4 rounded-xl bg-[#D6EBE0] hover:bg-[#CEE6D9] text-xs font-medium text-[#182420] cursor-pointer"
                          >
                            Inviter
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          </main>
        )}

        {activeTab === 'checkin' && (
          <main className="space-y-4">
            <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] px-4 py-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#182420] hover:bg-[#CEE6D9] cursor-pointer"
                aria-label="Retour"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-base font-semibold font-display text-[#0D2621]">
                Pointage quotidien
              </h1>
              <div className="w-11" />
            </div>

            <section className="relative h-52 sm:h-60 rounded-3xl overflow-hidden bg-[#0D2621]">
              <ResilientImage
                src={BRAND_IMAGES.showroom}
                alt="Bonus de pointage HELIOS VOLTA"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0D2621]/95 via-[#0D2621]/60 to-transparent flex flex-col items-center justify-end pb-7 px-4 text-center text-white">
                <p className="text-xs text-white/80">Bonus de pointage cumulé</p>
                <p className="text-3xl sm:text-4xl font-mono-num font-semibold text-[#F59E0B] mt-1">
                  {formatFCFA(userProfile.checkinTotal || 0)}
                </p>
              </div>
            </section>

            <section className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#D2E8DC]">
                <div>
                  <p className="text-xs text-[#52605B]">Récompense quotidienne</p>
                  <p className="text-2xl font-mono-num font-semibold text-[#047857] mt-0.5">
                    +{formatFCFA(30)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52605B]">Jours validés</p>
                  <p className="text-2xl font-mono-num font-semibold text-[#0D2621] mt-0.5">
                    {userProfile.checkinDays || 0} jours
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCheckin}
                  disabled={checkingIn || checkedInToday}
                  className={`min-h-[48px] px-6 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                    checkedInToday
                      ? 'bg-[#D6EBE0] text-[#52605B] cursor-not-allowed'
                      : 'hv-primary-btn cursor-pointer'
                  }`}
                >
                  {checkingIn
                    ? 'Validation...'
                    : checkedInToday
                    ? `Prochain à 00h00 (${formatCountdownToMidnight(msUntilMidnight)})`
                    : `Pointer (+${formatFCFA(30)})`}
                </button>
              </div>

              <div className="space-y-1.5 text-xs sm:text-sm text-[#52605B]">
                <p>1. Récompense de présence quotidienne : {formatFCFA(30)}.</p>
                <p>2. Le compteur se réinitialise chaque jour à 00h00 (minuit).</p>
                <p>3. Une seule validation est autorisée par journée.</p>
              </div>
            </section>

            <section className="rounded-2xl bg-[#0D2621] text-white p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm sm:text-base font-semibold font-display">
                  Découvrez nos unités solaires
                </p>
                <p className="text-xs text-white/75 mt-0.5">
                  Multipliez vos revenus quotidiens automatiques sur 90 jours.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('projects')}
                className="min-h-[42px] px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0D2621] text-xs font-semibold shrink-0 cursor-pointer"
              >
                Catalogue
              </button>
            </section>
          </main>
        )}

        {activeTab === 'team' && (
          <main className="space-y-4">
            {showTeamDetails ? (
              <section className="space-y-3">
                <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] px-4 py-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowTeamDetails(false)}
                    className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#182420] hover:bg-[#CEE6D9] cursor-pointer"
                    aria-label="Retour"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <h1 className="text-base font-semibold font-display text-[#0D2621]">
                    Détails de l’équipe
                  </h1>
                  <div className="w-11" />
                </div>

                <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] grid grid-cols-3 overflow-hidden">
                  {([1, 2, 3] as const).map((lv) => {
                    const list = teamStats[lv];
                    const activeCount = list.filter(
                      (r) => (r.commissionEarned || 0) > 0 || r.status === 'rewarded'
                    ).length;
                    const selected = teamLevelTab === lv;
                    return (
                      <button
                        key={lv}
                        type="button"
                        onClick={() => setTeamLevelTab(lv)}
                        className={`min-h-[58px] py-2.5 px-2 flex flex-col items-center justify-center border-b-2 transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#047857] text-[#0D2621]'
                            : 'border-transparent text-[#52605B]'
                        }`}
                      >
                        <span className="font-mono-num text-sm font-semibold">
                          {activeCount}
                        </span>
                        <span className="text-xs">
                          LV{lv} ({list.length})
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] divide-y divide-[#D2E8DC]">
                  {teamStats[teamLevelTab].length === 0 ? (
                    <p className="py-10 text-center text-xs text-[#52605B]">
                      Aucun membre enregistré à ce niveau.
                    </p>
                  ) : (
                    teamStats[teamLevelTab].map((member) => (
                      <div
                        key={member.id}
                        className="px-4 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#D6EBE0] text-[#047857] flex items-center justify-center font-mono-num text-xs font-semibold shrink-0">
                            LV{teamLevelTab}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-mono-num font-medium text-[#182420] truncate">
                              {maskPhoneNumber(member.referredName)}
                            </p>
                            <p className="text-[11px] text-[#52605B] truncate">
                              {formatShortDate(member.createdAt)}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono-num text-xs sm:text-sm font-semibold text-[#047857] shrink-0">
                          +{formatFCFA(member.commissionEarned)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>
            ) : (
              <>
                <section className="rounded-3xl bg-[#EBF6F0] border border-[#C3DFCF] overflow-hidden">
                  <div className="relative h-52 sm:h-64 bg-[#0D2621]">
                    <ResilientImage
                      src={BRAND_IMAGES.hero}
                      alt="Réseau d'équipe HELIOS VOLTA"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0D2621]/95 via-[#0D2621]/40 to-transparent flex items-end p-6">
                      <h1 className="text-2xl sm:text-3xl font-semibold font-display text-white">
                        Développez votre équipe
                      </h1>
                    </div>
                  </div>

                  <div className="p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#047857]">
                        Partagez en un clic
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowTeamDetails(true)}
                        className="text-xs sm:text-sm font-medium text-[#B45309] underline cursor-pointer"
                      >
                        Détails de l’équipe &gt;
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-4 rounded-2xl bg-[#D6EBE0] border border-[#C3DFCF] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-[#52605B]">Code d’invitation</p>
                          <p className="font-mono-num text-base font-semibold text-[#0D2621] truncate">
                            {inviteCode}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(inviteCode);
                            notify('Code d’invitation copié !');
                          }}
                          className="min-h-[40px] px-4 hv-primary-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copier</span>
                        </button>
                      </div>

                      <div className="p-4 rounded-2xl bg-[#D6EBE0] border border-[#C3DFCF] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-[#52605B]">Lien d’invitation</p>
                          <p className="font-mono-num text-xs text-[#182420] truncate">
                            {inviteLink}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(inviteLink);
                            notify('Lien d’invitation copié !');
                          }}
                          className="min-h-[40px] px-4 hv-primary-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copier</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="grid grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setShowTeamDetails(true)}
                    className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] hover:border-[#047857] p-5 text-center cursor-pointer transition-colors"
                  >
                    <p className="text-2xl font-mono-num font-semibold text-[#0D2621]">
                      {teamStats.totalUsers}
                    </p>
                    <p className="text-xs text-[#52605B] mt-1">Total des membres &gt;</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTeamDetails(true)}
                    className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] hover:border-[#047857] p-5 text-center cursor-pointer transition-colors"
                  >
                    <p className="text-xl sm:text-2xl font-mono-num font-semibold text-[#047857]">
                      {formatFCFA(teamStats.totalRevenue)}
                    </p>
                    <p className="text-xs text-[#52605B] mt-1">
                      Total des récompenses &gt;
                    </p>
                  </button>
                </section>

                <section className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] divide-y divide-[#D2E8DC]">
                  {[
                    {
                      level: 1 as const,
                      rate: `${settings.referralRate}%`,
                      users: teamStats[1].length,
                      revenue: teamStats.revenue[1],
                    },
                    {
                      level: 2 as const,
                      rate: '2%',
                      users: teamStats[2].length,
                      revenue: teamStats.revenue[2],
                    },
                    {
                      level: 3 as const,
                      rate: '1%',
                      users: teamStats[3].length,
                      revenue: teamStats.revenue[3],
                    },
                  ].map((row) => (
                    <button
                      key={row.level}
                      type="button"
                      onClick={() => {
                        setTeamLevelTab(row.level);
                        setShowTeamDetails(true);
                      }}
                      className="w-full px-3.5 sm:px-5 py-4 grid grid-cols-[44px_1fr_1fr_1.35fr] items-center text-center gap-2 hover:bg-[#CEE6D9] transition-colors cursor-pointer"
                    >
                      <div className="text-left">
                        <span className="text-sm sm:text-lg font-semibold text-[#047857]">
                          LV{row.level}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="font-mono-num text-xs sm:text-sm font-semibold text-[#182420]">
                          {row.rate}
                        </p>
                        <p className="text-[11px] text-[#52605B]">Commission</p>
                      </div>
                      <div className="min-w-0">
                        <p className="font-mono-num text-xs sm:text-sm font-semibold text-[#182420]">
                          {row.users}
                        </p>
                        <p className="text-[11px] text-[#52605B]">Membres</p>
                      </div>
                      <div className="min-w-0 text-right sm:text-center">
                        <p className="font-mono-num text-xs sm:text-sm font-semibold text-[#0D2621] whitespace-nowrap">
                          {formatFCFA(row.revenue)}
                        </p>
                        <p className="text-[11px] text-[#52605B]">Récompense</p>
                      </div>
                    </button>
                  ))}
                </section>

                <section className="rounded-2xl bg-[#EBF6F0] border border-[#C3DFCF] p-5 space-y-2 text-xs sm:text-sm text-[#52605B] leading-relaxed">
                  <p>
                    Lorsque vos partenaires invités activent une unité solaire, vous
                    recevez instantanément{' '}
                    <strong className="text-[#0D2621]">{settings.referralRate} %</strong>{' '}
                    au niveau 1.
                  </p>
                  <p>
                    Vous percevez <strong className="text-[#0D2621]">2 %</strong> sur
                    l’activité du niveau 2 et{' '}
                    <strong className="text-[#0D2621]">1 %</strong> au niveau 3,
                    immédiatement retirables.
                  </p>
                </section>
              </>
            )}
          </main>
        )}

        {activeTab === 'account' && (
          <main>
            <AccountSection
              subView={accountSubView}
              onChangeSubView={setAccountSubView}
              userProfile={userProfile}
              activeUnitsCount={activeContractsCount}
              transactions={transactions}
              historyFilter={historyFilter}
              onChangeHistoryFilter={setHistoryFilter}
              isAdmin={isAdmin}
              settings={settings}
              onLogout={logout}
              onOpenDeposit={() => setDepositOpen(true)}
              onOpenWithdraw={() => setWithdrawOpen(true)}
              onOpenCheckin={() => setActiveTab('checkin')}
              onOpenInvestments={() => setActiveTab('investments')}
              onOpenMissions={() => setActiveTab('missions')}
              onOpenInvite={() => setInviteOpen(true)}
              onOpenAdmin={() => setActiveTab('admin')}
              onSaveWithdrawalAccount={updateWithdrawalAccount}
              onChangePassword={changePassword}
              onRedeemGiftCode={redeemGiftCode}
            />
          </main>
        )}

        {activeTab === 'admin' && isAdmin && (
          <main>
            <AdminConsole
              units={units}
              users={allUsers}
              transactions={allTransactions}
              contracts={allContracts}
              referrals={allReferrals}
              giftCodes={giftCodes}
              settings={settings}
              onSaveUnit={adminSaveUnit}
              onResetCatalog={adminResetCatalog}
              onProcessTransaction={adminProcessTransaction}
              onVerifyDepositViaSasPay={verifyAutoDeposit}
              onFetchSasPayConfigCheck={fetchSasPayConfigCheck}
              onAdjustUserBalance={adminAdjustBalance}
              onGiftUnit={adminGiftUnit}
              onSaveGiftCode={adminSaveGiftCode}
              onSaveSettings={adminSaveSettings}
              onRefresh={refreshWorkspace}
            />
          </main>
        )}
      </div>

      {/* Mobile Thumb-Zone Bottom Bar (<= 15% mobile height) */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#EDF7F2]/95 backdrop-blur-md border-t border-[#C3DFCF] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="h-[60px] grid grid-cols-4 items-center px-2">
          {[
            { id: 'home' as const, label: 'Accueil', icon: Home },
            { id: 'projects' as const, label: 'Catalogue', icon: SunMedium },
            { id: 'team' as const, label: 'Équipe', icon: Users },
            { id: 'account' as const, label: 'Moi', icon: User },
          ].map((tab) => {
            const Icon = tab.icon;
            const active =
              activeTab === tab.id ||
              (tab.id === 'home' &&
                (activeTab === 'checkin' || activeTab === 'missions')) ||
              (tab.id === 'projects' && activeTab === 'investments') ||
              (tab.id === 'account' && activeTab === 'admin');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === 'account') setAccountSubView('menu');
                  if (tab.id === 'team') setShowTeamDetails(false);
                }}
                className={`h-full flex flex-col items-center justify-center gap-1 cursor-pointer ${
                  active ? 'text-[#047857]' : 'text-[#687570]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <RechargeModal
        isOpen={depositOpen}
        onClose={() => setDepositOpen(false)}
        userProfile={userProfile}
        transactions={transactions}
        settings={settings}
        onInitiateAutoDeposit={initiateAutoDeposit}
        onConfirmAutoDepositOtp={confirmAutoDepositOtp}
        onRetryAutoDeposit={retryAutoDeposit}
        onVerifyAutoDeposit={verifyAutoDeposit}
        onFetchRates={fetchSasPayRates}
      />

      <WithdrawModal
        isOpen={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        userProfile={userProfile}
        transactions={transactions}
        withdrawalBlockReason={withdrawalBlockReason}
        settings={settings}
        onSubmitWithdraw={submitWithdrawal}
        onSaveWithdrawalAccount={updateWithdrawalAccount}
        onGoToProducts={() => setActiveTab('projects')}
        onGoToTeam={() => setActiveTab('team')}
      />

      <PurchaseUnitModal
        isOpen={purchaseOpen}
        onClose={() => setPurchaseOpen(false)}
        unit={selectedUnit}
        userProfile={userProfile}
        allowMultipleSameVip={settings.allowMultipleSameVip}
        activeOwnedCountForSelected={
          (selectedUnit && ownershipByUnit[selectedUnit.id]?.activeCount) || 0
        }
        onConfirmInvest={purchaseSolarUnit}
        onOpenDeposit={() => setDepositOpen(true)}
      />

      <QuickHelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} />

      <InviteModal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        userProfile={userProfile}
        settings={settings}
        onCopied={notify}
      />
    </div>
  );
}
