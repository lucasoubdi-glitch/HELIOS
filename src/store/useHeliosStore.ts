import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ADMIN_CANONICAL_COUNTRY,
  ADMIN_CANONICAL_EMAIL,
  ADMIN_CANONICAL_PHONE,
  DEFAULT_GIFT_CODES,
  DEFAULT_SETTINGS,
  OFFICIAL_SOLAR_UNITS,
  formatFCFA,
  getTodayKey,
  isStrictAdminIdentity,
} from '../constants';
import {
  apiAdminDeleteNotification,
  apiAdminDeleteUnit,
  apiAdminResetCatalog,
  apiAdminSaveNotification,
  apiAdminSaveSettings,
  apiAdminUpdateUnitAvailability,
  apiAdminUpsertUnit,
  apiChangePassword,
  apiUpdateWithdrawalAccount,
  confirmSasPayDepositOtp,
  dismissNotificationForUser,
  ensureCurrentUserProfile,
  fetchActiveNotificationsForUser,
  fetchAdminNotifications,
  fetchAdminWorkspace,
  fetchPublicCatalogAndSettings,
  fetchSasPayConfigCheck,
  fetchSasPayRates,
  fetchUserWorkspace,
  hasLocalNotificationDismissed,
  initiateSasPayDeposit,
  retrySasPayDeposit,
  rpcAdminAdjustBalance,
  rpcAdminGiftUnit,
  rpcAdminProcessTransaction,
  rpcAdminSaveGiftCode,
  rpcAdminSetInvestmentStatus,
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
  PlatformNotification,
  PlatformSettings,
  ReferralRecord,
  SolarUnit,
  TransactionRecord,
  UnitContract,
  UserProfile,
} from '../types';

const PROFILE_CACHE_PREFIX = 'hv_cached_profile_';

interface StoredAuthMeta {
  authUid: string;
  email: string;
  phone: string;
  country: string;
}

function readStoredAuthMeta(): StoredAuthMeta | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        const raw = window.localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const sessionObj = (
          parsed.currentSession && typeof parsed.currentSession === 'object'
            ? parsed.currentSession
            : parsed
        ) as Record<string, unknown>;
        const accessToken = String(sessionObj.access_token || '');
        const refreshToken = String(sessionObj.refresh_token || '');
        const expiresAt = Number(sessionObj.expires_at || 0);
        const user = (sessionObj.user || {}) as Record<string, unknown>;
        const authUid = String(user.id || '');
        if (!accessToken || !authUid) continue;
        if (!refreshToken && expiresAt > 0 && expiresAt * 1000 < Date.now()) {
          continue;
        }
        const meta = (user.user_metadata || {}) as Record<string, unknown>;
        return {
          authUid,
          email: String(user.email || ''),
          phone: String(meta.phone || ''),
          country: String(meta.country || 'Burkina Faso'),
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedProfile(authUid: string, profile: UserProfile): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !authUid) return;
    window.localStorage.setItem(
      `${PROFILE_CACHE_PREFIX}${authUid}`,
      JSON.stringify(profile)
    );
  } catch {
    // Ignorer si quota dépassé
  }
}

function clearCachedProfiles(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(PROFILE_CACHE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignorer
  }
}

function readInitialCachedProfile(): UserProfile | null {
  if (!isSupabaseConfigured) return null;
  const meta = readStoredAuthMeta();
  if (!meta) return null;
  try {
    const raw = window.localStorage.getItem(`${PROFILE_CACHE_PREFIX}${meta.authUid}`);
    if (raw) {
      const parsed = JSON.parse(raw) as UserProfile;
      if (parsed && typeof parsed.uid === 'string' && parsed.uid.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback shell ci-dessous
  }

  return {
    uid: '',
    email: meta.email,
    displayName: meta.phone || 'Membre HELIOS',
    phone: meta.phone,
    withdrawalCountry: meta.country,
    withdrawalMethod: '',
    withdrawalAccount: '',
    withdrawalHolder: '',
    balance: 0,
    totalInvested: 0,
    totalEarned: 0,
    referralCode: '',
    referredBy: '',
    referralBonus: 0,
    referralCount: 0,
    checkinTotal: 0,
    checkinDays: 0,
    lastCheckinDate: '',
    claimedMissions: [],
    redeemedGiftCodes: [],
    role:
      meta.country === ADMIN_CANONICAL_COUNTRY &&
      meta.phone === ADMIN_CANONICAL_PHONE &&
      meta.email.trim().toLowerCase() === ADMIN_CANONICAL_EMAIL
        ? 'admin'
        : 'user',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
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
    isSupabaseConfigured ? readStoredAuthMeta() !== null : false
  );
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(() =>
    readInitialCachedProfile()
  );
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

  // Notifications popup & Super Admin
  const [loginSessionId, setLoginSessionId] = useState<string>(() => {
    try {
      const existing = window.sessionStorage.getItem('hv_login_session_id');
      if (existing) return existing;
      const fresh = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      window.sessionStorage.setItem('hv_login_session_id', fresh);
      return fresh;
    } catch {
      return `sess_${Date.now()}`;
    }
  });
  const [activeNotifications, setActiveNotifications] = useState<PlatformNotification[]>([]);
  const [serverDismissedIds, setServerDismissedIds] = useState<string[]>([]);
  const [sessionDismissedIds, setSessionDismissedIds] = useState<string[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<PlatformNotification[]>([]);
  const [notificationsSchemaMissing, setNotificationsSchemaMissing] = useState(false);

  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  const isAdmin = Boolean(
    userProfile &&
      userProfile.role === 'admin' &&
      isStrictAdminIdentity(userProfile)
  );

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
      clearCachedProfiles();
      setUserProfile(null);
      setContracts([]);
      setTransactions([]);
      setReferrals([]);
      setAllUsers([]);
      setAllTransactions([]);
      setAllContracts([]);
      setAllReferrals([]);
      setLevel1InvestorsCount(0);
      setActiveNotifications([]);
      setServerDismissedIds([]);
      setAdminNotifications([]);
      return;
    }

    const authUid = sessionRes.data.session.user.id;
    const initialProfile = await ensureCurrentUserProfile();
    const [workspace, notifPayload] = await Promise.all([
      fetchUserWorkspace(initialProfile.uid),
      fetchActiveNotificationsForUser(initialProfile.uid).catch(() => ({
        notifications: [] as PlatformNotification[],
        dismissedIds: [] as string[],
      })),
    ]);

    // Re-read profile after sync_daily_payouts so balance & totalEarned are fresh
    const profile = await ensureCurrentUserProfile();
    writeCachedProfile(authUid, profile);
    setUserProfile(profile);
    setContracts(workspace.contracts);
    setTransactions(workspace.transactions);
    setReferrals(workspace.referrals);
    setActiveNotifications(notifPayload.notifications);
    setServerDismissedIds(notifPayload.dismissedIds);

    const adminFlag =
      profile.role === 'admin' && isStrictAdminIdentity(profile);

    if (adminFlag) {
      setLevel1InvestorsCount(workspace.level1InvestorsCount);
      void Promise.all([
        fetchAdminWorkspace(),
        fetchAdminNotifications().catch(() => ({
          notifications: [] as PlatformNotification[],
          schemaMissing: false,
        })),
      ])
        .then(([adminData, adminNotifRes]) => {
          setAllUsers(adminData.users);
          setAllTransactions(adminData.transactions);
          setAllContracts(adminData.contracts);
          setAllReferrals(adminData.referrals);
          setUnits(adminData.units);
          setGiftCodes(adminData.giftCodes);
          setAdminNotifications(adminNotifRes.notifications);
          setNotificationsSchemaMissing(adminNotifRes.schemaMissing);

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
      setAdminNotifications([]);
      setLevel1InvestorsCount(workspace.level1InvestorsCount);
    }
  }, []);

  const refreshCatalog = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    try {
      const catalogRes = await fetchPublicCatalogAndSettings();
      if (!catalogRes.schemaMissing) {
        setUnits(catalogRes.units);
        setSettings(catalogRes.settings);
      }
    } catch {
      // Ignorer les erreurs réseau ponctuelles en arrière-plan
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
        if (mounted) setAuthLoading(false);
      }
    };

    void init();

    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        clearCachedProfiles();
        setUserProfile(null);
        setContracts([]);
        setTransactions([]);
        setReferrals([]);
        setAllUsers([]);
        setAllTransactions([]);
        setAllContracts([]);
        setAllReferrals([]);
        setActiveNotifications([]);
        setServerDismissedIds([]);
        setAdminNotifications([]);
        setLevel1InvestorsCount(0);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [hydrateAuthenticatedSession]);

  // Synchronisation automatique du catalogue (Supabase Realtime + retour sur l'onglet)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let lastSyncAt = 0;
    const syncSafely = () => {
      const now = Date.now();
      if (now - lastSyncAt < 2500) return;
      lastSyncAt = now;
      void refreshCatalog();
    };

    const channel = supabase
      .channel('public-projects-availability-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'projects' },
        () => {
          void refreshCatalog();
        }
      )
      .subscribe();

    const onFocus = () => syncSafely();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncSafely();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      void supabase?.removeChannel(channel);
    };
  }, [refreshCatalog]);

  const rotateLoginSessionId = useCallback(() => {
    const fresh = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      window.sessionStorage.setItem('hv_login_session_id', fresh);
    } catch {
      // Ignorer
    }
    setLoginSessionId(fresh);
    setSessionDismissedIds([]);
  }, []);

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
      rotateLoginSessionId();
      await hydrateAuthenticatedSession();

      if (isNewRegistration) {
        notify(`Inscription réussie. Bonus de bienvenue de ${formatFCFA(500)} crédité.`);
      } else {
        notify(
          profile.role === 'admin' && isStrictAdminIdentity(profile)
            ? 'Connexion administrateur réussie.'
            : 'Connexion réussie.'
        );
      }
    },
    [hydrateAuthenticatedSession, notify, rotateLoginSessionId]
  );

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    clearCachedProfiles();
    rotateLoginSessionId();
    setUserProfile(null);
    setContracts([]);
    setTransactions([]);
    setReferrals([]);
    setAllUsers([]);
    setAllTransactions([]);
    setAllContracts([]);
    setAllReferrals([]);
    setActiveNotifications([]);
    setServerDismissedIds([]);
    setAdminNotifications([]);
    notify('Vous êtes déconnecté.');
  }, [notify, rotateLoginSessionId]);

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
      const txId = await rpcCreateDeposit(cleanAmount, method, phoneOrAccount, instantCredit);
      await hydrateAuthenticatedSession();
      notify(
        instantCredit
          ? `Solde crédité de ${formatFCFA(cleanAmount)}.`
          : `Demande de dépôt de ${formatFCFA(cleanAmount)} enregistrée (en attente).`
      );
      return txId;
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
      if (unit.status !== 'active') {
        throw new Error('Cette unité solaire est actuellement indisponible.');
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

  const assertStrictAdmin = useCallback(() => {
    if (!isAdmin) {
      throw new Error(
        'Accès refusé : seul le compte administrateur autorisé (Burkina Faso · 77409899) peut accéder à cette action.'
      );
    }
  }, [isAdmin]);

  // Admin actions
  const adminSaveUnit = useCallback(
    async (unit: SolarUnit, _isNew: boolean) => {
      assertStrictAdmin();
      await apiAdminUpsertUnit(unit);
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const adminToggleUnitAvailability = useCallback(
    async (unit: SolarUnit, isAvailable: boolean) => {
      assertStrictAdmin();
      const nextStatus: SolarUnit['status'] = isAvailable ? 'active' : 'coming_soon';
      await apiAdminUpdateUnitAvailability(unit, isAvailable);
      setUnits((prev) =>
        prev.map((u) => (u.id === unit.id ? { ...u, status: nextStatus } : u))
      );
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const adminDeleteUnit = useCallback(
    async (unitId: string) => {
      assertStrictAdmin();
      await apiAdminDeleteUnit(unitId);
      setUnits((prev) => prev.filter((u) => u.id !== unitId));
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const adminResetCatalog = useCallback(async () => {
    assertStrictAdmin();
    await apiAdminResetCatalog();
    await hydrateAuthenticatedSession();
  }, [assertStrictAdmin, hydrateAuthenticatedSession]);

  const adminProcessTransaction = useCallback(
    async (tx: TransactionRecord, decision: 'approved' | 'rejected') => {
      assertStrictAdmin();
      await rpcAdminProcessTransaction(tx.id, decision);
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const adminAdjustBalance = useCallback(
    async (targetUser: UserProfile, delta: number, reason: string) => {
      assertStrictAdmin();
      await rpcAdminAdjustBalance(targetUser.uid, delta, reason);
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const adminGiftUnit = useCallback(
    async (
      targetUser: UserProfile,
      unit: SolarUnit,
      quantity = 1,
      note = 'Unité offerte par administration'
    ) => {
      assertStrictAdmin();
      await rpcAdminGiftUnit(targetUser.uid, unit.id, quantity, note);
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const adminSaveGiftCode = useCallback(
    async (gift: GiftCode) => {
      assertStrictAdmin();
      await rpcAdminSaveGiftCode(gift);
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const adminSaveSettings = useCallback(
    async (nextSettings: PlatformSettings) => {
      assertStrictAdmin();
      await apiAdminSaveSettings(nextSettings);
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const adminToggleInvestmentStatus = useCallback(
    async (contract: UnitContract, nextStatus: 'active' | 'suspended') => {
      assertStrictAdmin();
      await rpcAdminSetInvestmentStatus(contract.id, nextStatus);
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const activePopupNotification = useMemo(() => {
    if (!userProfile || activeNotifications.length === 0) return null;
    for (const notif of activeNotifications) {
      if (!notif.isActive) continue;
      if (sessionDismissedIds.includes(notif.id)) continue;
      if (notif.displayFrequency === 'once' && serverDismissedIds.includes(notif.id)) {
        continue;
      }
      if (hasLocalNotificationDismissed(userProfile.uid, notif, loginSessionId)) {
        continue;
      }
      return notif;
    }
    return null;
  }, [
    userProfile,
    activeNotifications,
    sessionDismissedIds,
    serverDismissedIds,
    loginSessionId,
  ]);

  const acknowledgePopupNotification = useCallback(async () => {
    if (!userProfile || !activePopupNotification) return;
    const target = activePopupNotification;
    setSessionDismissedIds((prev) => (prev.includes(target.id) ? prev : [...prev, target.id]));
    if (target.displayFrequency === 'once') {
      setServerDismissedIds((prev) => (prev.includes(target.id) ? prev : [...prev, target.id]));
    }
    await dismissNotificationForUser(userProfile.uid, target, loginSessionId);
  }, [userProfile, activePopupNotification, loginSessionId]);

  const adminSaveNotification = useCallback(
    async (notification: PlatformNotification, isNew: boolean) => {
      assertStrictAdmin();
      const res = await apiAdminSaveNotification(notification, isNew);
      setNotificationsSchemaMissing(res.schemaMissing);
      await hydrateAuthenticatedSession();
      return res.notification;
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
  );

  const adminDeleteNotification = useCallback(
    async (id: string) => {
      assertStrictAdmin();
      await apiAdminDeleteNotification(id);
      await hydrateAuthenticatedSession();
    },
    [assertStrictAdmin, hydrateAuthenticatedSession]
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
    adminNotifications,
    notificationsSchemaMissing,
    activePopupNotification,
    acknowledgePopupNotification,
    withdrawalBlockReason,
    toast,
    notify,
    refreshCatalog,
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
    adminToggleUnitAvailability,
    adminDeleteUnit,
    adminResetCatalog,
    adminProcessTransaction,
    adminAdjustBalance,
    adminGiftUnit,
    adminSaveGiftCode,
    adminSaveSettings,
    adminToggleInvestmentStatus,
    adminSaveNotification,
    adminDeleteNotification,
  };
}

