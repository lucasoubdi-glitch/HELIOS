import type {
  ContractMetrics,
  CountryConfig,
  GiftCode,
  MissionItem,
  PlatformNotification,
  PlatformSettings,
  SolarUnit,
  TransactionType,
  UnitContract,
} from './types';
import { formatCurrency, formatFCFA } from './utils/formatCurrency';

export { formatCurrency, formatFCFA };

export const BRAND_NAME = 'HELIOS';
export const BRAND_CODE_PREFIX = 'HV';
export const APP_TIMEZONE = 'Africa/Ouagadougou';
export const DAILY_CHECKIN_REWARD = 50;

export const BRAND_IMAGES = {
  brandHero: '/src/assets/images/helios_3d_hero_grid_1797289644669.jpg',
  hero: '/src/assets/images/helios_3d_hero_grid_1797289644669.jpg',
  nomad: '/src/assets/images/helios_3d_nomad_s1_1797289646927.jpg',
  hybrid: '/src/assets/images/helios_3d_hybrid_x2_1797289647014.jpg',
  foldable: '/src/assets/images/helios_3d_fold_v3_1797289646408.jpg',
  ultraLfp: '/src/assets/images/helios_3d_ultra_lfp_1797289649341.jpg',
  titan6: '/src/assets/images/helios_3d_titan_6_1797358229464.jpg',
  horizon7: '/src/assets/images/helios_3d_horizon_7_1797358230262.jpg',
  apex8: '/src/assets/images/helios_3d_apex_8_1797358230648.jpg',
  showroom: '/src/assets/images/helios_3d_missions_hub_1797289647857.jpg',
} as const;

export const AUTHORIZED_COUNTRIES: CountryConfig[] = [
  {
    country: 'Burkina Faso',
    dialCode: '+226',
    methods: [
      'Orange Money Burkina',
      'Moov Money Burkina',
      'Wave Burkina',
      'Virement Bancaire',
    ],
  },
  {
    country: "Côte d'Ivoire",
    dialCode: '+225',
    methods: [
      "Orange Money Côte d'Ivoire",
      "MTN MoMo Côte d'Ivoire",
      "Moov Money Côte d'Ivoire",
      "Wave Côte d'Ivoire",
      'Virement Bancaire',
    ],
  },
  {
    country: 'Sénégal',
    dialCode: '+221',
    methods: [
      'Wave Sénégal',
      'Orange Money Sénégal',
      'Free Money',
      'Virement Bancaire',
    ],
  },
  {
    country: 'Bénin',
    dialCode: '+229',
    methods: [
      'MTN MoMo Bénin',
      'Moov Money Bénin',
      'Celtiis Cash',
      'Virement Bancaire',
    ],
  },
  {
    country: 'Togo',
    dialCode: '+228',
    methods: ['TMoney', 'Flooz Moov', 'Virement Bancaire'],
  },
  {
    country: 'Cameroun',
    dialCode: '+237',
    methods: [
      'Orange Money Cameroun',
      'MTN MoMo Cameroun',
      'Virement Bancaire',
    ],
  },
];

export const WITHDRAWAL_NETWORKS = [
  'T-Money (Togocom)',
  'Moov Money',
  'MTN Mobile Money',
  'Orange Money',
  'Wave',
  'Free Money',
  'Airtel Money',
  'Celtiis Cash',
  'Expresso',
] as const;

export const RECHARGE_CHANNELS = [
  {
    id: 'Mobile Money (Burkina Faso · Bénin · Côte d\'Ivoire · Togo)',
    label: 'Mobile Money (Burkina Faso · Bénin · Côte d\'Ivoire · Togo)',
  },
  {
    id: 'Mobile Money & Wave (Sénégal · Côte d\'Ivoire · Cameroun)',
    label: 'Mobile Money & Wave (Sénégal · Côte d\'Ivoire · Cameroun)',
  },
];

export interface SasPayCountryOperators {
  country: string;
  iso: string;
  currency: 'XOF' | 'XAF';
  dialCode: string;
  networks: Array<{ code: string; label: string }>;
}

export const SASPAY_DEPOSIT_COUNTRIES: SasPayCountryOperators[] = [
  {
    country: 'Burkina Faso',
    iso: 'BF',
    currency: 'XOF',
    dialCode: '+226',
    networks: [
      { code: 'orange_bf', label: 'Orange Money Burkina' },
      { code: 'moov_bf', label: 'Moov Money Burkina' },
    ],
  },
  {
    country: "Côte d'Ivoire",
    iso: 'CI',
    currency: 'XOF',
    dialCode: '+225',
    networks: [
      { code: 'orange_ci', label: "Orange Money Côte d'Ivoire" },
      { code: 'wave_ci', label: "Wave Côte d'Ivoire" },
      { code: 'mtn_ci', label: "MTN MoMo Côte d'Ivoire" },
      { code: 'moov_ci', label: "Moov Money Côte d'Ivoire" },
    ],
  },
  {
    country: 'Sénégal',
    iso: 'SN',
    currency: 'XOF',
    dialCode: '+221',
    networks: [
      { code: 'wave_sn', label: 'Wave Sénégal' },
      { code: 'orange_sn', label: 'Orange Money Sénégal' },
      { code: 'freemoney_sn', label: 'Free Money Sénégal' },
      { code: 'wizall_sn', label: 'Wizall Sénégal' },
    ],
  },
  {
    country: 'Bénin',
    iso: 'BJ',
    currency: 'XOF',
    dialCode: '+229',
    networks: [
      { code: 'mtn_bj', label: 'MTN MoMo Bénin' },
      { code: 'moov_bj', label: 'Moov Money Bénin' },
      { code: 'celtiis_bj', label: 'Celtiis Cash Bénin' },
    ],
  },
  {
    country: 'Togo',
    iso: 'TG',
    currency: 'XOF',
    dialCode: '+228',
    networks: [
      { code: 'togocel', label: 'TMoney (Togocel)' },
      { code: 'moov_tg', label: 'Flooz Moov Togo' },
    ],
  },
  {
    country: 'Cameroun',
    iso: 'CM',
    currency: 'XAF',
    dialCode: '+237',
    networks: [
      { code: 'orange_cm', label: 'Orange Money Cameroun' },
      { code: 'mtn_cm', label: 'MTN MoMo Cameroun' },
    ],
  },
];

export const PRESET_RECHARGE_AMOUNTS = [5000, 10000, 15000, 60000];
export const WITHDRAWAL_FEE_RATE = 0.2;

export const SUPPORT_CHANNELS = [
  {
    id: 'telegram_support',
    label: 'Assistance Telegram',
    href: 'https://t.me/ManagerProfe',
  },
  {
    id: 'telegram_channel',
    label: 'Chaîne officielle HELIOS',
    href: 'https://t.me/HELLIOSVOLTRA',
  },
  {
    id: 'telegram_group',
    label: 'Communauté partenaires',
    href: 'https://t.me/HELLIOSVOLTRA',
  },
];

export const MISSIONS_CATALOG: MissionItem[] = [
  {
    id: 'mission_ref_3',
    badge: 'Lv1',
    kind: 'referral',
    title: 'Invitez 3 investisseurs de niveau 1 :',
    description: 'Invitez 3 investisseurs de niveau 1 :',
    target: 3,
    reward: 1000,
  },
  {
    id: 'mission_ref_10',
    badge: 'Lv2',
    kind: 'referral',
    title: 'Invitez 10 investisseurs de niveau 1 :',
    description: 'Invitez 10 investisseurs de niveau 1 :',
    target: 10,
    reward: 2500,
  },
  {
    id: 'mission_ref_30',
    badge: 'Lv3',
    kind: 'referral',
    title: 'Invitez 30 investisseurs de niveau 1 :',
    description: 'Invitez 30 investisseurs de niveau 1 :',
    target: 30,
    reward: 5000,
  },
  {
    id: 'mission_unit_vip_2',
    badge: 'Produit',
    kind: 'product',
    projectId: 'vip_2',
    title: 'Achetez « Helios 2 » pour obtenir :',
    description: 'Achetez « Helios 2 » pour obtenir :',
    target: 1,
    reward: 70,
  },
  {
    id: 'mission_unit_vip_3',
    badge: 'Produit',
    kind: 'product',
    projectId: 'vip_3',
    title: 'Achetez « Helios 3 » pour obtenir :',
    description: 'Achetez « Helios 3 » pour obtenir :',
    target: 1,
    reward: 150,
  },
  {
    id: 'mission_unit_vip_4',
    badge: 'Produit',
    kind: 'product',
    projectId: 'vip_4',
    title: 'Achetez « Helios 4 » pour obtenir :',
    description: 'Achetez « Helios 4 » pour obtenir :',
    target: 1,
    reward: 300,
  },
  {
    id: 'mission_unit_vip_5',
    badge: 'Produit',
    kind: 'product',
    projectId: 'vip_5',
    title: 'Achetez « Helios 5 » pour obtenir :',
    description: 'Achetez « Helios 5 » pour obtenir :',
    target: 1,
    reward: 600,
  },
  {
    id: 'mission_unit_vip_6',
    badge: 'Produit',
    kind: 'product',
    projectId: 'vip_6',
    title: 'Achetez « Helios 6 » pour obtenir :',
    description: 'Achetez « Helios 6 » pour obtenir :',
    target: 1,
    reward: 1200,
  },
  {
    id: 'mission_unit_vip_7',
    badge: 'Produit',
    kind: 'product',
    projectId: 'vip_7',
    title: 'Achetez « Helios 7 » pour obtenir :',
    description: 'Achetez « Helios 7 » pour obtenir :',
    target: 1,
    reward: 2500,
  },
  {
    id: 'mission_unit_vip_8',
    badge: 'Produit',
    kind: 'product',
    projectId: 'vip_8',
    title: 'Achetez « Helios 8 » pour obtenir :',
    description: 'Achetez « Helios 8 » pour obtenir :',
    target: 1,
    reward: 5000,
  },
];

export const ADMIN_CANONICAL_COUNTRY = 'Burkina Faso';
export const ADMIN_CANONICAL_PHONE = '+226 77409899';
export const ADMIN_CANONICAL_EMAIL = '22677409899@heliosvolta.africa';

export function isStrictAdminIdentity(
  profile:
    | {
        phone?: string | null;
        email?: string | null;
      }
    | null
    | undefined
): boolean {
  if (!profile) return false;
  const normalizedPhone = String(profile.phone || '').replace(/\s+/g, ' ').trim();
  const normalizedEmail = String(profile.email || '').trim().toLowerCase();
  return (
    normalizedPhone === ADMIN_CANONICAL_PHONE &&
    normalizedEmail === ADMIN_CANONICAL_EMAIL
  );
}

export const DEFAULT_DEPOSIT_PAYMENT_URL = 'https://link.alphapay.me/axrzxnml51i';
export const DEFAULT_SENEGAL_DEPOSIT_PAYMENT_URL = 'https://payliv.shop/pay/plv_rkermm7f';

export const DEFAULT_SETTINGS: PlatformSettings = {
  id: 'global',
  referralRate: 30,
  minDeposit: 4000,
  minWithdrawal: 1000,
  supportPhone: '+226 70 00 88 99',
  supportEmail: 'support@heliosvolta.africa',
  adminPhone: ADMIN_CANONICAL_PHONE,
  announcement:
    `Programme Gamme Solaire HELIOS : 5 unités autonomes dès ${formatFCFA(4000)} avec rendement quotidien automatique pendant 90 jours.`,
  allowMultipleSameVip: true,
  autoPayoutEnabled: false,
  depositPaymentUrl: DEFAULT_DEPOSIT_PAYMENT_URL,
  senegalDepositPaymentUrl: DEFAULT_SENEGAL_DEPOSIT_PAYMENT_URL,
  visibility: 'public',
};

export const OFFICIAL_TELEGRAM_GROUP_URL = 'https://t.me/HELLIOSVOLTRA';

export function sanitizeExternalUrl(rawUrl: string | undefined | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'tg:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const DEFAULT_PLATFORM_NOTIFICATION: PlatformNotification = {
  id: 'notif_helios_welcome_v1',
  headerTitle: 'Notification',
  welcomeTitle: 'Bienvenue sur HELIOS !',
  content: [
    'Bienvenue dans votre espace HELIOS.',
    '',
    'Découvrez nos unités solaires et profitez des fonctionnalités disponibles sur notre plateforme.',
    '',
    '- Activation et gestion des unités solaires.',
    '- Consultation des revenus et historiques.',
    '- Pointage quotidien.',
    '- Programme de parrainage et commissions selon les conditions applicables.',
    '- Dépôts et demandes de retrait.',
  ].join('\n'),
  telegramUrl: OFFICIAL_TELEGRAM_GROUP_URL,
  telegramButtonText: 'Rejoindre le groupe Telegram',
  okButtonText: 'OK',
  isActive: true,
  targetMode: 'all',
  targetUserUids: [],
  displayFrequency: 'once',
  publishedAt: '2026-01-01T00:00:00.000Z',
};

export const OFFICIAL_SOLAR_UNITS: SolarUnit[] = [
  {
    id: 'vip_1',
    title: 'Unité 1 · Helios S1 Nomade',
    category: 'Station Portable LFP · 500 Wh · Norme CE',
    description:
      `Conception européenne en aluminium anodisé vert forêt et cuivre satiné, prise secteur 230 V pur sinus et port USB-C 100 W. Génère ${formatFCFA(400)} par jour pendant 90 jours.`,
    location: 'Ingénierie Munich & Zurich · Standard CE',
    imageUrl: BRAND_IMAGES.nomad,
    returnRate: 900,
    durationDays: 90,
    minInvestment: 4000,
    dailyIncome: 400,
    targetAmount: 20000000,
    raisedAmount: 8400000,
    investorsCount: 310,
    status: 'active',
    visibility: 'public',
  },
  {
    id: 'vip_2',
    title: 'Unité 2 · Helios X2 Résidentiel',
    category: 'Onduleur Hybride · 1,5 kWh · Certifié TÜV',
    description:
      `Module mural de conception suisse avec régulateur MPPT haute précision et gestion thermique silencieuse. Génère ${formatFCFA(1000)} par jour pendant 90 jours.`,
    location: 'Hubs Lyon & Genève · Garantie Europe',
    imageUrl: BRAND_IMAGES.hybrid,
    returnRate: 1500,
    durationDays: 90,
    minInvestment: 6000,
    dailyIncome: 1000,
    targetAmount: 30000000,
    raisedAmount: 14400000,
    investorsCount: 245,
    status: 'active',
    visibility: 'public',
  },
  {
    id: 'vip_3',
    title: 'Unité 3 · Helios Fold V Pro',
    category: 'Valise Solaire PERC · 3 kWh · IP66',
    description:
      `Panneaux monocristallins allemands à haut rendement (23,8 %) avec charnières en laiton brossé et châssis étanche. Génère ${formatFCFA(2500)} par jour pendant 90 jours.`,
    location: 'Distribution Paris, Bruxelles & Luxembourg',
    imageUrl: BRAND_IMAGES.foldable,
    returnRate: 1500,
    durationDays: 90,
    minInvestment: 15000,
    dailyIncome: 2500,
    targetAmount: 45000000,
    raisedAmount: 22500000,
    investorsCount: 180,
    status: 'active',
    visibility: 'public',
  },
  {
    id: 'vip_4',
    title: 'Unité 4 · Helios Ultra LFP',
    category: 'Armoire LFP Modulaire · 10 kWh · ISO 9001',
    description:
      `Baie de stockage européenne LiFePO4 6 000 cycles en acier brossé avec télémétrie intelligente pour sites professionnels. Génère ${formatFCFA(8000)} par jour pendant 90 jours.`,
    location: 'Pôle Industriel Francfort & Milan',
    imageUrl: BRAND_IMAGES.ultraLfp,
    returnRate: 1200,
    durationDays: 90,
    minInvestment: 60000,
    dailyIncome: 8000,
    targetAmount: 80000000,
    raisedAmount: 38400000,
    investorsCount: 96,
    status: 'active',
    visibility: 'public',
  },
  {
    id: 'vip_5',
    title: 'Unité 5 · Helios Sovereign Grid',
    category: 'Micro-Réseau Solaire · 25 kWh · Ingénierie UE',
    description:
      `Station photovoltaïque autonome de standard européen avec armoire haute tension et supervision continue. Génère ${formatFCFA(10000)} par jour pendant 90 jours.`,
    location: 'Centrale Européenne Munich & Rotterdam',
    imageUrl: BRAND_IMAGES.hero,
    returnRate: 900,
    durationDays: 90,
    minInvestment: 100000,
    dailyIncome: 10000,
    targetAmount: 150000000,
    raisedAmount: 65000000,
    investorsCount: 65,
    status: 'active',
    visibility: 'public',
  },
  {
    id: 'vip_6',
    title: 'Unité 6 · Helios Titan 50 kWh',
    category: 'Tour LFP Industrielle · 50 kWh · Norme VDE & CE',
    description:
      `Tour modulaire d’ingénierie germano-suisse en aluminium anodisé vert forêt et cuivre satiné, dotée d’un pilotage thermique actif et d’une télémétrie continue ISO 27001. Génère ${formatFCFA(20000)} par jour pendant 90 jours.`,
    location: 'Ingénierie Hambourg & Zurich · Standard VDE',
    imageUrl: BRAND_IMAGES.titan6,
    returnRate: 900,
    durationDays: 90,
    minInvestment: 200000,
    dailyIncome: 20000,
    targetAmount: 250000000,
    raisedAmount: 85000000,
    investorsCount: 42,
    status: 'active',
    visibility: 'public',
  },
  {
    id: 'vip_7',
    title: 'Unité 7 · Helios Horizon 120 kWh',
    category: 'Station Hybride Double Flux · 120 kWh · Certifié TÜV',
    description:
      `Architecture photovoltaïque européenne à double voilure monocristalline et châssis en alliage brossé haute dissipation thermique pour sites stratégiques. Génère ${formatFCFA(35000)} par jour pendant 90 jours.`,
    location: 'Pôles Stuttgart & Milan · Certification TÜV',
    imageUrl: BRAND_IMAGES.horizon7,
    returnRate: 900,
    durationDays: 90,
    minInvestment: 350000,
    dailyIncome: 35000,
    targetAmount: 400000000,
    raisedAmount: 120000000,
    investorsCount: 24,
    status: 'active',
    visibility: 'public',
  },
  {
    id: 'vip_8',
    title: 'Unité 8 · Helios Apex Megawatt',
    category: 'Centrale Autonome · 250 kWh · Standard EN 50549',
    description:
      `Station solaire européenne de référence en titane brossé et verre trempé antireflet avec supervision réseau intelligente et gestion multi-onduleurs continue. Génère ${formatFCFA(60000)} par jour pendant 90 jours.`,
    location: 'Centrales Munich, Zurich & Rotterdam · Norme UE',
    imageUrl: BRAND_IMAGES.apex8,
    returnRate: 900,
    durationDays: 90,
    minInvestment: 600000,
    dailyIncome: 60000,
    targetAmount: 750000000,
    raisedAmount: 180000000,
    investorsCount: 12,
    status: 'active',
    visibility: 'public',
  },
];

export const DEFAULT_GIFT_CODES: GiftCode[] = [
  {
    code: 'HELIOS2026',
    minAmount: 10,
    maxAmount: 100,
    maxUses: 5000,
    usesCount: 0,
    isActive: true,
  },
  {
    code: 'VOLTAGIFT',
    minAmount: 10,
    maxAmount: 100,
    maxUses: 5000,
    usesCount: 0,
    isActive: true,
  },
  {
    code: 'SOLAR100',
    minAmount: 10,
    maxAmount: 100,
    maxUses: 5000,
    usesCount: 0,
    isActive: true,
  },
];



export function getUnitDailyIncome(unit: Pick<SolarUnit, 'dailyIncome' | 'minInvestment' | 'returnRate' | 'durationDays'>): number {
  if (unit.dailyIncome && unit.dailyIncome > 0) return Math.round(unit.dailyIncome);
  const days = unit.durationDays || 90;
  return Math.max(50, Math.round((unit.minInvestment * (unit.returnRate / 100)) / days));
}

export function computeContractMetrics(contract: UnitContract, nowMs = Date.now()): ContractMetrics {
  const durationDays = Math.max(1, contract.durationDays || 90);
  const dailyIncome = Math.max(1, contract.dailyIncome || 400);
  const isSuspended = contract.status === 'suspended';
  const effectiveNowMs =
    isSuspended && contract.suspendedAtMs && contract.suspendedAtMs > 0
      ? contract.suspendedAtMs
      : nowMs;
  const elapsedMs = Math.max(0, effectiveNowMs - (contract.purchasedAtMs || effectiveNowMs));
  const rawDaysElapsed = isSuspended
    ? contract.daysCredited || 0
    : Math.floor(elapsedMs / 86_400_000);
  const daysElapsed = Math.min(durationDays, Math.max(contract.daysCredited || 0, rawDaysElapsed));
  const daysRemaining = Math.max(0, durationDays - daysElapsed);
  const isExpired = !isSuspended && (daysRemaining === 0 || contract.status === 'expired');
  const totalEarnedSoFar = Math.max(contract.totalEarnedSoFar || 0, daysElapsed * dailyIncome);

  return {
    dailyIncome,
    durationDays,
    daysElapsed,
    daysRemaining,
    totalEarnedSoFar,
    isSuspended,
    isExpired,
    displayStatus: isSuspended ? 'Suspendu' : isExpired ? 'Terminé' : 'En cours',
  };
}

export function validatePhoneForCountry(
  dialCode: string,
  rawPhone: string,
  country: string
): { ok: true; cleanDigits: string; fullPhone: string } | { ok: false; error: string } {
  const trimmedCode = dialCode.trim();
  const isAllowed = AUTHORIZED_COUNTRIES.some(
    (c) => (!country || c.country === country) && (!trimmedCode || c.dialCode === trimmedCode)
  );
  if (!isAllowed) {
    return {
      ok: false,
      error:
        "Pays non éligible. Seuls le Burkina Faso, la Côte d'Ivoire, le Sénégal, le Bénin, le Togo et le Cameroun sont autorisés.",
    };
  }

  const compact = rawPhone.replace(/\s+/g, '').trim();
  const numericDial = trimmedCode.replace(/\D/g, '');
  if (
    (compact.startsWith('+') || compact.startsWith('00')) &&
    !compact.replace(/^\+/, '').replace(/^00/, '').replace(/\D/g, '').startsWith(numericDial)
  ) {
    return {
      ok: false,
      error: `Indicatif incompatible avec ${country} (${trimmedCode}).`,
    };
  }

  let digits = compact.replace(/\D/g, '');
  if (digits.startsWith(`00${numericDial}`) && digits.length >= numericDial.length + 7) {
    digits = digits.slice(2 + numericDial.length);
  } else if (digits.startsWith(numericDial) && digits.length >= numericDial.length + 7) {
    digits = digits.slice(numericDial.length);
  }

  if (digits.length < 7 || digits.length > 12) {
    return {
      ok: false,
      error: 'Veuillez saisir un numéro de téléphone valide (7 à 12 chiffres).',
    };
  }

  return {
    ok: true,
    cleanDigits: digits,
    fullPhone: `${trimmedCode} ${digits}`,
  };
}

export function buildReferralCode(seed: string): string {
  const digits = seed.replace(/\D/g, '');
  const suffix = digits.slice(-6).padStart(6, '2');
  return `${BRAND_CODE_PREFIX}-${suffix}`;
}

export function getTransactionTypeLabel(type: TransactionType): string {
  switch (type) {
    case 'deposit':
      return 'Dépôt';
    case 'withdrawal':
      return 'Retrait';
    case 'investment':
      return 'Achat unité';
    case 'credit':
      return 'Crédit';
    case 'referral':
      return 'Commission';
    case 'gift':
      return 'Cadeau';
    case 'checkin':
      return 'Pointage';
    default:
      return 'Opération';
  }
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCountdownToMidnight(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function getTodayKey(nowMs = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const y = parts.find((p) => p.type === 'year')?.value || '1970';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

export function getMsUntilMidnight(nowMs = Date.now()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(nowMs));
  const h = Number(parts.find((p) => p.type === 'hour')?.value || 0) % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  const s = Number(parts.find((p) => p.type === 'second')?.value || 0);
  const elapsedTodayMs = (h * 3600 + m * 60 + s) * 1000 + (nowMs % 1000);
  return Math.max(0, 86_400_000 - elapsedTodayMs);
}

export function maskPhoneNumber(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length >= 6) {
    return `${digits.slice(0, 2)}****${digits.slice(-3)}`;
  }
  return '00****000';
}

export function hasLinkedWithdrawalWallet(
  profile:
    | {
        phone?: string;
        withdrawalMethod?: string;
        withdrawalAccount?: string;
        withdrawalHolder?: string;
      }
    | null
    | undefined
): boolean {
  if (!profile) return false;
  const account = (profile.withdrawalAccount || '').trim();
  const method = (profile.withdrawalMethod || '').trim();
  const holder = (profile.withdrawalHolder || '').trim();
  const phone = (profile.phone || '').trim();

  if (!account || !method) return false;
  if (phone && account === phone && (!holder || holder === phone)) {
    return false;
  }
  return true;
}
