import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ADMIN_CANONICAL_PHONE,
  DEFAULT_GIFT_CODES,
  DEFAULT_SETTINGS,
  OFFICIAL_SOLAR_UNITS,
  formatFCFA,
  getTodayKey,
} from '../constants';
import {
  apiAdminResetCatalog,
  apiAdminSaveSettings,
  apiAdminUpsertUnit,
  apiChangePassword,
  apiUpdateWithdrawalAccount,
  confirmSasPayDepositOtp,
  ensureCurrentUserProfile,
  fetchAdminWorkspace,
  fetchPublicCatalogAndSettings,
  fetchSasPayConfigCheck,
  fetchSasPayRates,
  fetchUserWorkspace,
  initiateSasPayDeposit,
  retrySasPayDeposit,
  rpcAdminAdjustBalance,
  rpcAdminGiftUnit,
  rpcAdminProcessTransaction,
  rpcAdminSaveGiftCode,
  rpcClaimDailyCheckin,
  rpcClaimReferralMission,
  rpcCreateDeposit,
  rpcPurchaseSolarUnit,
  rpcRedeemGiftCode,
  rpcRequestWithdrawal,
  submitSupabasePhoneAuth,
  verifySasPayDeposit,
} from '../lib/heliosApi';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AuthMode,
  GiftCode,
  PlatformSettings,
  ReferralRecord,
  SolarUnit,
  TransactionRecord,
  UnitContract,
  UserProfile,
} from '../types';

function hasStoredSupabaseSession(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        const raw = window.localStorage.getItem(k);
        if (raw && raw.includes('access_token')) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export function useHeliosStore() {
  const [authLoading, setAuthLoading] = useState(() =>
    isSupabaseConfigured ? hasStoredSupabaseSession() : false
  );
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [contracts, setContracts] = useState<UnitContract[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [level1InvestorsCount, setLevel1InvestorsCount] = useState(0);

  const [units, setUnits] = useState<SolarUnit[]>(OFFICIAL_SOLAR_UNITS);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [giftCodes, setGiftCodes] = useState<GiftCode[]>(DEFAULT_GIFT_CODES);

  // Admin datasets from Supabase
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allTransactions, setAllTransactions] = useState<TransactionRecord[]>([]);
  const [allContracts, setAllContracts] = useState<UnitContract[]>([]);
  const [allReferrals, setAllReferrals] = useState<ReferralRecord[]>([]);

  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  const isAdmin =
    userProfile?.role === 'admin' || userProfile?.phone === ADMIN_CANONICAL_PHONE;

  const hydrateAuthenticatedSession = useCallback(async () => {
    if (!supabase) return;

    const [catalogRes, sessionRes] = await Promise.all([
      fetchPublicCatalogAndSettings().catch(() => ({
        units: OFFICIAL_SOLAR_UNITS,
        settings: DEFAULT_SETTINGS,
        schemaMissing: false,
      })),
      withTimeout(
        supabase.auth.getSession(),
        4000,
        { data: { session: null }, error: null } as Awaited<
          ReturnType<typeof supabase.auth.getSession>
        >
      ),
    ]);

    setUnits(catalogRes.units);
    setSettings(catalogRes.settings);
    setSchemaMissing(catalogRes.schemaMissing);

    if (catalogRes.schemaMissing) {
      return;
    }

    if (!sessionRes.data.session?.user) {
      setUserProfile(null);
      setContracts([]);
      setTransactions([]);
      setReferrals([]);
      setAllUsers([]);
      setAllTransactions([]);
      setAllContracts([]);
      setAllReferrals([]);
      setLevel1InvestorsCount(0);
      return;
    }

    const initialProfile = await ensureCurrentUserProfile();
    const workspace = await fetchUserWorkspace(initialProfile.uid);

    // Re-read profile after sync_daily_payouts so balance & totalEarned are fresh
    const profile = await ensureCurrentUserProfile();
    setUserProfile(profile);
    setContracts(workspace.contracts);
    setTransactions(workspace.transactions);
    setReferrals(workspace.referrals);

    const adminFlag =
      profile.role === 'admin' || profile.phone === ADMIN_CANONICAL_PHONE;

    if (adminFlag) {
      setLevel1InvestorsCount(workspace.level1InvestorsCount);
      void fetchAdminWorkspace()
        .then((adminData) => {
          setAllUsers(adminData.users);
          setAllTransactions(adminData.transactions);
          setAllContracts(adminData.contracts);
          setAllReferrals(adminData.referrals);
          setUnits(adminData.units);
          setGiftCodes(adminData.giftCodes);

          const adminLv1Count = workspace.referrals.filter((r) => {
            if (r.level && r.level !== 1) return false;
            if (r.status === 'rewarded' || (r.commissionEarned || 0) > 0) return true;
            const found = adminData.users.find((u) => u.uid === r.referredUid);
            return Boolean(found && (found.totalInvested || 0) > 0);
          }).length;
          setLevel1InvestorsCount(Math.max(workspace.level1InvestorsCount, adminLv1Count));
        })
        .catch(() => undefined);
    } else {
      setAllUsers([]);
      setAllTransactions([]);
      setAllContracts([]);
      setAllReferrals([]);
      setLevel1InvestorsCount(workspace.level1InvestorsCount);
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      await hydrateAuthenticatedSession();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur de synchronisation Supabase.');
    }
  }, [hydrateAuthenticatedSession, notify]);

  // Initial load & auth state listener
  useEffect(() => {
    let mounted = true;
    const safetyTimer = setTimeout(() => {
      if (mounted) setAuthLoading(false);
    }, 4500);

    const init = async () => {
      try {
        if (!isSupabaseConfigured || !supabase) {
          if (mounted) setAuthLoading(false);
          return;
        }
        await hydrateAuthenticatedSession();
      } catch (err) {
        if (mounted && err instanceof Error && err.message.includes('tables Supabase')) {
          setSchemaMissing(true);
        }
      } finally {
        clearTimeout(safetyTimer);
        if (mounted) setAuthLoading(false);
      }
    };

    void init();

    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setUserProfile(null);
        setContracts([]);
        setTransactions([]);
        setReferrals([]);
        setAllUsers([]);
        setAllTransactions([]);
        setAllContracts([]);
        setAllReferrals([]);
        setLevel1InvestorsCount(0);
      }
    });

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      sub.subscription.unsubscribe();
    };
  }, [hydrateAuthenticatedSession]);

  const submitPhoneAuth = useCallback(
    async (payload: {
      mode: AuthMode;
      country: string;
      dialCode: string;
      phone: string;
      password: string;
      invitationCode: string;
    }) => {
      const { profile, isNewRegistration } = await submitSupabasePhoneAuth(payload);
      await hydrateAuthenticatedSession();

      if (isNewRegistration) {
        notify(`Inscription réussie. Bonus de bienvenue de ${formatFCFA(500)} crédité.`);
      } else {
        notify(
          profile.role === 'admin'
            ? 'Connexion administrateur réussie.'
            : 'Connexion réussie.'
        );
      }
    },
    [hydrateAuthenticatedSession, notify]
  );

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUserProfile(null);
    setContracts([]);
    setTransactions([]);
    setReferrals([]);
    setAllUsers([]);
    setAllTransactions([]);
    setAllContracts([]);
    setAllReferrals([]);
    notify('Vous êtes déconnecté.');
  }, [notify]);

  const performDailyCheckin = useCallback(
    async (serverTodayKey?: string): Promise<number> => {
      if (!userProfile) {
        throw new Error('Veuillez vous connecter.');
      }
      const effectiveToday = serverTodayKey || getTodayKey();
      if (userProfile.lastCheckinDate === effectiveToday) {
        notify('Pointage déjà validé aujourd’hui. Revenez demain à 00h00.');
        return 0;
      }
      const result = await rpcClaimDailyCheckin();
      await hydrateAuthenticatedSession();
      notify(`Pointage validé : +${formatFCFA(result.reward)} crédités.`);
      return result.reward;
    },
    [userProfile, hydrateAuthenticatedSession, notify]
  );

  const claimMissionReward = useCallback(
    async (missionId: string) => {
      if (!userProfile) return;
      const reward = await rpcClaimReferralMission(missionId);
      await hydrateAuthenticatedSession();
      notify(`Mission accomplie : +${formatFCFA(reward)} crédités.`);
    },
    [userProfile, hydrateAuthenticatedSession, notify]
  );

  const submitDeposit = useCallback(
    async (amount: number, method: string, phoneOrAccount: string, instantCredit: boolean) => {
      if (!userProfile) {
        throw new Error('Veuillez vous connecter pour confirmer votre recharge.');
      }
      const cleanAmount = Math.round(amount);
      await rpcCreateDeposit(cleanAmount, method, phoneOrAccount, instantCredit);
      await hydrateAuthenticatedSession();
      notify(
        instantCredit
          ? `Solde crédité de ${formatFCFA(cleanAmount)}.`
          : `Demande de dépôt de ${formatFCFA(cleanAmount)} enregistrée (en attente).`
      );
    },
    [userProfile, hydrateAuthenticatedSession, notify]
  );

  const initiateAutoDeposit = useCallback(
    async (payload: {
      amount: number;
      flow: 'softpay' | 'checkout';
      countryIso: string;
      networkCode: string;
      phone: string;
      otp?: string;
      idempotencyKey?: string;
    }) => {
      if (!userProfile) {
        throw new Error('Veuillez vous connecter pour confirmer votre recharge.');
      }
      const res = await initiateSasPayDeposit({
        ...payload,
        amount: Math.round(payload.amount),
      });
      if (res.checkoutUrl && res.status !== 'SUCCESS') {
        void hydrateAuthenticatedSession();
      } else {
        await hydrateAuthenticatedSession();
      }
      return res;
    },
    [userProfile, hydrateAuthenticatedSession]
  );

  const verifyAutoDeposit = useCallback(
    async (txId: string) => {
      const res = await verifySasPayDeposit(txId);
      if (res.status === 'SUCCESS' || res.status === 'FAILED') {
        await hydrateAuthenticatedSession();
      }
      if (res.status === 'SUCCESS') {
        const credited = res.netAmount ?? res.chargedAmount;
        notify(
          credited
            ? `Paiement confirmé : +${formatFCFA(Math.round(credited))} crédités.`
            : 'Paiement confirmé et crédité sur votre solde.'
        );
      }
      return res;
    },
    [hydrateAuthenticatedSession, notify]
  );

  const confirmAutoDepositOtp = useCallback(
    async (txId: string, otp: string) => {
      const res = await confirmSasPayDepositOtp(txId, otp);
      await hydrateAuthenticatedSession();
      if (res.settled) {
        notify('Paiement confirmé par OTP et crédité sur votre solde.');
      }
      return res;
    },
    [hydrateAuthenticatedSession, notify]
  );

  const retryAutoDeposit = useCallback(
    async (txId: string) => {
      const res = await retrySasPayDeposit(txId);
      await hydrateAuthenticatedSession();
      notify('Paiement relancé.');
      return res;
    },
    [hydrateAuthenticatedSession, notify]
  );

  const withdrawalBlockReason = useMemo(() => {
    if (!userProfile) return 'Veuillez vous connecter.';
    if (isAdmin) return null;
    const hasPurchased =
      contracts.some((c) => !c.id.startsWith('hv_gift_')) ||
      transactions.some((t) => t.type === 'investment');
    if (hasPurchased) return null;
    const hasGiftedUnit =
      contracts.some((c) => c.id.startsWith('hv_gift_')) ||
      transactions.some((t) => t.type === 'gift' && t.method.includes('Administrateur'));
    const hasReferral = referrals.length > 0 || userProfile.referralCount > 0;
    if (hasGiftedUnit) {
      return hasReferral
        ? null
        : "Retrait bloqué : votre unité a été offerte par l'administration. Invitez au moins un partenaire ou achetez une unité pour retirer.";
    }
    return 'Retrait impossible : activez au moins une unité solaire avant de demander un retrait.';
  }, [userProfile, isAdmin, contracts, transactions, referrals]);

  const submitWithdrawal = useCallback(
    async (amount: number, method: string, phoneOrAccount: string) => {
      if (!userProfile) {
        throw new Error('Veuillez vous connecter.');
      }
      if (withdrawalBlockReason) {
        throw new Error(withdrawalBlockReason);
      }
      const cleanAmount = Math.round(amount);
      await rpcRequestWithdrawal(cleanAmount, method, phoneOrAccount);
      await hydrateAuthenticatedSession();
      notify(`Demande de retrait de ${formatFCFA(cleanAmount)} enregistrée.`);
    },
    [
      userProfile,
      withdrawalBlockReason,
      hydrateAuthenticatedSession,
      notify,
    ]
  );

  const purchaseSolarUnit = useCallback(
    async (unit: SolarUnit, quantity = 1) => {
      if (!userProfile) {
        throw new Error('Veuillez vous connecter pour activer cette unité.');
      }
      await rpcPurchaseSolarUnit(unit.id, quantity);
      await hydrateAuthenticatedSession();
      const qty = Math.max(1, Math.min(20, Math.round(quantity)));
      notify(
        `${qty > 1 ? `${qty}× ` : ''}${unit.title} activée (${formatFCFA(
          unit.dailyIncome * qty
        )}/jour pendant ${unit.durationDays || 90}j).`
      );
    },
    [userProfile, hydrateAuthenticatedSession, notify]
  );

  const updateWithdrawalAccount = useCallback(
    async (data: {
      country: string;
      method: string;
      account: string;
      holder: string;
    }) => {
      if (!userProfile) return;
      await apiUpdateWithdrawalAccount(userProfile.uid, data);
      await hydrateAuthenticatedSession();
      notify('Compte de retrait mis à jour.');
    },
    [userProfile, hydrateAuthenticatedSession, notify]
  );

  const changePassword = useCallback(async (newPassword: string) => {
    await apiChangePassword(newPassword);
  }, []);

  const redeemGiftCode = useCallback(
    async (rawCode: string): Promise<number> => {
      if (!userProfile) {
        throw new Error('Veuillez vous connecter.');
      }
      const reward = await rpcRedeemGiftCode(rawCode);
      await hydrateAuthenticatedSession();
      return reward;
    },
    [userProfile, hydrateAuthenticatedSession]
  );

  // Admin actions
  const adminSaveUnit = useCallback(
    async (unit: SolarUnit, _isNew: boolean) => {
      await apiAdminUpsertUnit(unit);
      await hydrateAuthenticatedSession();
    },
    [hydrateAuthenticatedSession]
  );

  const adminResetCatalog = useCallback(async () => {
    await apiAdminResetCatalog();
    await hydrateAuthenticatedSession();
  }, [hydrateAuthenticatedSession]);

  const adminProcessTransaction = useCallback(
    async (tx: TransactionRecord, decision: 'approved' | 'rejected') => {
      await rpcAdminProcessTransaction(tx.id, decision);
      await hydrateAuthenticatedSession();
    },
    [hydrateAuthenticatedSession]
  );

  const adminAdjustBalance = useCallback(
    async (targetUser: UserProfile, delta: number, reason: string) => {
      await rpcAdminAdjustBalance(targetUser.uid, delta, reason);
      await hydrateAuthenticatedSession();
    },
    [hydrateAuthenticatedSession]
  );

  const adminGiftUnit = useCallback(
    async (
      targetUser: UserProfile,
      unit: SolarUnit,
      quantity = 1,
      note = 'Unité offerte par administration'
    ) => {
      await rpcAdminGiftUnit(targetUser.uid, unit.id, quantity, note);
      await hydrateAuthenticatedSession();
    },
    [hydrateAuthenticatedSession]
  );

  const adminSaveGiftCode = useCallback(
    async (gift: GiftCode) => {
      await rpcAdminSaveGiftCode(gift);
      await hydrateAuthenticatedSession();
    },
    [hydrateAuthenticatedSession]
  );

  const adminSaveSettings = useCallback(
    async (nextSettings: PlatformSettings) => {
      await apiAdminSaveSettings(nextSettings);
      await hydrateAuthenticatedSession();
    },
    [hydrateAuthenticatedSession]
  );

  return {
    authLoading,
    schemaMissing,
    userProfile,
    contracts,
    transactions,
    referrals,
    level1InvestorsCount,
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
    submitDeposit,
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
  };
}
