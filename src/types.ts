export type TabId =
  | 'home'
  | 'projects'
  | 'investments'
  | 'team'
  | 'account'
  | 'missions'
  | 'checkin'
  | 'admin';

export type AccountSubView =
  | 'menu'
  | 'history'
  | 'withdrawal_account'
  | 'password'
  | 'about'
  | 'support'
  | 'gift_code';

export type AuthMode = 'login' | 'register';

export interface CountryConfig {
  country: string;
  dialCode: string;
  methods: string[];
}

export interface SolarUnit {
  id: string;
  title: string;
  category: string;
  description: string;
  location: string;
  imageUrl: string;
  returnRate: number;
  durationDays: number;
  minInvestment: number;
  dailyIncome: number;
  targetAmount: number;
  raisedAmount: number;
  investorsCount: number;
  status: 'active' | 'coming_soon';
  visibility: 'public' | 'hidden';
  createdAt?: string;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone: string;
  withdrawalCountry: string;
  withdrawalMethod: string;
  withdrawalAccount: string;
  withdrawalHolder: string;
  balance: number;
  totalInvested: number;
  totalEarned: number;
  referralCode: string;
  referredBy: string;
  referralBonus: number;
  referralCount: number;
  checkinTotal: number;
  checkinDays: number;
  lastCheckinDate: string;
  claimedMissions: string[];
  redeemedGiftCodes: string[];
  role: 'user' | 'admin';
  createdAt: string;
  updatedAt: string;
}

export interface UnitContract {
  id: string;
  userId: string;
  userName: string;
  projectId: string;
  projectTitle: string;
  projectCategory: string;
  amount: number;
  dailyIncome: number;
  returnRate: number;
  expectedProfit: number;
  durationDays: number;
  daysCredited: number;
  totalEarnedSoFar: number;
  purchasedAtMs: number;
  suspendedAtMs?: number | null;
  status: 'active' | 'suspended' | 'expired';
  createdAt: string;
  updatedAt: string;
}

export type TransactionType =
  | 'deposit'
  | 'withdrawal'
  | 'investment'
  | 'credit'
  | 'referral'
  | 'gift'
  | 'checkin';

export type TransactionStatus = 'pending' | 'approved' | 'rejected' | 'completed';

export interface TransactionRecord {
  id: string;
  userId: string;
  userName: string;
  type: TransactionType;
  amount: number;
  method: string;
  phoneOrAccount: string;
  reference: string;
  status: TransactionStatus;
  provider?: string;
  providerFlow?: string;
  providerTxId?: string;
  checkoutUrl?: string;
  providerStatus?: string;
  chargedAmount?: number | null;
  netAmount?: number | null;
  currency?: string;
  countryIso?: string;
  networkCode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralRecord {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredName: string;
  level: 1 | 2 | 3;
  commissionEarned: number;
  status: 'active' | 'rewarded';
  createdAt: string;
  updatedAt: string;
}

export interface GiftCode {
  code: string;
  minAmount: number;
  maxAmount: number;
  maxUses: number;
  usesCount: number;
  isActive: boolean;
}

export interface PlatformSettings {
  id: string;
  referralRate: number;
  minDeposit: number;
  minWithdrawal: number;
  supportPhone: string;
  supportEmail: string;
  adminPhone: string;
  announcement: string;
  allowMultipleSameVip: boolean;
  autoPayoutEnabled?: boolean;
  depositPaymentUrl?: string;
  senegalDepositPaymentUrl?: string;
  visibility: 'public';
  updatedAt?: string;
}

export interface MissionItem {
  id: string;
  badge: string;
  kind: 'referral' | 'product';
  projectId?: string;
  title: string;
  description: string;
  target: number;
  reward: number;
}

export interface ContractMetrics {
  dailyIncome: number;
  durationDays: number;
  daysElapsed: number;
  daysRemaining: number;
  totalEarnedSoFar: number;
  isSuspended: boolean;
  isExpired: boolean;
  displayStatus: string;
}

export interface SasPayRateInfo {
  countryCode: string;
  countryName: string;
  currency: string;
  networkCode: string;
  networkName: string;
  payinAvailable: boolean;
  otpRequired: boolean;
  otpInstructions: string;
  payoutAvailable: boolean;
}

export interface SasPayConfigStatus {
  configured: boolean;
  environment: 'sandbox' | 'live' | 'unconfigured';
  diagnostics?: {
    hasApiKey: boolean;
    hasWebhookSecret: boolean;
    hasServiceRoleKey: boolean;
    appUrlConfigured: boolean;
    webhookUrl: string;
    countriesReachable: boolean;
    ratesReachable: boolean;
    ratesCount: number;
  };
}

export interface SasPayDepositInitResult {
  transactionId: string;
  flow: 'softpay' | 'checkout';
  paymentId?: string | null;
  checkoutSessionId?: string;
  checkoutUrl: string;
  bankTransfer?: Record<string, unknown> | null;
  status: string;
  message?: string;
  currency: string;
}

export interface SasPayDepositVerifyResult {
  transactionId: string;
  paymentId?: string;
  status: string;
  settled: boolean;
  alreadySettled?: boolean;
  chargedAmount?: number | null;
  netAmount?: number | null;
  currency?: string;
}

export interface SasPayPayoutResult {
  txId: string;
  payoutId: string;
  status: string;
  currency: string;
  countryIso: string;
  networkCode: string;
  netPayoutAmount: number;
  message: string;
}

export type NotificationTargetMode = 'all' | 'selected';
export type NotificationDisplayFrequency = 'once' | 'every_login';

export interface PlatformNotification {
  id: string;
  headerTitle: string;
  welcomeTitle: string;
  content: string;
  telegramUrl: string;
  telegramButtonText: string;
  okButtonText: string;
  isActive: boolean;
  targetMode: NotificationTargetMode;
  targetUserUids: string[];
  displayFrequency: NotificationDisplayFrequency;
  publishedAt: string;
  updatedAt?: string;
}

