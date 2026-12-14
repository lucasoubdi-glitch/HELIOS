import crypto from 'node:crypto';

export type SasPayEnvironment = 'sandbox' | 'live' | 'unconfigured';

export interface SasPayNetworkMapping {
  country: string;
  countryIso: string;
  currency: 'XOF' | 'XAF';
  dialCode: string;
  networkCode: string;
  label: string;
  aliases: string[];
}

export const SASPAY_NETWORK_CATALOG: SasPayNetworkMapping[] = [
  // Burkina Faso (BF - XOF - +226)
  {
    country: 'Burkina Faso',
    countryIso: 'BF',
    currency: 'XOF',
    dialCode: '+226',
    networkCode: 'orange_bf',
    label: 'Orange Money Burkina',
    aliases: ['orange money burkina', 'orange_bf', 'orange bf', 'orange'],
  },
  {
    country: 'Burkina Faso',
    countryIso: 'BF',
    currency: 'XOF',
    dialCode: '+226',
    networkCode: 'moov_bf',
    label: 'Moov Money Burkina',
    aliases: ['moov money burkina', 'moov_bf', 'moov bf', 'moov'],
  },

  // Côte d'Ivoire (CI - XOF - +225)
  {
    country: "Côte d'Ivoire",
    countryIso: 'CI',
    currency: 'XOF',
    dialCode: '+225',
    networkCode: 'orange_ci',
    label: "Orange Money Côte d'Ivoire",
    aliases: ["orange money côte d'ivoire", 'orange_ci', 'orange ci'],
  },
  {
    country: "Côte d'Ivoire",
    countryIso: 'CI',
    currency: 'XOF',
    dialCode: '+225',
    networkCode: 'mtn_ci',
    label: "MTN MoMo Côte d'Ivoire",
    aliases: ["mtn momo côte d'ivoire", 'mtn_ci', 'mtn ci'],
  },
  {
    country: "Côte d'Ivoire",
    countryIso: 'CI',
    currency: 'XOF',
    dialCode: '+225',
    networkCode: 'moov_ci',
    label: "Moov Money Côte d'Ivoire",
    aliases: ["moov money côte d'ivoire", 'moov_ci', 'moov ci'],
  },
  {
    country: "Côte d'Ivoire",
    countryIso: 'CI',
    currency: 'XOF',
    dialCode: '+225',
    networkCode: 'wave_ci',
    label: "Wave Côte d'Ivoire",
    aliases: ["wave côte d'ivoire", 'wave_ci', 'wave ci'],
  },

  // Sénégal (SN - XOF - +221)
  {
    country: 'Sénégal',
    countryIso: 'SN',
    currency: 'XOF',
    dialCode: '+221',
    networkCode: 'wave_sn',
    label: 'Wave Sénégal',
    aliases: ['wave sénégal', 'wave senegal', 'wave_sn', 'wave sn'],
  },
  {
    country: 'Sénégal',
    countryIso: 'SN',
    currency: 'XOF',
    dialCode: '+221',
    networkCode: 'orange_sn',
    label: 'Orange Money Sénégal',
    aliases: ['orange money sénégal', 'orange money senegal', 'orange_sn', 'orange sn'],
  },
  {
    country: 'Sénégal',
    countryIso: 'SN',
    currency: 'XOF',
    dialCode: '+221',
    networkCode: 'freemoney_sn',
    label: 'Free Money Sénégal',
    aliases: ['free money', 'free money sénégal', 'freemoney_sn', 'free sn'],
  },
  {
    country: 'Sénégal',
    countryIso: 'SN',
    currency: 'XOF',
    dialCode: '+221',
    networkCode: 'wizall_sn',
    label: 'Wizall Sénégal',
    aliases: ['wizall sénégal', 'wizall_sn', 'wizall'],
  },

  // Bénin (BJ - XOF - +229)
  {
    country: 'Bénin',
    countryIso: 'BJ',
    currency: 'XOF',
    dialCode: '+229',
    networkCode: 'mtn_bj',
    label: 'MTN MoMo Bénin',
    aliases: ['mtn momo bénin', 'mtn momo benin', 'mtn_bj', 'mtn bj'],
  },
  {
    country: 'Bénin',
    countryIso: 'BJ',
    currency: 'XOF',
    dialCode: '+229',
    networkCode: 'moov_bj',
    label: 'Moov Money Bénin',
    aliases: ['moov money bénin', 'moov money benin', 'moov_bj', 'moov bj'],
  },
  {
    country: 'Bénin',
    countryIso: 'BJ',
    currency: 'XOF',
    dialCode: '+229',
    networkCode: 'celtiis_bj',
    label: 'Celtiis Cash Bénin',
    aliases: ['celtiis cash', 'celtiis cash bénin', 'celtiis_bj', 'celtiis'],
  },

  // Togo (TG - XOF - +228)
  {
    country: 'Togo',
    countryIso: 'TG',
    currency: 'XOF',
    dialCode: '+228',
    networkCode: 'togocel',
    label: 'TMoney (Togocel)',
    aliases: ['tmoney', 'togocel', 'togocel money', 'mixx by yas'],
  },
  {
    country: 'Togo',
    countryIso: 'TG',
    currency: 'XOF',
    dialCode: '+228',
    networkCode: 'moov_tg',
    label: 'Flooz Moov Togo',
    aliases: ['flooz moov', 'moov money togo', 'moov_tg', 'moov tg'],
  },

  // Cameroun (CM - XAF - +237)
  {
    country: 'Cameroun',
    countryIso: 'CM',
    currency: 'XAF',
    dialCode: '+237',
    networkCode: 'orange_cm',
    label: 'Orange Money Cameroun',
    aliases: ['orange money cameroun', 'orange_cm', 'orange cm'],
  },
  {
    country: 'Cameroun',
    countryIso: 'CM',
    currency: 'XAF',
    dialCode: '+237',
    networkCode: 'mtn_cm',
    label: 'MTN MoMo Cameroun',
    aliases: ['mtn momo cameroun', 'mtn_cm', 'mtn cm'],
  },
];

export const COUNTRY_META_BY_ISO: Record<
  string,
  { country: string; currency: 'XOF' | 'XAF'; dialCode: string }
> = {
  BF: { country: 'Burkina Faso', currency: 'XOF', dialCode: '+226' },
  CI: { country: "Côte d'Ivoire", currency: 'XOF', dialCode: '+225' },
  SN: { country: 'Sénégal', currency: 'XOF', dialCode: '+221' },
  BJ: { country: 'Bénin', currency: 'XOF', dialCode: '+229' },
  TG: { country: 'Togo', currency: 'XOF', dialCode: '+228' },
  CM: { country: 'Cameroun', currency: 'XAF', dialCode: '+237' },
};

export function getSasPayApiKey(): string {
  return (process.env.SASPAY_API_KEY || '').trim();
}

export function getSasPayWebhookSecret(): string {
  return (process.env.SASPAY_WEBHOOK_SECRET || '').trim();
}

export function getSasPayEnvironment(apiKey = getSasPayApiKey()): SasPayEnvironment {
  if (!apiKey) return 'unconfigured';
  if (apiKey.startsWith('sk_test_')) return 'sandbox';
  return 'live';
}

export function getSasPayBaseUrl(apiKey = getSasPayApiKey()): string {
  const env = getSasPayEnvironment(apiKey);
  if (env === 'sandbox') return 'https://sandbox-api.saspay.me/api/v1';
  return 'https://api.saspay.me/api/v1';
}

export function toDecimalAmount(amount: number): string {
  const clean = Math.max(0, Math.round(Number(amount) || 0));
  return `${clean}.00`;
}

export function parseDecimalAmount(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100) / 100;
}

export function resolveCountryIso(countryOrIso: string): string {
  const raw = String(countryOrIso || '').trim();
  const upper = raw.toUpperCase();
  if (COUNTRY_META_BY_ISO[upper]) return upper;

  const normalized = raw.toLowerCase();
  if (normalized.includes('burkina')) return 'BF';
  if (normalized.includes('ivoire') || normalized === 'ci') return 'CI';
  if (normalized.includes('énégal') || normalized.includes('enegal')) return 'SN';
  if (normalized.includes('bénin') || normalized.includes('benin')) return 'BJ';
  if (normalized.includes('togo')) return 'TG';
  if (normalized.includes('cameroun') || normalized.includes('cameroon')) return 'CM';
  return 'BF';
}

export function resolveNetworkMapping(
  countryOrIso: string,
  methodOrCode: string
): SasPayNetworkMapping | null {
  const methodNorm = String(methodOrCode || '').trim().toLowerCase();
  if (!methodNorm || methodNorm.includes('virement bancaire')) {
    return null;
  }

  // Direct exact code match first (e.g. orange_bf, wave_sn, togocel)
  const exactByCode = SASPAY_NETWORK_CATALOG.find(
    (item) => item.networkCode.toLowerCase() === methodNorm
  );
  if (exactByCode) return exactByCode;

  // Alias match scoped to country if known
  const iso = countryOrIso ? resolveCountryIso(countryOrIso) : '';
  const scoped = iso
    ? SASPAY_NETWORK_CATALOG.filter((item) => item.countryIso === iso)
    : SASPAY_NETWORK_CATALOG;

  const exactAlias = scoped.find(
    (item) =>
      item.label.toLowerCase() === methodNorm ||
      item.aliases.some((alias) => alias === methodNorm)
  );
  if (exactAlias) return exactAlias;

  // Global alias match across all countries
  const globalAlias = SASPAY_NETWORK_CATALOG.find(
    (item) =>
      item.label.toLowerCase() === methodNorm ||
      item.aliases.some((alias) => methodNorm.includes(alias))
  );
  if (globalAlias) return globalAlias;

  // Fallback to first operator for that country if partial keyword matches (orange/moov/mtn/wave)
  if (methodNorm.includes('wave')) {
    return scoped.find((i) => i.networkCode.startsWith('wave_')) || scoped[0] || null;
  }
  if (methodNorm.includes('orange')) {
    return scoped.find((i) => i.networkCode.startsWith('orange_')) || scoped[0] || null;
  }
  if (methodNorm.includes('moov') || methodNorm.includes('flooz')) {
    return scoped.find((i) => i.networkCode.startsWith('moov_')) || scoped[0] || null;
  }
  if (methodNorm.includes('mtn')) {
    return scoped.find((i) => i.networkCode.startsWith('mtn_')) || scoped[0] || null;
  }
  if (methodNorm.includes('tmoney') || methodNorm.includes('togocel')) {
    return scoped.find((i) => i.networkCode === 'togocel') || null;
  }
  if (methodNorm.includes('free')) {
    return scoped.find((i) => i.networkCode === 'freemoney_sn') || null;
  }
  if (methodNorm.includes('wizall')) {
    return scoped.find((i) => i.networkCode === 'wizall_sn') || null;
  }
  if (methodNorm.includes('celtiis')) {
    return scoped.find((i) => i.networkCode === 'celtiis_bj') || null;
  }

  return scoped[0] || null;
}

export function formatPhoneForSasPay(
  rawPhone: string,
  dialCode: string
): { international: string; localMsisdn: string } {
  const cleanDialDigits = dialCode.replace(/\D/g, '');
  const compact = String(rawPhone || '').replace(/[\s\-().]/g, '').trim();
  const rawDigits = compact.replace(/\D/g, '');

  let localDigits = rawDigits;
  if (compact.startsWith('+') && rawDigits.startsWith(cleanDialDigits)) {
    localDigits = rawDigits.slice(cleanDialDigits.length);
  } else if (rawDigits.startsWith(`00${cleanDialDigits}`)) {
    localDigits = rawDigits.slice(2 + cleanDialDigits.length);
  } else if (
    rawDigits.startsWith(cleanDialDigits) &&
    rawDigits.length >= cleanDialDigits.length + 8
  ) {
    localDigits = rawDigits.slice(cleanDialDigits.length);
  }

  // Note SasPay formats.md : ne jamais supprimer le 0 initial d'un numéro local (ex: Bénin 0197...)
  const international = `+${cleanDialDigits}${localDigits}`;
  return {
    international,
    localMsisdn: localDigits || rawDigits,
  };
}

export class SasPayApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'SasPayApiError';
    this.status = status;
    this.code = code;
  }
}

function formatSasPayError(status: number, body: Record<string, unknown> | null): SasPayApiError {
  const errObj =
    body && typeof body.error === 'object' && body.error !== null
      ? (body.error as Record<string, unknown>)
      : null;

  const code = String(errObj?.code || body?.code || `http_${status}`);
  let message = String(errObj?.message || body?.message || '');

  if (!message && body) {
    // Format DRF validation dict: { field: ["msg"] }
    const entries = Object.entries(body)
      .filter(([k]) => !['success', 'code'].includes(k))
      .map(([k, v]) => {
        if (Array.isArray(v)) return `${k}: ${v.join(', ')}`;
        if (typeof v === 'string') return `${k}: ${v}`;
        return '';
      })
      .filter(Boolean);
    if (entries.length > 0) {
      message = entries.join(' · ');
    }
  }

  if (status === 401) {
    return new SasPayApiError(
      401,
      code,
      'Clé API SasPay invalide, manquante ou expirée (vérifiez SASPAY_API_KEY).'
    );
  }
  if (status === 403 && code === 'ip_not_whitelisted') {
    return new SasPayApiError(
      403,
      code,
      'IP serveur non autorisée dans SasPay : ajoutez l’IP du serveur dans la whitelist IP de votre tableau de bord app.saspay.me.'
    );
  }
  if (status === 422 && code === 'prepayment_otp_missing') {
    return new SasPayApiError(
      422,
      code,
      'Code OTP pré-paiement requis pour cet opérateur. Composez le code USSD sur votre téléphone puis saisissez le code OTP.'
    );
  }
  if (status === 422 && code === 'insufficient_balance') {
    return new SasPayApiError(
      422,
      code,
      'Solde marchand SasPay insuffisant pour exécuter ce retrait.'
    );
  }
  if (status === 422 && code === 'currency_country_mismatch') {
    return new SasPayApiError(
      422,
      code,
      message || 'La devise ne correspond pas au pays du bénéficiaire (XAF pour CM, XOF pour UEMOA).'
    );
  }
  if (status === 429) {
    return new SasPayApiError(
      429,
      'rate_limited',
      'Trop de requêtes envoyées à SasPay (limite 300/min). Veuillez patienter quelques secondes.'
    );
  }

  return new SasPayApiError(
    status,
    code,
    message || `Erreur SasPay (${status}).`
  );
}

export async function saspayRequest<T = Record<string, unknown>>(options: {
  method: 'GET' | 'POST';
  path: string;
  body?: Record<string, unknown>;
  idempotencyKey?: string;
  apiKey?: string;
  publicNoAuth?: boolean;
}): Promise<T> {
  const apiKey = options.apiKey ?? getSasPayApiKey();
  if (!options.publicNoAuth && !apiKey) {
    throw new SasPayApiError(
      503,
      'saspay_not_configured',
      'SasPay n’est pas encore configuré : ajoutez SASPAY_API_KEY dans les secrets serveur.'
    );
  }

  const baseUrl = getSasPayBaseUrl(apiKey);
  const url = `${baseUrl}${options.path.startsWith('/') ? options.path : `/${options.path}`}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (!options.publicNoAuth && apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, {
    method: options.method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });

  const text = await response.text();
  let parsed: Record<string, unknown> | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok || (parsed && parsed.success === false)) {
    throw formatSasPayError(response.status, parsed);
  }

  if (parsed && typeof parsed.success === 'boolean' && 'data' in parsed) {
    return parsed.data as T;
  }

  return (parsed ?? {}) as T;
}

export function verifySasPayWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string,
  timestampHeader: string,
  secret: string
): { valid: boolean; reason?: string } {
  if (!secret) {
    return { valid: false, reason: 'missing_webhook_secret' };
  }

  const sig = String(signatureHeader || '').trim().toLowerCase();
  const tsStr = String(timestampHeader || '').trim();
  const tsNum = Number(tsStr);

  if (!sig || !/^[a-f0-9]{64}$/.test(sig)) {
    return { valid: false, reason: 'invalid_signature_format' };
  }
  if (!Number.isFinite(tsNum) || tsNum <= 0) {
    return { valid: false, reason: 'invalid_timestamp' };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - tsNum) > 300) {
    return { valid: false, reason: 'timestamp_out_of_tolerance' };
  }

  const prefix = Buffer.from(`${tsStr}.`, 'utf8');
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(Buffer.concat([prefix, rawBody]))
    .digest('hex');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'signature_mismatch' };
  }

  return { valid: true };
}

export function sanitizeExternalCheckoutUrl(rawUrl: unknown): string {
  const text = String(rawUrl || '').trim();
  if (!text) return '';
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function buildSafeReturnUrl(reqOrigin: string, txId?: string): string {
  const originClean = reqOrigin.replace(/\/+$/, '');
  const candidate = (process.env.APP_URL || '').trim();
  const isPublicHttpsOrigin =
    /^https:\/\//i.test(originClean) && !/localhost|127\.0\.0\.1/i.test(originClean);

  const base = isPublicHttpsOrigin
    ? originClean
    : candidate && candidate !== 'MY_APP_URL' && /^https?:\/\//i.test(candidate)
    ? candidate.replace(/\/+$/, '')
    : originClean;

  const url = new URL(`${base}/`);
  url.searchParams.set('payment', 'return');
  if (txId) {
    url.searchParams.set('tx', txId);
  }
  return url.toString();
}
