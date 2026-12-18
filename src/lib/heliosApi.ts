import {
  ADMIN_CANONICAL_PHONE,
  AUTHORIZED_COUNTRIES,
  DAILY_CHECKIN_REWARD,
  DEFAULT_DEPOSIT_PAYMENT_URL,
  DEFAULT_PLATFORM_NOTIFICATION,
  DEFAULT_SENEGAL_DEPOSIT_PAYMENT_URL,
  DEFAULT_SETTINGS,
  OFFICIAL_SOLAR_UNITS,
  getUnitDailyIncome,
  isStrictAdminIdentity,
  sanitizeExternalUrl,
  validatePhoneForCountry,
} from '../constants';
import type {
  AuthMode,
  GiftCode,
  PlatformNotification,
  PlatformSettings,
  ReferralRecord,
  SasPayConfigStatus,
  SasPayDepositInitResult,
  SasPayDepositVerifyResult,
  SasPayPayoutResult,
  SasPayRateInfo,
  SolarUnit,
  TransactionRecord,
  UnitContract,
  UserProfile,
} from '../types';
import { classifyRevenueTransaction } from './historyUtils';
import { supabase } from './supabase';

export function isSchemaMissingError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('Could not find the table') ||
    msg.includes('does not exist')
  );
}

function cleanText(val: unknown, min = 0, max = 500): string {
  const str = String(val ?? '').trim();
  if (str.length < min) return str;
  return str.slice(0, max);
}

export function mapProfileRow(row: Record<string, unknown>): UserProfile {
  return {
    uid: String(row.uid || ''),
    email: String(row.email || ''),
    displayName: String(row.display_name || row.phone || ''),
    phone: String(row.phone || ''),
    withdrawalCountry: String(row.withdrawal_country || 'Burkina Faso'),
    withdrawalMethod: String(row.withdrawal_method || ''),
    withdrawalAccount: String(row.withdrawal_account || ''),
    withdrawalHolder: String(row.withdrawal_holder || ''),
    balance: Math.round(Number(row.balance || 0)),
    totalInvested: Math.round(Number(row.total_invested || 0)),
    totalEarned: Math.round(Number(row.total_earned || 0)),
    referralCode: String(row.referral_code || ''),
    referredBy: String(row.referred_by || ''),
    referralBonus: Math.round(Number(row.referral_bonus || 0)),
    referralCount: Math.round(Number(row.referral_count || 0)),
    checkinTotal: Math.round(Number(row.checkin_total || 0)),
    checkinDays: Math.round(Number(row.checkin_days || 0)),
    lastCheckinDate: String(row.last_checkin_date || ''),
    claimedMissions: Array.isArray(row.claimed_missions)
      ? row.claimed_missions.map(String)
      : [],
    redeemedGiftCodes: Array.isArray(row.redeemed_gift_codes)
      ? row.redeemed_gift_codes.map(String)
      : [],
    role:
      row.role === 'admin' &&
      isStrictAdminIdentity({
        phone: String(row.phone || ''),
        email: String(row.email || ''),
      })
        ? 'admin'
        : 'user',
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export function mapUnitRow(row: Record<string, unknown>): SolarUnit {
  const id = String(row.id || '');
  const official = OFFICIAL_SOLAR_UNITS.find((u) => u.id === id);
  const rawImage = String(row.image_url || '');
  const rawLocation = String(row.location || '');
  const rawDescription = String(row.description || '');
  const rawCategory = String(row.category || '');

  const isLegacyImage =
    !rawImage ||
    rawImage.includes('179658552') ||
    rawImage.includes('hero_solar_station') ||
    rawImage.includes('helios_nomad_compact') ||
    rawImage.includes('helios_hybrid_home') ||
    rawImage.includes('helios_fold_panel') ||
    rawImage.includes('helios_ultra_lfp');

  const isLegacyLocation =
    !rawLocation ||
    /Ouagadougou|Bobo-Dioulasso|Abidjan|Dakar|Lomé|Afrique|Flagship Régional/i.test(
      rawLocation
    );

  return {
    id,
    title: String(row.title || official?.title || ''),
    category: isLegacyLocation && official ? official.category : rawCategory,
    description: isLegacyLocation && official ? official.description : rawDescription,
    location: isLegacyLocation && official ? official.location : rawLocation,
    imageUrl: isLegacyImage && official ? official.imageUrl : rawImage,
    returnRate: Math.round(Number(row.return_rate || 900)),
    durationDays: Math.round(Number(row.duration_days || 90)),
    minInvestment: Math.round(Number(row.min_investment || 4000)),
    dailyIncome: Math.round(Number(row.daily_income || 400)),
    targetAmount: Math.round(Number(row.target_amount || 20000000)),
    raisedAmount: Math.round(Number(row.raised_amount || 0)),
    investorsCount: Math.round(Number(row.investors_count || 0)),
    status:
      row.status === 'coming_soon' || row.status === 'unavailable' || row.status === 'indisponible'
        ? 'coming_soon'
        : 'active',
    visibility: row.visibility === 'hidden' ? 'hidden' : 'public',
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapContractRow(row: Record<string, unknown>): UnitContract {
  return {
    id: String(row.id || ''),
    userId: String(row.user_id || ''),
    userName: String(row.user_name || ''),
    projectId: String(row.project_id || ''),
    projectTitle: String(row.project_title || ''),
    projectCategory: String(row.project_category || ''),
    amount: Math.round(Number(row.amount || 0)),
    dailyIncome: Math.round(Number(row.daily_income || 0)),
    returnRate: Math.round(Number(row.return_rate || 900)),
    expectedProfit: Math.round(Number(row.expected_profit || 0)),
    durationDays: Math.round(Number(row.duration_days || 90)),
    daysCredited: Math.round(Number(row.days_credited || 0)),
    totalEarnedSoFar: Math.round(Number(row.total_earned_so_far || 0)),
    purchasedAtMs: Number(row.purchased_at_ms || 0),
    suspendedAtMs:
      row.suspended_at_ms !== null && row.suspended_at_ms !== undefined
        ? Number(row.suspended_at_ms)
        : null,
    status:
      row.status === 'expired'
        ? 'expired'
        : row.status === 'suspended'
        ? 'suspended'
        : 'active',
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export function mapTransactionRow(row: Record<string, unknown>): TransactionRecord {
  return {
    id: String(row.id || ''),
    userId: String(row.user_id || ''),
    userName: String(row.user_name || ''),
    type: (row.type as TransactionRecord['type']) || 'credit',
    amount: Math.round(Number(row.amount || 0)),
    method: String(row.method || ''),
    phoneOrAccount: String(row.phone_or_account || ''),
    reference: String(row.reference || ''),
    status: (row.status as TransactionRecord['status']) || 'completed',
    provider: row.provider ? String(row.provider) : undefined,
    providerFlow: row.provider_flow ? String(row.provider_flow) : undefined,
    providerTxId: row.provider_tx_id ? String(row.provider_tx_id) : undefined,
    checkoutUrl: row.checkout_url ? String(row.checkout_url) : undefined,
    providerStatus: row.provider_status ? String(row.provider_status) : undefined,
    chargedAmount:
      row.charged_amount !== null && row.charged_amount !== undefined
        ? Number(row.charged_amount)
        : null,
    netAmount:
      row.net_amount !== null && row.net_amount !== undefined
        ? Number(row.net_amount)
        : null,
    currency: row.currency ? String(row.currency) : undefined,
    countryIso: row.country_iso ? String(row.country_iso) : undefined,
    networkCode: row.network_code ? String(row.network_code) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export function mapReferralRow(row: Record<string, unknown>): ReferralRecord {
  const lvl = Number(row.level || 1);
  return {
    id: String(row.id || ''),
    referrerUid: String(row.referrer_uid || ''),
    referredUid: String(row.referred_uid || ''),
    referredName: String(row.referred_name || ''),
    level: lvl === 2 ? 2 : lvl === 3 ? 3 : 1,
    commissionEarned: Math.round(Number(row.commission_earned || 0)),
    status: row.status === 'rewarded' ? 'rewarded' : 'active',
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export function mapGiftCodeRow(row: Record<string, unknown>): GiftCode {
  return {
    code: String(row.code || '').toUpperCase(),
    minAmount: Math.round(Number(row.min_amount || 10)),
    maxAmount: Math.round(Number(row.max_amount || 100)),
    maxUses: Math.round(Number(row.max_uses || 1000)),
    usesCount: Math.round(Number(row.uses_count || 0)),
    isActive: row.is_active !== false,
  };
}

export function mapSettingsRow(row: Record<string, unknown>): PlatformSettings {
  return {
    id: String(row.id || 'global'),
    referralRate: Math.round(Number(row.referral_rate ?? DEFAULT_SETTINGS.referralRate)),
    minDeposit: Math.round(Number(row.min_deposit ?? DEFAULT_SETTINGS.minDeposit)),
    minWithdrawal: Math.round(Number(row.min_withdrawal ?? DEFAULT_SETTINGS.minWithdrawal)),
    supportPhone: String(row.support_phone || DEFAULT_SETTINGS.supportPhone),
    supportEmail: String(row.support_email || DEFAULT_SETTINGS.supportEmail),
    adminPhone: String(row.admin_phone || DEFAULT_SETTINGS.adminPhone),
    announcement: String(row.announcement || DEFAULT_SETTINGS.announcement),
    allowMultipleSameVip: row.allow_multiple_same_vip !== false,
    autoPayoutEnabled: row.auto_payout_enabled === true,
    depositPaymentUrl:
      sanitizeExternalUrl(
        typeof row.deposit_payment_url === 'string' ? row.deposit_payment_url : ''
      ) || DEFAULT_DEPOSIT_PAYMENT_URL,
    senegalDepositPaymentUrl:
      sanitizeExternalUrl(
        typeof row.senegal_deposit_payment_url === 'string'
          ? row.senegal_deposit_payment_url
          : ''
      ) || DEFAULT_SENEGAL_DEPOSIT_PAYMENT_URL,
    visibility: 'public',
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function phoneToAuthEmail(dialCode: string, cleanDigits: string): string {
  const cleanDial = dialCode.replace(/\D/g, '');
  return `${cleanDial}${cleanDigits}@heliosvolta.africa`;
}

export async function fetchPublicCatalogAndSettings(): Promise<{
  units: SolarUnit[];
  settings: PlatformSettings;
  schemaMissing: boolean;
}> {
  if (!supabase) {
    return { units: OFFICIAL_SOLAR_UNITS, settings: DEFAULT_SETTINGS, schemaMissing: false };
  }
  const [projRes, setRes] = await Promise.all([
    supabase.from('projects').select('*').order('min_investment', { ascending: true }),
    supabase.from('settings').select('*').eq('id', 'global').maybeSingle(),
  ]);

  if (isSchemaMissingError(projRes.error) || isSchemaMissingError(setRes.error)) {
    return { units: OFFICIAL_SOLAR_UNITS, settings: DEFAULT_SETTINGS, schemaMissing: true };
  }

  return {
    units: projRes.data
      ? projRes.data.map((r) => mapUnitRow(r as Record<string, unknown>))
      : OFFICIAL_SOLAR_UNITS,
    settings: setRes.data
      ? mapSettingsRow(setRes.data as Record<string, unknown>)
      : DEFAULT_SETTINGS,
    schemaMissing: false,
  };
}

export async function ensureCurrentUserProfile(meta?: {
  phone?: string;
  country?: string;
  inviteCode?: string;
}): Promise<UserProfile> {
  if (!supabase) throw new Error('Supabase non configuré.');

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) throw new Error('Session utilisateur introuvable.');

  const userMeta = (user.user_metadata || {}) as Record<string, unknown>;
  const phone = meta?.phone || (typeof userMeta.phone === 'string' ? userMeta.phone : '');
  const country =
    meta?.country ||
    (typeof userMeta.country === 'string' ? userMeta.country : 'Burkina Faso');
  const inviteCode =
    meta?.inviteCode ||
    (typeof userMeta.referred_by === 'string' ? userMeta.referred_by : '');

  // Check if profile already exists
  const existing = await supabase
    .from('profiles')
    .select('*')
    .eq('auth_uid', user.id)
    .maybeSingle();

  if (existing.error) {
    if (isSchemaMissingError(existing.error)) {
      throw new Error(
        'Les tables Supabase ne sont pas encore créées. Exécutez le script SQL dans Supabase SQL Editor.'
      );
    }
    throw new Error(existing.error.message);
  }

  if (existing.data) {
    const mapped = mapProfileRow(existing.data as Record<string, unknown>);
    if (inviteCode && !mapped.referredBy) {
      await supabase.rpc('register_referral_tree', { p_invite_code: inviteCode });
      const refreshed = await supabase
        .from('profiles')
        .select('*')
        .eq('auth_uid', user.id)
        .maybeSingle();
      if (refreshed.data) {
        return mapProfileRow(refreshed.data as Record<string, unknown>);
      }
    }
    return mapped;
  }

  // Otherwise call ensure_user_profile RPC
  const rpcRes = await supabase.rpc('ensure_user_profile', {
    p_phone: phone,
    p_country: country,
    p_invite_code: inviteCode,
  });

  if (rpcRes.error) {
    if (isSchemaMissingError(rpcRes.error)) {
      throw new Error(
        'Les tables Supabase ne sont pas encore créées. Exécutez le script SQL dans Supabase SQL Editor.'
      );
    }
    throw new Error(rpcRes.error.message);
  }

  return mapProfileRow(rpcRes.data as Record<string, unknown>);
}

export async function submitSupabasePhoneAuth(payload: {
  mode: AuthMode;
  country: string;
  dialCode: string;
  phone: string;
  password: string;
  invitationCode: string;
}): Promise<{ profile: UserProfile; isNewRegistration: boolean }> {
  if (!supabase) {
    throw new Error(
      'Supabase non configuré. Vérifiez VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY.'
    );
  }

  const validation = validatePhoneForCountry(
    payload.dialCode,
    payload.phone,
    payload.country
  );
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  if (!payload.password || payload.password.length < 6) {
    throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
  }

  const email = phoneToAuthEmail(payload.dialCode, validation.cleanDigits);
  const isReservedAdmin = validation.fullPhone === ADMIN_CANONICAL_PHONE;
  const cleanInvite = payload.invitationCode.trim().toUpperCase();

  if (payload.mode === 'register') {
    if (isReservedAdmin) {
      throw new Error(
        "Ce numéro est réservé à l'administrateur unique. Utilisez l'onglet Connexion."
      );
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password: payload.password,
      options: {
        data: {
          phone: validation.fullPhone,
          country: payload.country,
          referred_by: cleanInvite,
        },
      },
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('already registered') || msg.includes('already exists')) {
        throw new Error('Ce numéro est déjà enregistré. Veuillez vous connecter.');
      }
      if (msg.includes('password')) {
        throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
      }
      throw new Error(error.message);
    }

    if (!data.session && data.user) {
      // Attempt immediate login if auto-confirmed by trigger
      const retry = await supabase.auth.signInWithPassword({
        email,
        password: payload.password,
      });
      if (retry.error) {
        throw new Error(
          'Compte créé, mais la confirmation par e-mail est activée dans Supabase. Désactivez « Confirm email » dans Authentication → Providers → Email.'
        );
      }
    }

    const profile = await ensureCurrentUserProfile({
      phone: validation.fullPhone,
      country: payload.country,
      inviteCode: cleanInvite,
    });

    return { profile, isNewRegistration: true };
  }

  // Login mode
  const signInRes = await supabase.auth.signInWithPassword({
    email,
    password: payload.password,
  });

  if (signInRes.error) {
    const msg = signInRes.error.message.toLowerCase();
    if (msg.includes('email not confirmed')) {
      throw new Error(
        'Compte non confirmé dans Supabase. Désactivez « Confirm email » dans Authentication → Providers → Email.'
      );
    }

    if (isReservedAdmin && msg.includes('invalid login credentials')) {
      const verifyRes = await supabase.rpc('verify_admin_bootstrap', {
        p_password: payload.password,
      });

      if (verifyRes.error) {
        if (isSchemaMissingError(verifyRes.error)) {
          throw new Error(
            'Base Supabase non initialisée : exécutez le fichier SQL supabase/migrations/001_helios_volta_schema.sql dans Supabase SQL Editor.'
          );
        }
        throw new Error(verifyRes.error.message);
      }

      if (!verifyRes.data) {
        throw new Error('Mot de passe administrateur incorrect.');
      }

      const bootstrapRes = await supabase.auth.signUp({
        email,
        password: payload.password,
        options: {
          data: {
            phone: validation.fullPhone,
            country: payload.country,
            is_admin: true,
          },
        },
      });

      if (bootstrapRes.error) {
        if (bootstrapRes.error.message.toLowerCase().includes('already registered')) {
          throw new Error('Mot de passe administrateur incorrect.');
        }
        throw new Error(bootstrapRes.error.message);
      }

      if (!bootstrapRes.data.session) {
        throw new Error(
          'Compte administrateur créé, mais « Confirm email » est activé dans Supabase. Désactivez « Confirm email » dans Authentication → Providers → Email.'
        );
      }

      const profile = await ensureCurrentUserProfile({
        phone: validation.fullPhone,
        country: payload.country,
      });
      return { profile, isNewRegistration: false };
    }

    if (msg.includes('invalid login credentials')) {
      throw new Error(
        'Numéro ou mot de passe incorrect. Si vous êtes nouveau, passez par l’onglet Inscription.'
      );
    }
    throw new Error(signInRes.error.message);
  }

  const profile = await ensureCurrentUserProfile({
    phone: validation.fullPhone,
    country: payload.country,
  });
  return { profile, isNewRegistration: false };
}

export async function fetchUserWorkspace(userUid: string): Promise<{
  contracts: UnitContract[];
  transactions: TransactionRecord[];
  referrals: ReferralRecord[];
  level1InvestorsCount: number;
}> {
  if (!supabase) {
    return {
      contracts: [],
      transactions: [],
      referrals: [],
      level1InvestorsCount: 0,
    };
  }

  // Sync elapsed 24h yields server-side
  await supabase.rpc('sync_daily_payouts').then(undefined, () => undefined);

  const [invRes, txRes, refRes, missionRes] = await Promise.all([
    supabase
      .from('investments')
      .select('*')
      .eq('user_id', userUid)
      .order('purchased_at_ms', { ascending: false }),
    supabase
      .from('transactions')
      .select('*')
      .eq('user_id', userUid)
      .order('created_at', { ascending: false }),
    supabase
      .from('referrals')
      .select('*')
      .eq('referrer_uid', userUid)
      .order('created_at', { ascending: false }),
    supabase.rpc('get_my_mission_status'),
  ]);

  const missionData = (missionRes.data || {}) as Record<string, unknown>;

  return {
    contracts: (invRes.data || []).map((r) => mapContractRow(r as Record<string, unknown>)),
    transactions: (txRes.data || []).map((r) => mapTransactionRow(r as Record<string, unknown>)),
    referrals: (refRes.data || []).map((r) => mapReferralRow(r as Record<string, unknown>)),
    level1InvestorsCount: Number(missionData.level1_investors || 0),
  };
}

export async function fetchUserDeposits(userUid: string): Promise<TransactionRecord[]> {
  if (!supabase || !userUid) return [];
  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userUid)
    .eq('type', 'deposit')
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(error.message);
  }
  return (data || [])
    .map((r) => mapTransactionRow(r as Record<string, unknown>))
    .filter((tx) => tx.userId === userUid && tx.type === 'deposit');
}

export async function fetchUserWithdrawals(userUid: string): Promise<TransactionRecord[]> {
  if (!supabase || !userUid) return [];
  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userUid)
    .eq('type', 'withdrawal')
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(error.message);
  }
  return (data || [])
    .map((r) => mapTransactionRow(r as Record<string, unknown>))
    .filter((tx) => tx.userId === userUid && tx.type === 'withdrawal');
}

export async function fetchUserRevenues(userUid: string): Promise<TransactionRecord[]> {
  if (!supabase || !userUid) return [];
  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userUid)
    .in('type', ['checkin', 'credit', 'referral'])
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(error.message);
  }
  return (data || [])
    .map((r) => mapTransactionRow(r as Record<string, unknown>))
    .filter((tx) => tx.userId === userUid && classifyRevenueTransaction(tx) !== null);
}

export async function fetchUserCheckins(userUid: string): Promise<TransactionRecord[]> {
  if (!supabase || !userUid) return [];
  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .eq('user_id', userUid)
    .eq('type', 'checkin')
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(error.message);
  }
  return (data || [])
    .map((r) => mapTransactionRow(r as Record<string, unknown>))
    .filter((tx) => tx.userId === userUid && tx.type === 'checkin');
}

export async function fetchAdminWorkspace(): Promise<{
  users: UserProfile[];
  transactions: TransactionRecord[];
  contracts: UnitContract[];
  referrals: ReferralRecord[];
  units: SolarUnit[];
  giftCodes: GiftCode[];
}> {
  if (!supabase) {
    return {
      users: [],
      transactions: [],
      contracts: [],
      referrals: [],
      units: OFFICIAL_SOLAR_UNITS,
      giftCodes: [],
    };
  }

  const [usersRes, txRes, invRes, refRes, projRes, giftRes] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at', { ascending: false }),
    supabase.from('transactions').select('*').order('created_at', { ascending: false }),
    supabase.from('investments').select('*').order('purchased_at_ms', { ascending: false }),
    supabase.from('referrals').select('*').order('created_at', { ascending: false }),
    supabase.from('projects').select('*').order('min_investment', { ascending: true }),
    supabase.from('gift_codes').select('*').order('created_at', { ascending: false }),
  ]);

  if (usersRes.error) {
    throw new Error(usersRes.error.message);
  }

  return {
    users: (usersRes.data || []).map((r) => mapProfileRow(r as Record<string, unknown>)),
    transactions: (txRes.data || []).map((r) => mapTransactionRow(r as Record<string, unknown>)),
    contracts: (invRes.data || []).map((r) => mapContractRow(r as Record<string, unknown>)),
    referrals: (refRes.data || []).map((r) => mapReferralRow(r as Record<string, unknown>)),
    units: projRes.data
      ? projRes.data.map((r) => mapUnitRow(r as Record<string, unknown>))
      : OFFICIAL_SOLAR_UNITS,
    giftCodes: (giftRes.data || []).map((r) => mapGiftCodeRow(r as Record<string, unknown>)),
  };
}

export interface ServerCheckinStatus {
  timezone: string;
  serverDateKey: string;
  serverNowMs: number;
  msUntilMidnight: number;
  rewardAmount: number;
  alreadyCheckedInToday: boolean | null;
  checkinCount: number | null;
  checkinTotal: number | null;
}

export async function fetchCheckinStatus(): Promise<ServerCheckinStatus> {
  return callBackendApi<ServerCheckinStatus>('/api/checkin/status', {
    authRequired: false,
  });
}

export async function rpcClaimDailyCheckin(): Promise<{
  reward: number;
  serverDateKey?: string;
  msUntilMidnight?: number;
}> {
  if (!supabase) throw new Error('Supabase non configuré.');

  const token = await getAccessToken();
  try {
    const res = await fetch('/api/checkin', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });

    const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) {
      return {
        reward: Math.round(Number(payload.reward || DAILY_CHECKIN_REWARD)),
        serverDateKey:
          typeof payload.serverDateKey === 'string' ? payload.serverDateKey : undefined,
        msUntilMidnight:
          typeof payload.msUntilMidnight === 'number' ? payload.msUntilMidnight : undefined,
      };
    }

    if (res.status !== 404) {
      throw new Error(
        String(payload.error || payload.message || `Erreur serveur (${res.status}).`)
      );
    }
  } catch (err) {
    if (err instanceof Error && !(err instanceof TypeError)) {
      throw err;
    }
  }

  // Fallback RPC serveur Supabase (également protégé côté PostgreSQL)
  const { data, error } = await supabase.rpc('claim_daily_checkin');
  if (error) throw new Error(error.message);
  const res = (data || {}) as Record<string, unknown>;
  return {
    reward: Math.round(Number(res.reward || DAILY_CHECKIN_REWARD)),
    serverDateKey: typeof res.today === 'string' ? res.today : undefined,
  };
}

export async function rpcClaimReferralMission(missionId: string): Promise<number> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('claim_referral_mission', {
    p_mission_id: missionId,
  });
  if (error) throw new Error(error.message);
  const res = (data || {}) as Record<string, unknown>;
  return Number(res.reward || 0);
}

export async function rpcCreateDeposit(
  amount: number,
  method: string,
  phoneOrAccount: string,
  instantCredit: boolean
): Promise<string> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('create_deposit', {
    p_amount: Math.round(amount),
    p_method: cleanText(method, 2, 120),
    p_phone_or_account: cleanText(phoneOrAccount, 2, 80),
    p_instant_credit: instantCredit,
  });
  if (error) throw new Error(error.message);
  return String(data || '');
}

export async function rpcRequestWithdrawal(
  amount: number,
  method: string,
  account: string
): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.rpc('request_withdrawal', {
    p_amount: Math.round(amount),
    p_method: cleanText(method, 2, 120),
    p_account: cleanText(account, 2, 80),
  });
  if (error) throw new Error(error.message);
}

export async function rpcPurchaseSolarUnit(unitId: string, quantity: number): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data: unitRow } = await supabase
    .from('projects')
    .select('status')
    .eq('id', unitId)
    .maybeSingle();

  if (unitRow && unitRow.status !== 'active') {
    throw new Error('Cette unité solaire est actuellement indisponible.');
  }

  const { error } = await supabase.rpc('purchase_vip_product', {
    p_project_id: unitId,
    p_quantity: Math.max(1, Math.min(20, Math.round(quantity))),
  });
  if (error) throw new Error(error.message);
}

export async function apiUpdateWithdrawalAccount(
  uid: string,
  data: { country: string; method: string; account: string; holder: string }
): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const fallbackMethod =
    AUTHORIZED_COUNTRIES.find((c) => c.country === data.country)?.methods[0] ||
    data.method;

  const { error } = await supabase
    .from('profiles')
    .update({
      withdrawal_country: cleanText(data.country, 2, 60),
      withdrawal_method: cleanText(data.method || fallbackMethod, 2, 80),
      withdrawal_account: cleanText(data.account, 4, 80),
      withdrawal_holder: cleanText(data.holder, 2, 100),
      updated_at: new Date().toISOString(),
    })
    .eq('uid', uid);
  if (error) throw new Error(error.message);
}

export async function apiChangePassword(newPassword: string): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  if (newPassword.length < 6) {
    throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
}

export async function rpcRedeemGiftCode(code: string): Promise<number> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('redeem_gift_code', {
    p_code: code.trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
  const res = (data || {}) as Record<string, unknown>;
  return Number(res.amount || 0);
}

export async function apiAdminUpsertUnit(unit: SolarUnit): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const nowIso = new Date().toISOString();
  const minInv = Math.max(500, Math.round(unit.minInvestment || 4000));
  const daily = Math.max(50, Math.round(unit.dailyIncome || getUnitDailyIncome(unit)));
  const days = Math.max(1, Math.min(3650, Math.round(unit.durationDays || 90)));
  const returnRate = Math.max(1, Math.round(((daily * days) / minInv) * 100));

  const { error } = await supabase.from('projects').upsert({
    id: unit.id,
    title: cleanText(unit.title, 2, 120),
    category: cleanText(unit.category, 2, 80),
    description: cleanText(unit.description, 2, 1000),
    location: cleanText(unit.location, 2, 120),
    image_url: cleanText(unit.imageUrl, 1, 500),
    return_rate: returnRate,
    duration_days: days,
    min_investment: minInv,
    daily_income: daily,
    target_amount: Math.round(unit.targetAmount || 20000000),
    raised_amount: Math.round(unit.raisedAmount || 0),
    investors_count: Math.round(unit.investorsCount || 0),
    status: unit.status === 'coming_soon' ? 'coming_soon' : 'active',
    visibility: unit.visibility === 'hidden' ? 'hidden' : 'public',
    updated_at: nowIso,
  });
  if (error) throw new Error(error.message);
}

export async function apiAdminUpdateUnitAvailability(
  unit: SolarUnit,
  isAvailable: boolean
): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const nextStatus: SolarUnit['status'] = isAvailable ? 'active' : 'coming_soon';
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('projects')
    .update({ status: nextStatus, updated_at: nowIso })
    .eq('id', unit.id)
    .select('id');

  if (error) throw new Error(error.message);

  if (!data || data.length === 0) {
    await apiAdminUpsertUnit({ ...unit, status: nextStatus });
  }
}

export async function apiAdminResetCatalog(): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const nowIso = new Date().toISOString();
  const rows = OFFICIAL_SOLAR_UNITS.map((u) => ({
    id: u.id,
    title: u.title,
    category: u.category,
    description: u.description,
    location: u.location,
    image_url: u.imageUrl,
    return_rate: u.returnRate,
    duration_days: u.durationDays,
    min_investment: u.minInvestment,
    daily_income: u.dailyIncome,
    target_amount: u.targetAmount,
    raised_amount: u.raisedAmount,
    investors_count: u.investorsCount,
    status: u.status,
    visibility: u.visibility,
    updated_at: nowIso,
  }));
  const { error } = await supabase.from('projects').upsert(rows);
  if (error) throw new Error(error.message);
}

export async function apiAdminDeleteUnit(unitId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const cleanId = cleanText(unitId, 1, 120);
  if (!cleanId) throw new Error('Identifiant du produit manquant.');

  const { data, error } = await supabase
    .from('projects')
    .delete()
    .eq('id', cleanId)
    .select('id');

  if (error) throw new Error(error.message);

  if (!data || data.length === 0) {
    const { data: stillExists } = await supabase
      .from('projects')
      .select('id')
      .eq('id', cleanId)
      .maybeSingle();
    if (stillExists) {
      throw new Error('Suppression refusée : droits administrateur requis.');
    }
  }
}

export async function rpcAdminProcessTransaction(
  txId: string,
  decision: 'approved' | 'rejected'
): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.rpc('admin_process_transaction', {
    p_tx_id: txId,
    p_next_status: decision,
  });
  if (error) throw new Error(error.message);
}

export async function rpcAdminAdjustBalance(
  targetUid: string,
  delta: number,
  reason: string
): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.rpc('admin_adjust_balance', {
    p_target_uid: targetUid,
    p_delta: Math.round(delta),
    p_reason: cleanText(reason, 1, 200),
  });
  if (error) throw new Error(error.message);
}

export async function rpcAdminGiftUnit(
  targetUid: string,
  unitId: string,
  quantity: number,
  reason: string
): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.rpc('admin_gift_product', {
    p_target_uid: targetUid,
    p_project_id: unitId,
    p_quantity: Math.max(1, Math.min(20, Math.round(quantity))),
    p_reason: cleanText(reason, 1, 200),
  });
  if (error) throw new Error(error.message);
}

export async function rpcAdminSetInvestmentStatus(
  investmentId: string,
  nextStatus: 'active' | 'suspended'
): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.rpc('admin_set_investment_status', {
    p_investment_id: investmentId,
    p_next_status: nextStatus,
  });
  if (error) {
    const msg = String(error.message || '');
    if (msg.includes('admin_set_investment_status') || msg.includes('Could not find the function')) {
      throw new Error(
        'Fonction SQL manquante : exécutez le script supabase/migrations/009_admin_suspend_investment.sql dans Supabase SQL Editor.'
      );
    }
    throw new Error(msg);
  }
}

export async function rpcAdminSaveGiftCode(gift: GiftCode): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.rpc('admin_upsert_gift_code', {
    p_code: gift.code.trim().toUpperCase(),
    p_min_amount: Math.max(10, Math.min(100, Math.round(gift.minAmount || 10))),
    p_max_amount: Math.max(10, Math.min(100, Math.round(gift.maxAmount || 100))),
    p_max_uses: Math.max(1, Math.round(gift.maxUses || 1000)),
    p_is_active: gift.isActive !== false,
  });
  if (error) throw new Error(error.message);
}

export async function apiAdminSaveSettings(nextSettings: PlatformSettings): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const rawPaymentUrl = String(nextSettings.depositPaymentUrl ?? '').trim();
  const safePaymentUrl = rawPaymentUrl
    ? sanitizeExternalUrl(rawPaymentUrl)
    : DEFAULT_DEPOSIT_PAYMENT_URL;
  if (rawPaymentUrl && !safePaymentUrl) {
    throw new Error('Lien de paiement Chaîne 1 invalide (utilisez une URL https:// valide).');
  }

  const rawSenegalUrl = String(nextSettings.senegalDepositPaymentUrl ?? '').trim();
  const safeSenegalUrl = rawSenegalUrl
    ? sanitizeExternalUrl(rawSenegalUrl)
    : DEFAULT_SENEGAL_DEPOSIT_PAYMENT_URL;
  if (rawSenegalUrl && !safeSenegalUrl) {
    throw new Error('Lien de paiement Chaîne 2 (Sénégal) invalide (utilisez une URL https:// valide).');
  }

  const baseRow = {
    id: 'global',
    referral_rate: Math.max(0, Math.min(50, Number(nextSettings.referralRate) || 30)),
    min_deposit: Math.max(500, Number(nextSettings.minDeposit) || 4000),
    min_withdrawal: Math.max(500, Number(nextSettings.minWithdrawal) || 1000),
    support_phone: cleanText(nextSettings.supportPhone, 2, 40),
    support_email: cleanText(nextSettings.supportEmail, 3, 120),
    admin_phone: ADMIN_CANONICAL_PHONE,
    announcement: cleanText(nextSettings.announcement, 2, 500),
    allow_multiple_same_vip: nextSettings.allowMultipleSameVip !== false,
    visibility: 'public',
    updated_at: new Date().toISOString(),
  };

  const extendedRow = {
    ...baseRow,
    auto_payout_enabled: Boolean(nextSettings.autoPayoutEnabled),
    deposit_payment_url: safePaymentUrl || DEFAULT_DEPOSIT_PAYMENT_URL,
    senegal_deposit_payment_url: safeSenegalUrl || DEFAULT_SENEGAL_DEPOSIT_PAYMENT_URL,
  };

  const { error } = await supabase.from('settings').upsert(extendedRow);

  if (error) {
    const msg = String(error.message || '');
    if (
      msg.includes('auto_payout_enabled') ||
      msg.includes('deposit_payment_url') ||
      msg.includes('senegal_deposit_payment_url')
    ) {
      const retry = await supabase.from('settings').upsert(baseRow);
      if (retry.error) throw new Error(retry.error.message);
      return;
    }
    throw new Error(error.message);
  }
}

async function getAccessToken(): Promise<string> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Session expirée. Veuillez vous reconnecter.');
  }
  return token;
}

async function callBackendApi<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: Record<string, unknown>; authRequired?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.authRequired !== false) {
    headers.Authorization = `Bearer ${await getAccessToken()}`;
  } else if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      headers.Authorization = `Bearer ${data.session.access_token}`;
    }
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(data.error || data.message || `Erreur serveur (${res.status}).`));
  }
  return data as T;
}

export async function fetchSasPayConfigCheck(): Promise<SasPayConfigStatus> {
  return callBackendApi<SasPayConfigStatus>('/api/saspay/config-check', {
    authRequired: false,
  });
}

export async function fetchSasPayRates(): Promise<{
  configured: boolean;
  rates: SasPayRateInfo[];
}> {
  return callBackendApi<{ configured: boolean; rates: SasPayRateInfo[] }>(
    '/api/saspay/rates'
  );
}

export async function initiateSasPayDeposit(payload: {
  amount: number;
  flow: 'softpay' | 'checkout';
  countryIso: string;
  networkCode: string;
  phone: string;
  otp?: string;
  idempotencyKey?: string;
}): Promise<SasPayDepositInitResult> {
  return callBackendApi<SasPayDepositInitResult>('/api/saspay/deposits/initiate', {
    method: 'POST',
    body: payload,
  });
}

export async function confirmSasPayDepositOtp(
  txId: string,
  otp: string
): Promise<{ transactionId: string; status: string; message: string; settled: boolean }> {
  return callBackendApi(`/api/saspay/deposits/${encodeURIComponent(txId)}/confirm-otp`, {
    method: 'POST',
    body: { otp },
  });
}

export async function retrySasPayDeposit(
  txId: string
): Promise<SasPayDepositInitResult> {
  return callBackendApi<SasPayDepositInitResult>(
    `/api/saspay/deposits/${encodeURIComponent(txId)}/retry`,
    { method: 'POST', body: {} }
  );
}

export async function verifySasPayDeposit(
  txId: string
): Promise<SasPayDepositVerifyResult> {
  return callBackendApi<SasPayDepositVerifyResult>(
    `/api/saspay/deposits/${encodeURIComponent(txId)}/verify`
  );
}

export async function initiateSasPayPayout(
  txId: string
): Promise<SasPayPayoutResult> {
  return callBackendApi<SasPayPayoutResult>('/api/saspay/payouts/initiate', {
    method: 'POST',
    body: { txId },
  });
}

export async function verifySasPayPayout(txId: string): Promise<{
  transactionId: string;
  payoutId: string;
  status: string;
  chargedAmount?: number | null;
  netAmount?: number | null;
}> {
  return callBackendApi(`/api/saspay/payouts/${encodeURIComponent(txId)}/verify`);
}

export async function fetchLatestPendingWithdrawalId(
  userUid: string
): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from('transactions')
    .select('id')
    .eq('user_id', userUid)
    .eq('type', 'withdrawal')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ? String(data.id) : null;
}

export function mapNotificationRow(row: Record<string, unknown>): PlatformNotification {
  return {
    id: String(row.id || ''),
    headerTitle: String(row.header_title ?? row.headerTitle ?? 'Notification'),
    welcomeTitle: String(row.welcome_title ?? row.welcomeTitle ?? 'Bienvenue sur HELIOS !'),
    content: String(row.content || ''),
    telegramUrl: String(row.telegram_url ?? row.telegramUrl ?? ''),
    telegramButtonText: String(
      row.telegram_button_text ?? row.telegramButtonText ?? 'Rejoindre le groupe Telegram'
    ),
    okButtonText: String(row.ok_button_text ?? row.okButtonText ?? 'OK'),
    isActive: row.is_active !== undefined ? row.is_active !== false : row.isActive !== false,
    targetMode:
      (row.target_mode ?? row.targetMode) === 'selected' ? 'selected' : 'all',
    targetUserUids: Array.isArray(row.target_user_uids ?? row.targetUserUids)
      ? ((row.target_user_uids ?? row.targetUserUids) as unknown[]).map(String)
      : [],
    displayFrequency:
      (row.display_frequency ?? row.displayFrequency) === 'every_login'
        ? 'every_login'
        : 'once',
    publishedAt: String(
      row.published_at ?? row.publishedAt ?? row.created_at ?? new Date().toISOString()
    ),
    updatedAt: row.updated_at || row.updatedAt ? String(row.updated_at ?? row.updatedAt) : undefined,
  };
}

function getLocalOnceDismissKey(userUid: string, notificationId: string): string {
  return `hv_notif_once_${userUid}_${notificationId}`;
}

function getSessionDismissKey(
  userUid: string,
  loginSessionId: string,
  notificationId: string
): string {
  return `hv_notif_session_${userUid}_${loginSessionId}_${notificationId}`;
}

export function hasLocalNotificationDismissed(
  userUid: string,
  notification: PlatformNotification,
  loginSessionId: string
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (notification.displayFrequency === 'every_login') {
      return (
        window.sessionStorage.getItem(
          getSessionDismissKey(userUid, loginSessionId, notification.id)
        ) === '1'
      );
    }
    return (
      window.localStorage.getItem(getLocalOnceDismissKey(userUid, notification.id)) === '1'
    );
  } catch {
    return false;
  }
}

export function saveLocalNotificationDismissal(
  userUid: string,
  notification: PlatformNotification,
  loginSessionId: string
): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      getSessionDismissKey(userUid, loginSessionId, notification.id),
      '1'
    );
    if (notification.displayFrequency === 'once') {
      window.localStorage.setItem(getLocalOnceDismissKey(userUid, notification.id), '1');
    }
  } catch {
    // Ignorer si stockage navigateur restreint
  }
}

export async function fetchActiveNotificationsForUser(userUid: string): Promise<{
  notifications: PlatformNotification[];
  dismissedIds: string[];
}> {
  if (!supabase || !userUid) {
    return { notifications: [], dismissedIds: [] };
  }

  const [notifRes, dismissRes] = await Promise.all([
    supabase
      .from('platform_notifications')
      .select('*')
      .eq('is_active', true)
      .order('published_at', { ascending: false }),
    supabase
      .from('notification_dismissals')
      .select('notification_id')
      .eq('user_id', userUid),
  ]);

  if (!notifRes.error) {
    const notifications = (notifRes.data || [])
      .map((r) => mapNotificationRow(r as Record<string, unknown>))
      .filter(
        (n) =>
          n.isActive &&
          (n.targetMode === 'all' || n.targetUserUids.includes(userUid))
      )
      .map((n) => ({ ...n, targetUserUids: [] }));

    return {
      notifications,
      dismissedIds: (dismissRes.data || []).map((d) => String(d.notification_id || '')),
    };
  }

  // Fallback backend API si la table Supabase n'est pas encore créée
  try {
    const res = await callBackendApi<{
      notifications?: PlatformNotification[];
      dismissedIds?: string[];
    }>('/api/notifications/active');
    if (Array.isArray(res.notifications)) {
      return {
        notifications: res.notifications.map((n) =>
          mapNotificationRow(n as unknown as Record<string, unknown>)
        ),
        dismissedIds: Array.isArray(res.dismissedIds) ? res.dismissedIds : [],
      };
    }
  } catch {
    // Fallback notification officielle par défaut ci-dessous
  }

  return {
    notifications: [DEFAULT_PLATFORM_NOTIFICATION],
    dismissedIds: [],
  };
}

export async function dismissNotificationForUser(
  userUid: string,
  notification: PlatformNotification,
  loginSessionId: string
): Promise<void> {
  saveLocalNotificationDismissal(userUid, notification, loginSessionId);

  if (!supabase || !userUid || notification.displayFrequency !== 'once') {
    return;
  }

  const dismissalId = `dismiss_${userUid}_${notification.id}`;
  const { error } = await supabase.from('notification_dismissals').upsert(
    {
      id: dismissalId,
      notification_id: notification.id,
      user_id: userUid,
      dismissed_at: new Date().toISOString(),
    },
    { onConflict: 'notification_id,user_id' }
  );

  if (!error) return;

  try {
    await callBackendApi('/api/notifications/dismiss', {
      method: 'POST',
      body: { notificationId: notification.id },
    });
  } catch {
    // Déjà mémorisé localement
  }
}

export async function fetchAdminNotifications(): Promise<{
  notifications: PlatformNotification[];
  schemaMissing: boolean;
}> {
  if (!supabase) {
    return { notifications: [DEFAULT_PLATFORM_NOTIFICATION], schemaMissing: false };
  }

  const { data, error } = await supabase
    .from('platform_notifications')
    .select('*')
    .order('published_at', { ascending: false });

  if (!error) {
    return {
      notifications: (data || []).map((r) => mapNotificationRow(r as Record<string, unknown>)),
      schemaMissing: false,
    };
  }

  if (isSchemaMissingError(error)) {
    try {
      const res = await callBackendApi<{
        notifications?: PlatformNotification[];
        schemaMissing?: boolean;
      }>('/api/notifications/admin');
      if (Array.isArray(res.notifications)) {
        return {
          notifications: res.notifications.map((n) =>
            mapNotificationRow(n as unknown as Record<string, unknown>)
          ),
          schemaMissing: Boolean(res.schemaMissing),
        };
      }
    } catch {
      // Fallback ci-dessous
    }
    return { notifications: [DEFAULT_PLATFORM_NOTIFICATION], schemaMissing: true };
  }

  throw new Error(error.message);
}

export async function apiAdminSaveNotification(
  notification: PlatformNotification,
  isNew: boolean
): Promise<{ notification: PlatformNotification; schemaMissing: boolean }> {
  if (!supabase) throw new Error('Supabase non configuré.');

  const trimmedUrl = String(notification.telegramUrl || '').trim();
  const safeUrl = trimmedUrl ? sanitizeExternalUrl(trimmedUrl) : '';
  if (trimmedUrl && !safeUrl) {
    throw new Error(
      'Lien Telegram invalide. Utilisez une adresse commençant par https://, http:// ou tg://'
    );
  }

  const cleanContent = cleanText(notification.content, 1, 4000);
  if (!cleanContent) {
    throw new Error('Le contenu de la notification ne peut pas être vide.');
  }

  const nowIso = new Date().toISOString();
  const payload = {
    id: isNew ? `notif_${Date.now()}` : notification.id || `notif_${Date.now()}`,
    headerTitle: cleanText(notification.headerTitle, 1, 80) || 'Notification',
    welcomeTitle: cleanText(notification.welcomeTitle, 0, 140),
    content: cleanContent,
    telegramUrl: safeUrl || '',
    telegramButtonText:
      cleanText(notification.telegramButtonText, 1, 80) || 'Rejoindre le groupe Telegram',
    okButtonText: cleanText(notification.okButtonText, 1, 40) || 'OK',
    isActive: notification.isActive !== false,
    targetMode: notification.targetMode === 'selected' ? ('selected' as const) : ('all' as const),
    targetUserUids: Array.from(new Set((notification.targetUserUids || []).filter(Boolean))),
    displayFrequency:
      notification.displayFrequency === 'every_login'
        ? ('every_login' as const)
        : ('once' as const),
    publishedAt: isNew ? nowIso : notification.publishedAt || nowIso,
    isNew,
  };

  const { error } = await supabase.from('platform_notifications').upsert({
    id: payload.id,
    header_title: payload.headerTitle,
    welcome_title: payload.welcomeTitle,
    content: payload.content,
    telegram_url: payload.telegramUrl,
    telegram_button_text: payload.telegramButtonText,
    ok_button_text: payload.okButtonText,
    is_active: payload.isActive,
    target_mode: payload.targetMode,
    target_user_uids: payload.targetUserUids,
    display_frequency: payload.displayFrequency,
    published_at: payload.publishedAt,
    updated_at: nowIso,
  });

  if (!error) {
    return {
      notification: {
        ...payload,
        updatedAt: nowIso,
      },
      schemaMissing: false,
    };
  }

  if (isSchemaMissingError(error)) {
    const res = await callBackendApi<{
      notification?: PlatformNotification;
      schemaMissing?: boolean;
    }>('/api/notifications/admin', {
      method: 'POST',
      body: payload,
    });
    if (res.notification) {
      return {
        notification: mapNotificationRow(res.notification as unknown as Record<string, unknown>),
        schemaMissing: Boolean(res.schemaMissing),
      };
    }
  }

  throw new Error(error.message);
}

export async function apiAdminDeleteNotification(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.from('platform_notifications').delete().eq('id', id);
  if (!error) return;

  if (isSchemaMissingError(error)) {
    const token = await getAccessToken();
    const res = await fetch(`/api/notifications/admin/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    if (res.ok) return;
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(String(data.error || 'Suppression impossible.'));
  }

  throw new Error(error.message);
}

