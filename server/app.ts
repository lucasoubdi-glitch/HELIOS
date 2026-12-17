import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  COUNTRY_META_BY_ISO,
  SASPAY_NETWORK_CATALOG,
  SasPayApiError,
  buildSafeReturnUrl,
  formatPhoneForSasPay,
  getSasPayApiKey,
  getSasPayEnvironment,
  getSasPayWebhookSecret,
  parseDecimalAmount,
  resolveCountryIso,
  resolveNetworkMapping,
  sanitizeExternalCheckoutUrl,
  saspayRequest,
  toDecimalAmount,
  verifySasPayWebhookSignature,
} from './saspay.ts';

const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const SUPABASE_PUBLISHABLE_KEY = (process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const ADMIN_PHONE = '+226 77409899';
const ADMIN_EMAIL = '22677409899@heliosvolta.africa';
const APP_TIMEZONE = 'Africa/Ouagadougou';
const DAILY_CHECKIN_REWARD = 50;

function getServerTodayKey(nowMs = Date.now()): string {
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

function getServerMsUntilMidnight(nowMs = Date.now()): number {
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

function getSupabaseUserClient(accessToken: string): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new SasPayApiError(503, 'supabase_not_configured', 'Configuration Supabase manquante.');
  }
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

interface CallerContext {
  authUid: string;
  email: string;
  profileUid: string;
  displayName: string;
  phone: string;
  country: string;
  isAdmin: boolean;
}

function getSupabaseAdmin(): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new SasPayApiError(
      503,
      'supabase_service_role_missing',
      'SUPABASE_SERVICE_ROLE_KEY manquant côté serveur : requis pour valider automatiquement les paiements SasPay.'
    );
  }
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getSupabaseAuthClient(): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new SasPayApiError(503, 'supabase_not_configured', 'Configuration Supabase manquante.');
  }
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface AuthenticatedCallerResult {
  caller: CallerContext;
  accessToken: string;
}

async function authenticateCallerWithToken(req: Request): Promise<AuthenticatedCallerResult> {
  const authHeader = String(req.headers.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match) {
    throw new SasPayApiError(401, 'missing_auth', 'Authentification requise.');
  }
  const token = match[1].trim();
  const authClient = getSupabaseAuthClient();
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) {
    throw new SasPayApiError(401, 'invalid_session', 'Session expirée ou invalide.');
  }

  const user = data.user;
  const reader = SUPABASE_SERVICE_ROLE_KEY ? getSupabaseAdmin() : getSupabaseUserClient(token);
  const profileQuery = await reader
    .from('profiles')
    .select('*')
    .eq('auth_uid', user.id)
    .maybeSingle();

  const row = (profileQuery.data || {}) as Record<string, unknown>;
  const phone = String(row.phone || user.user_metadata?.phone || '')
    .replace(/\s+/g, ' ')
    .trim();
  const normalizedAuthEmail = String(user.email || '').trim().toLowerCase();
  const normalizedProfileEmail = String(row.email || '').trim().toLowerCase();
  const isAdmin =
    normalizedAuthEmail === ADMIN_EMAIL &&
    normalizedProfileEmail === ADMIN_EMAIL &&
    phone === ADMIN_PHONE &&
    row.role === 'admin';

  if (!row.uid) {
    throw new SasPayApiError(400, 'profile_missing', 'Profil utilisateur introuvable.');
  }

  return {
    accessToken: token,
    caller: {
      authUid: user.id,
      email: String(user.email || ''),
      profileUid: String(row.uid),
      displayName: String(row.display_name || phone || row.uid),
      phone,
      country: String(row.withdrawal_country || 'Burkina Faso'),
      isAdmin,
    },
  };
}

async function authenticateCaller(req: Request): Promise<CallerContext> {
  const { caller } = await authenticateCallerWithToken(req);
  return caller;
}

function getRequestOrigin(req: Request): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

function splitName(displayName: string): { firstName: string; lastName: string } {
  const clean = String(displayName || '').trim();
  if (!clean || /^\+?\d[\d\s-]+$/.test(clean)) {
    return { firstName: 'Partenaire', lastName: 'HELIOS' };
  }
  const parts = clean.split(/\s+/);
  return {
    firstName: parts[0] || 'Partenaire',
    lastName: parts.slice(1).join(' ') || 'HELIOS',
  };
}

// Cache rates briefly (60s) to respect SasPay 300 req/min rate limit
let cachedRates: { fetchedAt: number; data: unknown[] } | null = null;

async function fetchCachedRates(): Promise<unknown[]> {
  if (!getSasPayApiKey()) return [];
  if (cachedRates && Date.now() - cachedRates.fetchedAt < 60_000) {
    return cachedRates.data;
  }
  const raw = await saspayRequest<unknown>({
    method: 'GET',
    path: '/pricing/my-rates/',
  });
  const list = Array.isArray(raw) ? raw : [];
  cachedRates = { fetchedAt: Date.now(), data: list };
  return list;
}

async function settleVerifiedSasPayPayment(
  supabaseAdmin: SupabaseClient,
  verifyData: Record<string, unknown>,
  txIdHint?: string
) {
  const status = String(verifyData.status || '').toUpperCase();
  const providerTxId = String(verifyData.id || '');
  const providerRef = String(verifyData.reference || '');
  const charged = parseDecimalAmount(verifyData.debited_amount ?? verifyData.charged);
  const net = parseDecimalAmount(verifyData.net_amount ?? verifyData.requested_amount);
  const feeMode = String(verifyData.fee_charge_mode || '');

  if (status === 'SUCCESS') {
    const { data, error } = await supabaseAdmin.rpc('saspay_settle_deposit_success', {
      p_tx_id: txIdHint || null,
      p_provider_tx_id: providerTxId || null,
      p_checkout_session_id: null,
      p_provider_reference: providerRef,
      p_charged_amount: charged,
      p_net_amount: net,
      p_fee_charge_mode: feeMode,
    });
    if (error) throw new SasPayApiError(500, 'db_settle_error', error.message);
    return { status, settleResult: data };
  }

  if (status === 'FAILED' || status === 'CANCELLED') {
    const { data, error } = await supabaseAdmin.rpc('saspay_mark_deposit_failed', {
      p_tx_id: txIdHint || null,
      p_provider_tx_id: providerTxId || null,
      p_provider_status: status,
      p_reason: String(verifyData.failure_reason || verifyData.message || `Statut ${status}`),
    });
    if (error) throw new SasPayApiError(500, 'db_fail_error', error.message);
    return { status, settleResult: data };
  }

  return { status: status || 'PENDING', settleResult: null };
}

async function settleVerifiedSasPayPayout(
  supabaseAdmin: SupabaseClient,
  verifyData: Record<string, unknown>,
  txIdHint?: string
) {
  const status = String(verifyData.status || 'PENDING').toUpperCase();
  const providerTxId = String(verifyData.id || '');
  const providerRef = String(verifyData.reference || '');
  const charged = parseDecimalAmount(verifyData.debited_amount ?? verifyData.charged);
  const net = parseDecimalAmount(verifyData.net_amount ?? verifyData.requested_amount);
  const feeMode = String(verifyData.fee_charge_mode || '');

  const { data, error } = await supabaseAdmin.rpc('saspay_settle_payout_result', {
    p_tx_id: txIdHint || null,
    p_provider_tx_id: providerTxId || null,
    p_provider_status: status,
    p_provider_reference: providerRef,
    p_charged_amount: charged,
    p_net_amount: net,
    p_fee_charge_mode: feeMode,
    p_reason: String(verifyData.failure_reason || verifyData.message || ''),
  });
  if (error) throw new SasPayApiError(500, 'db_payout_settle_error', error.message);
  return { status, settleResult: data };
}

async function processWebhookEvent(payload: Record<string, unknown>, rawEventHeader: string) {
  const eventType = String(payload.event || rawEventHeader || '').trim();
  const data =
    payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : {};

  if (!eventType || eventType === 'webhook.test') {
    return;
  }

  const supabaseAdmin = getSupabaseAdmin();
  const providerTxId = String(data.id || '');
  const statusStr = String(data.status || '').toUpperCase();
  const deliveryKey = `${eventType}:${providerTxId || String(data.reference || 'none')}:${statusStr}`;

  // Vérifier d'abord si cet événement a déjà été traité avec succès
  const { data: existingEvent } = await supabaseAdmin
    .from('saspay_webhook_events')
    .select('delivery_key')
    .eq('delivery_key', deliveryKey)
    .maybeSingle();

  if (existingEvent) {
    return;
  }

  // Les retraits sont exclusivement manuels : ignorer les événements settlement.*
  if (!eventType.startsWith('settlement.')) {
    const meta =
      data.metadata && typeof data.metadata === 'object'
        ? (data.metadata as Record<string, unknown>)
        : {};
    const txIdHint = typeof meta.helios_tx_id === 'string' ? meta.helios_tx_id : undefined;

    if (
      eventType === 'transaction.success' ||
      eventType === 'transaction.failed' ||
      eventType === 'transaction.cancelled'
    ) {
      let txType = String(data.type || '').toUpperCase();
      if (!txType && (providerTxId || txIdHint)) {
        const lookup = providerTxId
          ? await supabaseAdmin
              .from('transactions')
              .select('type')
              .eq('provider_tx_id', providerTxId)
              .maybeSingle()
          : await supabaseAdmin
              .from('transactions')
              .select('type')
              .eq('id', txIdHint!)
              .maybeSingle();
        if (lookup.data?.type === 'withdrawal') txType = 'RETRAIT';
        if (lookup.data?.type === 'deposit') txType = 'PAIEMENT';
      }

      if (txType !== 'RETRAIT') {
        const mappedStatus =
          eventType === 'transaction.success'
            ? 'SUCCESS'
            : eventType === 'transaction.cancelled'
            ? 'CANCELLED'
            : 'FAILED';

        const verifyShape: Record<string, unknown> = {
          id: providerTxId,
          reference: data.reference || '',
          status: mappedStatus,
          debited_amount: data.charged ?? data.debited_amount ?? data.amount,
          net_amount: data.net_amount ?? data.amount,
          fee_charge_mode: data.fee_charge_mode || '',
          failure_reason: data.failure_reason || data.message || '',
        };

        await settleVerifiedSasPayPayment(supabaseAdmin, verifyShape, txIdHint);
      }
    }
  }

  // Enregistrer le traitement réussi pour l'idempotence (ignorer conflit 23505 concurrent)
  const { error: dedupErr } = await supabaseAdmin.from('saspay_webhook_events').insert({
    delivery_key: deliveryKey,
    event_type: eventType,
    provider_tx_id: providerTxId,
    payload,
  });
  if (dedupErr && dedupErr.code !== '23505') {
    console.warn('[SasPay webhook dedup insert warning]', dedupErr.message);
  }
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  // Sondes GET / HEAD pour validation de l'endpoint webhook sur SasPay — sans effet de bord
  app.head('/api/saspay/webhook', (_req: Request, res: Response) => {
    res.status(200).end();
  });

  app.get('/api/saspay/webhook', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true, endpoint: 'saspay-webhook' });
  });

  // IMPORTANT : Le webhook SasPay DOIT être monté AVANT express.json() pour conserver le corps brut exact
  app.post(
    '/api/saspay/webhook',
    express.raw({ type: ['application/json', 'application/*+json'], limit: '512kb' }),
    async (req: Request, res: Response) => {
      const secret = getSasPayWebhookSecret();
      if (!secret) {
        res.status(503).json({
          error: 'SASPAY_WEBHOOK_SECRET non configuré côté serveur.',
        });
        return;
      }

      const rawFromProp = (req as { rawBody?: unknown }).rawBody;
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.isBuffer(rawFromProp)
        ? rawFromProp
        : Buffer.from(typeof req.body === 'string' ? req.body : '', 'utf8');

      const signature = String(req.headers['x-webhook-signature'] || '');
      const timestamp = String(req.headers['x-webhook-timestamp'] || '');
      const eventHeader = String(req.headers['x-webhook-event'] || '');

      const check = verifySasPayWebhookSignature(rawBody, signature, timestamp, secret);
      if (!check.valid) {
        res.status(403).json({ error: 'Signature webhook invalide.', code: check.reason });
        return;
      }

      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
      } catch {
        res.status(400).json({ error: 'Corps JSON invalide.' });
        return;
      }

      try {
        // Attendre le traitement DB avant de répondre 200 (indispensable en Serverless Vercel)
        await processWebhookEvent(payload, eventHeader);
        res.status(200).json({ received: true });
      } catch (err) {
        console.error('[SasPay webhook error]', err instanceof Error ? err.message : err);
        res.status(500).json({ error: 'Erreur temporaire de traitement webhook.' });
      }
    }
  );

  app.use(express.json({ limit: '1mb' }));

  // Statut et vérification de configuration SasPay (aucune clé secrète exposée)
  app.get('/api/saspay/config-check', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const apiKey = getSasPayApiKey();
      const webhookSecret = getSasPayWebhookSecret();
      const env = getSasPayEnvironment(apiKey);
      const origin = getRequestOrigin(req);
      const webhookUrl = `${origin}/api/saspay/webhook`;

      let caller: CallerContext | null = null;
      if (req.headers.authorization) {
        caller = await authenticateCaller(req).catch(() => null);
      }

      let countriesReachable = false;
      let ratesReachable = false;
      let ratesCount = 0;

      try {
        const countries = await saspayRequest<unknown[]>({
          method: 'GET',
          path: '/countries/',
          publicNoAuth: true,
        });
        countriesReachable = Array.isArray(countries) && countries.length > 0;
      } catch {
        countriesReachable = false;
      }

      if (apiKey) {
        try {
          const rates = await fetchCachedRates();
          ratesReachable = true;
          ratesCount = rates.length;
        } catch {
          ratesReachable = false;
        }
      }

      const basePayload = {
        configured: Boolean(apiKey && SUPABASE_SERVICE_ROLE_KEY),
        environment: env,
        networks: SASPAY_NETWORK_CATALOG.map((n) => ({
          country: n.country,
          countryIso: n.countryIso,
          currency: n.currency,
          dialCode: n.dialCode,
          networkCode: n.networkCode,
          label: n.label,
        })),
      };

      if (!caller?.isAdmin) {
        res.json(basePayload);
        return;
      }

      res.json({
        ...basePayload,
        diagnostics: {
          hasApiKey: Boolean(apiKey),
          hasWebhookSecret: Boolean(webhookSecret),
          hasServiceRoleKey: Boolean(SUPABASE_SERVICE_ROLE_KEY),
          appUrlConfigured:
            Boolean(process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') ||
            Boolean(process.env.VERCEL_URL),
          webhookUrl,
          countriesReachable,
          ratesReachable,
          ratesCount,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Tarifs & exigence OTP pré-paiement en direct (sans exposer la clé API)
  app.get('/api/saspay/rates', async (req: Request, res: Response, next: NextFunction) => {
    try {
      await authenticateCaller(req);
      if (!getSasPayApiKey()) {
        res.json({ configured: false, rates: [] });
        return;
      }
      const rates = await fetchCachedRates();
      const sanitized = (rates as Array<Record<string, unknown>>).map((r) => {
        const payin = (r.payin as Record<string, unknown> | undefined) || {};
        const payout = (r.payout as Record<string, unknown> | undefined) || {};
        return {
          countryCode: String(r.country_code || ''),
          countryName: String(r.country_name || ''),
          currency: String(r.currency || ''),
          networkCode: String(r.network_code || ''),
          networkName: String(r.network_name || ''),
          payinAvailable: Boolean(payin.available),
          otpRequired: Boolean(payin.otp_required),
          otpInstructions: String(payin.otp_instructions || ''),
          payoutAvailable: Boolean(payout.available),
        };
      });
      res.json({ configured: true, rates: sanitized });
    } catch (err) {
      next(err);
    }
  });

  // Initier un dépôt automatique (Softpay Mobile Money OU Checkout hébergé SasPay)
  app.post('/api/saspay/deposits/initiate', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const caller = await authenticateCaller(req);
      const supabaseAdmin = getSupabaseAdmin();

      const body = (req.body || {}) as Record<string, unknown>;
      const rawAmount = Number(body.amount || 0);
      const cleanAmount = Math.round(rawAmount);
      const flow = body.flow === 'checkout' ? 'checkout' : 'softpay';
      const phoneCountryHint = (() => {
        const cleanPhone = String(caller.phone || '').replace(/\s+/g, '');
        if (cleanPhone.startsWith('+225')) return 'CI';
        if (cleanPhone.startsWith('+221')) return 'SN';
        if (cleanPhone.startsWith('+229')) return 'BJ';
        if (cleanPhone.startsWith('+228')) return 'TG';
        if (cleanPhone.startsWith('+237')) return 'CM';
        return 'BF';
      })();
      const rawCountry = String(
        body.countryIso || body.country || caller.country || phoneCountryHint
      );
      const countryIso = resolveCountryIso(rawCountry);
      const countryMeta = COUNTRY_META_BY_ISO[countryIso] || COUNTRY_META_BY_ISO.BF;
      const rawNetwork = String(body.networkCode || body.method || '');
      const rawPhone = String(body.phone || caller.phone || '');
      const otp = String(body.otp || '').trim();

      const { data: settingsRow } = await supabaseAdmin
        .from('settings')
        .select('min_deposit')
        .eq('id', 'global')
        .maybeSingle();
      const minDeposit = Number(settingsRow?.min_deposit || 4000);
      if (!Number.isFinite(cleanAmount) || cleanAmount < minDeposit) {
        throw new SasPayApiError(
          400,
          'amount_below_minimum',
          `Le montant minimum de recharge est de FCFA ${minDeposit.toLocaleString('en-US')}.`
        );
      }

      const idempotencyKey =
        typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
          ? body.idempotencyKey.trim().slice(0, 255)
          : crypto.randomUUID();

      const txId = `tx_sp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const returnUrl = buildSafeReturnUrl(getRequestOrigin(req), txId);
      const { firstName, lastName } = splitName(caller.displayName);
      const formattedPhone = formatPhoneForSasPay(rawPhone, countryMeta.dialCode);

      if (flow === 'checkout') {
        const sessionResp = await saspayRequest<Record<string, unknown>>({
          method: 'POST',
          path: '/checkout-sessions/',
          body: {
            amount: toDecimalAmount(cleanAmount),
            currency: countryMeta.currency,
            country: countryIso,
            description: `Recharge HELIOS (${caller.phone})`,
            customer_email: caller.email,
            customer_name: `${firstName} ${lastName}`.trim(),
            customer_phone: formattedPhone.international,
            return_url: returnUrl,
            metadata: {
              helios_tx_id: txId,
              user_id: caller.profileUid,
            },
          },
        });

        const checkoutSessionId = String(sessionResp.id || '');
        const checkoutUrl = sanitizeExternalCheckoutUrl(sessionResp.checkout_url);
        const slug = String(sessionResp.slug || '');

        await supabaseAdmin.rpc('saspay_create_pending_deposit', {
          p_tx_id: txId,
          p_user_uid: caller.profileUid,
          p_amount: cleanAmount,
          p_method: `Paiement en ligne (${countryMeta.country})`,
          p_phone_or_account: formattedPhone.international,
          p_flow: 'checkout',
          p_provider_tx_id: sessionResp.transaction ? String(sessionResp.transaction) : null,
          p_checkout_session_id: checkoutSessionId || null,
          p_checkout_url: checkoutUrl,
          p_idempotency_key: idempotencyKey,
          p_country_iso: countryIso,
          p_network_code: 'checkout',
          p_currency: countryMeta.currency,
          p_provider_reference: slug || `SP-${txId.slice(-6)}`,
        });

        res.status(201).json({
          transactionId: txId,
          flow: 'checkout',
          checkoutSessionId,
          paymentId: sessionResp.transaction ? String(sessionResp.transaction) : null,
          checkoutUrl,
          status: 'PENDING',
          currency: countryMeta.currency,
        });
        return;
      }

      // Softpay (Mobile Money direct push ou redirection opérateur Wave / Orange / etc.)
      const mapping = resolveNetworkMapping(countryIso, rawNetwork);
      if (!mapping) {
        throw new SasPayApiError(
          400,
          'invalid_method',
          'Veuillez sélectionner un opérateur Mobile Money valide.'
        );
      }

      const phoneForNet = formatPhoneForSasPay(rawPhone, mapping.dialCode);
      const softpayPayload: Record<string, unknown> = {
        amount: toDecimalAmount(cleanAmount),
        currency: mapping.currency,
        country: mapping.countryIso,
        network: mapping.networkCode,
        description: `Recharge HELIOS (${caller.phone})`,
        return_url: returnUrl,
        customer: {
          email: caller.email,
          first_name: firstName,
          last_name: lastName,
          phone: phoneForNet.international,
        },
        metadata: {
          helios_tx_id: txId,
          user_id: caller.profileUid,
        },
      };
      if (otp) {
        softpayPayload.otp = otp;
      }

      const softpayResp = await saspayRequest<Record<string, unknown>>({
        method: 'POST',
        path: '/payments/softpay/',
        idempotencyKey,
        body: softpayPayload,
      });

      const paymentId = String(softpayResp.id || '');
      const checkoutUrl = sanitizeExternalCheckoutUrl(softpayResp.checkout_url);
      const bankTransfer =
        softpayResp.bank_transfer && typeof softpayResp.bank_transfer === 'object'
          ? softpayResp.bank_transfer
          : null;

      await supabaseAdmin.rpc('saspay_create_pending_deposit', {
        p_tx_id: txId,
        p_user_uid: caller.profileUid,
        p_amount: cleanAmount,
        p_method: mapping.label,
        p_phone_or_account: phoneForNet.international,
        p_flow: 'softpay',
        p_provider_tx_id: paymentId || null,
        p_checkout_session_id: null,
        p_checkout_url: checkoutUrl,
        p_idempotency_key: idempotencyKey,
        p_country_iso: mapping.countryIso,
        p_network_code: mapping.networkCode,
        p_currency: mapping.currency,
        p_provider_reference: String(softpayResp.reference || `SP-${txId.slice(-6)}`),
      });

      res.status(201).json({
        transactionId: txId,
        flow: 'softpay',
        paymentId,
        checkoutUrl,
        bankTransfer,
        status: String(softpayResp.status || 'PENDING').toUpperCase(),
        message: String(softpayResp.message || 'Paiement initialisé.'),
        currency: mapping.currency,
      });
    } catch (err) {
      next(err);
    }
  });

  // Confirmer par OTP post-push (ex: Wizall Sénégal, Coris Bénin)
  app.post(
    '/api/saspay/deposits/:txId/confirm-otp',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const caller = await authenticateCaller(req);
        const supabaseAdmin = getSupabaseAdmin();
        const txId = String(req.params.txId || '');
        const otp = String((req.body || {}).otp || '').trim();
        if (!otp) {
          throw new SasPayApiError(400, 'otp_missing', 'Veuillez saisir le code OTP reçu.');
        }

        const { data: tx } = await supabaseAdmin
          .from('transactions')
          .select('*')
          .eq('id', txId)
          .maybeSingle();

        if (!tx || (tx.user_id !== caller.profileUid && !caller.isAdmin)) {
          throw new SasPayApiError(404, 'not_found', 'Transaction introuvable.');
        }
        if (!tx.provider_tx_id) {
          throw new SasPayApiError(400, 'missing_provider_id', 'Identifiant de paiement manquant.');
        }

        const otpResp = await saspayRequest<Record<string, unknown>>({
          method: 'POST',
          path: `/payments/${encodeURIComponent(String(tx.provider_tx_id))}/confirm-otp/`,
          body: { otp },
        });

        const verified = await saspayRequest<Record<string, unknown>>({
          method: 'GET',
          path: `/payments/${encodeURIComponent(String(tx.provider_tx_id))}/verify/`,
        });
        const result = await settleVerifiedSasPayPayment(supabaseAdmin, verified, txId);

        res.json({
          transactionId: txId,
          status: result.status,
          message: String(otpResp.message || 'OTP vérifié.'),
          settled: result.status === 'SUCCESS',
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Relancer un paiement échoué sans créer de doublon
  app.post(
    '/api/saspay/deposits/:txId/retry',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const caller = await authenticateCaller(req);
        const supabaseAdmin = getSupabaseAdmin();
        const txId = String(req.params.txId || '');

        const { data: tx } = await supabaseAdmin
          .from('transactions')
          .select('*')
          .eq('id', txId)
          .maybeSingle();

        if (!tx || (tx.user_id !== caller.profileUid && !caller.isAdmin)) {
          throw new SasPayApiError(404, 'not_found', 'Transaction introuvable.');
        }
        if (!tx.provider_tx_id) {
          throw new SasPayApiError(400, 'missing_provider_id', 'Ce paiement ne peut pas être relancé.');
        }

        const retryResp = await saspayRequest<Record<string, unknown>>({
          method: 'POST',
          path: `/payments/${encodeURIComponent(String(tx.provider_tx_id))}/retry/`,
          idempotencyKey: String(tx.idempotency_key || '') || crypto.randomUUID(),
          body: tx.network_code ? { methods: [String(tx.network_code)] } : undefined,
        });

        const checkoutUrl = sanitizeExternalCheckoutUrl(retryResp.checkout_url);
        await supabaseAdmin
          .from('transactions')
          .update({
            status: 'pending',
            provider_status: 'PENDING',
            checkout_url: checkoutUrl || String(tx.checkout_url || ''),
            updated_at: new Date().toISOString(),
          })
          .eq('id', txId);

        res.json({
          transactionId: txId,
          paymentId: String(retryResp.id || tx.provider_tx_id),
          checkoutUrl,
          status: 'PENDING',
          message: String(retryResp.message || 'Paiement relancé.'),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Vérifier le statut réel d'un dépôt auprès de SasPay et créditer uniquement si SUCCESS
  app.get(
    '/api/saspay/deposits/:txId/verify',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const caller = await authenticateCaller(req);
        const supabaseAdmin = getSupabaseAdmin();
        const txId = String(req.params.txId || '');

        const { data: tx } = await supabaseAdmin
          .from('transactions')
          .select('*')
          .eq('id', txId)
          .maybeSingle();

        if (!tx || (tx.user_id !== caller.profileUid && !caller.isAdmin)) {
          throw new SasPayApiError(404, 'not_found', 'Transaction introuvable.');
        }

        if (tx.status === 'completed' || tx.status === 'approved') {
          res.json({
            transactionId: txId,
            status: 'SUCCESS',
            settled: true,
            alreadySettled: true,
            chargedAmount: tx.charged_amount,
            netAmount: tx.net_amount,
          });
          return;
        }

        let paymentId = String(tx.provider_tx_id || '');
        if (!paymentId && tx.checkout_session_id) {
          const sessionStatus = await saspayRequest<Record<string, unknown>>({
            method: 'GET',
            path: `/checkout-sessions/${encodeURIComponent(String(tx.checkout_session_id))}/status/`,
          });
          if (sessionStatus.transaction_id) {
            paymentId = String(sessionStatus.transaction_id);
            await supabaseAdmin
              .from('transactions')
              .update({
                provider_tx_id: paymentId,
                updated_at: new Date().toISOString(),
              })
              .eq('id', txId);
          } else {
            const sessState = String(sessionStatus.status || 'PENDING').toUpperCase();
            res.json({
              transactionId: txId,
              status: sessState === 'EXPIRED' ? 'FAILED' : 'PENDING',
              sessionStatus: sessState,
              settled: false,
            });
            return;
          }
        }

        if (!paymentId) {
          throw new SasPayApiError(400, 'missing_provider_id', 'Aucun identifiant de paiement associé.');
        }

        const verified = await saspayRequest<Record<string, unknown>>({
          method: 'GET',
          path: `/payments/${encodeURIComponent(paymentId)}/verify/`,
        });
        const settled = await settleVerifiedSasPayPayment(supabaseAdmin, verified, txId);

        res.json({
          transactionId: txId,
          paymentId,
          status: settled.status,
          settled: settled.status === 'SUCCESS',
          chargedAmount: parseDecimalAmount(verified.debited_amount ?? verified.charged),
          netAmount: parseDecimalAmount(verified.net_amount ?? verified.requested_amount),
          currency: String(verified.currency || tx.currency || 'XOF'),
          settleResult: settled.settleResult,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Les retraits sont exclusivement traités manuellement par l'administrateur
  app.post('/api/saspay/payouts/initiate', async (req: Request, _res: Response, next: NextFunction) => {
    try {
      await authenticateCaller(req);
      throw new SasPayApiError(
        403,
        'withdrawals_manual_only',
        'Les retraits sont traités uniquement par validation manuelle de l’administrateur.'
      );
    } catch (err) {
      next(err);
    }
  });

  // Vérifier le statut d'un payout SasPay
  app.get('/api/saspay/payouts/:txId/verify', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const caller = await authenticateCaller(req);
      const supabaseAdmin = getSupabaseAdmin();
      const txId = String(req.params.txId || '');

      const { data: tx } = await supabaseAdmin
        .from('transactions')
        .select('*')
        .eq('id', txId)
        .maybeSingle();

      if (!tx || (tx.user_id !== caller.profileUid && !caller.isAdmin)) {
        throw new SasPayApiError(404, 'not_found', 'Retrait introuvable.');
      }
      if (!tx.provider_tx_id) {
        throw new SasPayApiError(400, 'missing_payout_id', 'Aucun payout SasPay initié pour ce retrait.');
      }

      const verified = await saspayRequest<Record<string, unknown>>({
        method: 'GET',
        path: `/payouts/${encodeURIComponent(String(tx.provider_tx_id))}/verify/`,
      });
      const settled = await settleVerifiedSasPayPayout(supabaseAdmin, verified, txId);

      res.json({
        transactionId: txId,
        payoutId: String(tx.provider_tx_id),
        status: settled.status,
        chargedAmount: parseDecimalAmount(verified.debited_amount ?? verified.charged),
        netAmount: parseDecimalAmount(verified.net_amount ?? verified.requested_amount),
        settleResult: settled.settleResult,
      });
    } catch (err) {
      next(err);
    }
  });

  // Statut serveur du pointage quotidien (heure & fuseau serveur Africa/Ouagadougou)
  app.get('/api/checkin/status', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const serverNowMs = Date.now();
      const serverDateKey = getServerTodayKey(serverNowMs);
      const msUntilMidnight = getServerMsUntilMidnight(serverNowMs);

      let alreadyCheckedInToday: boolean | null = null;
      let checkinCount: number | null = null;
      let checkinTotal: number | null = null;

      if (req.headers.authorization) {
        const authRes = await authenticateCallerWithToken(req).catch(() => null);
        if (authRes) {
          const { caller, accessToken } = authRes;
          const dbClient = SUPABASE_SERVICE_ROLE_KEY
            ? getSupabaseAdmin()
            : getSupabaseUserClient(accessToken);

          const [profileRes, txRes] = await Promise.all([
            dbClient
              .from('profiles')
              .select('last_checkin_date, checkin_days, checkin_total')
              .eq('uid', caller.profileUid)
              .maybeSingle(),
            dbClient
              .from('transactions')
              .select('id, amount, status, created_at')
              .eq('user_id', caller.profileUid)
              .eq('type', 'checkin')
              .order('created_at', { ascending: false }),
          ]);

          const profileData = (profileRes.data || {}) as Record<string, unknown>;
          const checkinRows = Array.isArray(txRes.data)
            ? (txRes.data as Array<Record<string, unknown>>).filter(
                (r) => String(r.status || 'completed') !== 'rejected'
              )
            : [];

          const expectedTodayTxId = `tx_checkin_${caller.profileUid}_${serverDateKey}`;
          const hasTodayTx = checkinRows.some(
            (r) =>
              String(r.id || '') === expectedTodayTxId ||
              getServerTodayKey(new Date(String(r.created_at || '')).getTime()) === serverDateKey
          );

          alreadyCheckedInToday =
            String(profileData.last_checkin_date || '') === serverDateKey || hasTodayTx;
          checkinCount = checkinRows.length;
          checkinTotal = checkinRows.reduce(
            (sum, r) => sum + Math.round(Number(r.amount || 0)),
            0
          );
        }
      }

      res.json({
        timezone: APP_TIMEZONE,
        serverDateKey,
        serverNowMs,
        msUntilMidnight,
        rewardAmount: DAILY_CHECKIN_REWARD,
        alreadyCheckedInToday,
        checkinCount,
        checkinTotal,
      });
    } catch (err) {
      next(err);
    }
  });

  // Validation sécurisée et atomique du pointage quotidien (50 FCFA max 1 fois/jour)
  app.post('/api/checkin', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { caller, accessToken } = await authenticateCallerWithToken(req);
      const serverNowMs = Date.now();
      const serverDateKey = getServerTodayKey(serverNowMs);
      const msUntilMidnight = getServerMsUntilMidnight(serverNowMs);

      const userClient = getSupabaseUserClient(accessToken);
      const readClient = SUPABASE_SERVICE_ROLE_KEY ? getSupabaseAdmin() : userClient;
      const expectedTodayTxId = `tx_checkin_${caller.profileUid}_${serverDateKey}`;

      const [profileRes, existingTxRes] = await Promise.all([
        readClient
          .from('profiles')
          .select('last_checkin_date')
          .eq('uid', caller.profileUid)
          .maybeSingle(),
        readClient
          .from('transactions')
          .select('id')
          .eq('id', expectedTodayTxId)
          .maybeSingle(),
      ]);

      const lastCheckinDate = String(profileRes.data?.last_checkin_date || '');
      if (lastCheckinDate === serverDateKey || existingTxRes.data?.id) {
        res.status(409).json({
          error: 'Pointage déjà validé aujourd’hui. Revenez demain à 00h00.',
          code: 'already_checked_in',
          alreadyCheckedInToday: true,
          timezone: APP_TIMEZONE,
          serverDateKey,
          serverNowMs,
          msUntilMidnight,
        });
        return;
      }

      let rpcData: unknown = null;
      let rpcError: { code?: string; message: string } | null = null;

      if (SUPABASE_SERVICE_ROLE_KEY) {
        const adminClient = getSupabaseAdmin();
        const adminAttempt = await adminClient.rpc('claim_daily_checkin_for_user', {
          p_user_uid: caller.profileUid,
        });
        const errMsg = String(adminAttempt.error?.message || '');
        const errCode = String(adminAttempt.error?.code || '');
        const missingFn =
          errCode === 'PGRST202' ||
          errCode === '42883' ||
          errMsg.includes('Could not find the function') ||
          errMsg.includes('does not exist');

        if (!missingFn) {
          rpcData = adminAttempt.data;
          rpcError = adminAttempt.error;
        } else {
          const userAttempt = await userClient.rpc('claim_daily_checkin');
          rpcData = userAttempt.data;
          rpcError = userAttempt.error;
        }
      } else {
        const userAttempt = await userClient.rpc('claim_daily_checkin');
        rpcData = userAttempt.data;
        rpcError = userAttempt.error;
      }

      if (rpcError) {
        const msg = String(rpcError.message || '');
        const isDuplicate =
          /déjà|already|00h00|validé aujourd/i.test(msg) ||
          String(rpcError.code || '') === '23505';
        if (isDuplicate) {
          res.status(409).json({
            error: 'Pointage déjà validé aujourd’hui. Revenez demain à 00h00.',
            code: 'already_checked_in',
            alreadyCheckedInToday: true,
            timezone: APP_TIMEZONE,
            serverDateKey,
            serverNowMs,
            msUntilMidnight,
          });
          return;
        }
        throw new SasPayApiError(400, 'checkin_failed', msg);
      }

      const payload = (rpcData || {}) as Record<string, unknown>;
      const creditedReward = Math.round(Number(payload.reward || DAILY_CHECKIN_REWARD));
      const confirmedDate = String(payload.today || serverDateKey);

      res.json({
        reward: creditedReward,
        today: confirmedDate,
        timezone: APP_TIMEZONE,
        serverDateKey: confirmedDate,
        serverNowMs: Date.now(),
        msUntilMidnight: getServerMsUntilMidnight(Date.now()),
      });
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Fenêtres de notification (Utilisateur connecté & Super Admin)
  // -------------------------------------------------------------------------
  const DEFAULT_NOTIFICATION_RECORD = {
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
    telegramUrl: 'https://t.me/HELLIOSVOLTRA',
    telegramButtonText: 'Rejoindre le groupe Telegram',
    okButtonText: 'OK',
    isActive: true,
    targetMode: 'all' as 'all' | 'selected',
    targetUserUids: [] as string[],
    displayFrequency: 'once' as 'once' | 'every_login',
    publishedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  type ServerNotificationRecord = typeof DEFAULT_NOTIFICATION_RECORD;
  let memoryNotifications: ServerNotificationRecord[] = [{ ...DEFAULT_NOTIFICATION_RECORD }];
  const memoryDismissals = new Map<string, Set<string>>();

  const isTableMissing = (err: { code?: string; message?: string } | null | undefined) => {
    if (!err) return false;
    const code = String(err.code || '');
    const msg = String(err.message || '');
    return (
      code === 'PGRST205' ||
      code === '42P01' ||
      msg.includes('Could not find the table') ||
      msg.includes('does not exist')
    );
  };

  const sanitizeTelegramUrl = (raw: unknown): string => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'tg:') {
        return parsed.toString();
      }
    } catch {
      // ignore
    }
    throw new SasPayApiError(
      400,
      'invalid_telegram_url',
      'Lien Telegram invalide. Utilisez une URL commençant par https://, http:// ou tg://'
    );
  };

  const mapDbNotificationRow = (row: Record<string, unknown>): ServerNotificationRecord => ({
    id: String(row.id || ''),
    headerTitle: String(row.header_title || 'Notification'),
    welcomeTitle: String(row.welcome_title || 'Bienvenue sur HELIOS !'),
    content: String(row.content || ''),
    telegramUrl: String(row.telegram_url || ''),
    telegramButtonText: String(row.telegram_button_text || 'Rejoindre le groupe Telegram'),
    okButtonText: String(row.ok_button_text || 'OK'),
    isActive: row.is_active !== false,
    targetMode: row.target_mode === 'selected' ? 'selected' : 'all',
    targetUserUids: Array.isArray(row.target_user_uids)
      ? row.target_user_uids.map(String)
      : [],
    displayFrequency: row.display_frequency === 'every_login' ? 'every_login' : 'once',
    publishedAt: String(row.published_at || row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || row.published_at || new Date().toISOString()),
  });

  app.get('/api/notifications/active', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { caller, accessToken } = await authenticateCallerWithToken(req);
      const dbClient = SUPABASE_SERVICE_ROLE_KEY
        ? getSupabaseAdmin()
        : getSupabaseUserClient(accessToken);

      const notifRes = await dbClient
        .from('platform_notifications')
        .select('*')
        .eq('is_active', true)
        .order('published_at', { ascending: false });

      if (isTableMissing(notifRes.error)) {
        const eligible = memoryNotifications
          .filter(
            (n) =>
              n.isActive &&
              (n.targetMode === 'all' || n.targetUserUids.includes(caller.profileUid))
          )
          .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

        const dismissed = Array.from(memoryDismissals.get(caller.profileUid) || []);
        res.json({
          notifications: eligible.map(({ targetUserUids: _omit, ...pub }) => ({
            ...pub,
            targetUserUids: [],
          })),
          dismissedIds: dismissed,
          schemaMissing: true,
        });
        return;
      }

      if (notifRes.error) {
        throw new SasPayApiError(500, 'notifications_fetch_failed', notifRes.error.message);
      }

      const dismissRes = await dbClient
        .from('notification_dismissals')
        .select('notification_id')
        .eq('user_id', caller.profileUid);

      const allMapped = (notifRes.data || []).map((r) =>
        mapDbNotificationRow(r as Record<string, unknown>)
      );
      const eligible = allMapped.filter(
        (n) =>
          n.isActive &&
          (n.targetMode === 'all' || n.targetUserUids.includes(caller.profileUid))
      );

      res.json({
        notifications: eligible.map(({ targetUserUids: _omit, ...pub }) => ({
          ...pub,
          targetUserUids: [],
        })),
        dismissedIds: (dismissRes.data || []).map((d) => String(d.notification_id || '')),
        schemaMissing: false,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/notifications/dismiss', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { caller, accessToken } = await authenticateCallerWithToken(req);
      const notificationId = String(req.body?.notificationId || '').trim().slice(0, 120);
      if (!notificationId) {
        throw new SasPayApiError(400, 'missing_notification_id', 'Identifiant de notification requis.');
      }

      const dbClient = SUPABASE_SERVICE_ROLE_KEY
        ? getSupabaseAdmin()
        : getSupabaseUserClient(accessToken);

      const dismissalId = `dismiss_${caller.profileUid}_${notificationId}`;
      const { error } = await dbClient.from('notification_dismissals').upsert(
        {
          id: dismissalId,
          notification_id: notificationId,
          user_id: caller.profileUid,
          dismissed_at: new Date().toISOString(),
        },
        { onConflict: 'notification_id,user_id' }
      );

      if (isTableMissing(error)) {
        const set = memoryDismissals.get(caller.profileUid) || new Set<string>();
        set.add(notificationId);
        memoryDismissals.set(caller.profileUid, set);
        res.json({ ok: true, schemaMissing: true });
        return;
      }

      if (error) {
        throw new SasPayApiError(500, 'dismiss_failed', error.message);
      }

      res.json({ ok: true, schemaMissing: false });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/notifications/admin', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { caller, accessToken } = await authenticateCallerWithToken(req);
      if (!caller.isAdmin) {
        throw new SasPayApiError(403, 'forbidden', 'Accès réservé au Super Admin.');
      }

      const dbClient = SUPABASE_SERVICE_ROLE_KEY
        ? getSupabaseAdmin()
        : getSupabaseUserClient(accessToken);

      const { data, error } = await dbClient
        .from('platform_notifications')
        .select('*')
        .order('published_at', { ascending: false });

      if (isTableMissing(error)) {
        res.json({
          notifications: [...memoryNotifications].sort((a, b) =>
            b.publishedAt.localeCompare(a.publishedAt)
          ),
          schemaMissing: true,
        });
        return;
      }

      if (error) {
        throw new SasPayApiError(500, 'admin_notifications_failed', error.message);
      }

      res.json({
        notifications: (data || []).map((r) => mapDbNotificationRow(r as Record<string, unknown>)),
        schemaMissing: false,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/notifications/admin', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { caller, accessToken } = await authenticateCallerWithToken(req);
      if (!caller.isAdmin) {
        throw new SasPayApiError(403, 'forbidden', 'Accès réservé au Super Admin.');
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const isNew = Boolean(body.isNew);
      const rawId = String(body.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
      const id = isNew || !rawId ? `notif_${Date.now()}` : rawId;
      const headerTitle = String(body.headerTitle || 'Notification').trim().slice(0, 80) || 'Notification';
      const welcomeTitle = String(body.welcomeTitle || '').trim().slice(0, 140);
      const content = String(body.content || '').trim().slice(0, 4000);
      if (!content) {
        throw new SasPayApiError(400, 'missing_content', 'Le contenu de la notification est requis.');
      }
      const telegramUrl = sanitizeTelegramUrl(body.telegramUrl);
      const telegramButtonText =
        String(body.telegramButtonText || 'Rejoindre le groupe Telegram').trim().slice(0, 80) ||
        'Rejoindre le groupe Telegram';
      const okButtonText = String(body.okButtonText || 'OK').trim().slice(0, 40) || 'OK';
      const isActive = body.isActive !== false;
      const targetMode: 'all' | 'selected' = body.targetMode === 'selected' ? 'selected' : 'all';
      const targetUserUids = Array.isArray(body.targetUserUids)
        ? Array.from(new Set(body.targetUserUids.map((u) => String(u).trim()).filter(Boolean)))
        : [];
      const displayFrequency: 'once' | 'every_login' =
        body.displayFrequency === 'every_login' ? 'every_login' : 'once';

      const nowIso = new Date().toISOString();
      const publishedAt = isNew
        ? nowIso
        : String(body.publishedAt || nowIso);

      const record: ServerNotificationRecord = {
        id,
        headerTitle,
        welcomeTitle,
        content,
        telegramUrl,
        telegramButtonText,
        okButtonText,
        isActive,
        targetMode,
        targetUserUids,
        displayFrequency,
        publishedAt,
        updatedAt: nowIso,
      };

      const dbClient = SUPABASE_SERVICE_ROLE_KEY
        ? getSupabaseAdmin()
        : getSupabaseUserClient(accessToken);

      const { error } = await dbClient.from('platform_notifications').upsert({
        id: record.id,
        header_title: record.headerTitle,
        welcome_title: record.welcomeTitle,
        content: record.content,
        telegram_url: record.telegramUrl,
        telegram_button_text: record.telegramButtonText,
        ok_button_text: record.okButtonText,
        is_active: record.isActive,
        target_mode: record.targetMode,
        target_user_uids: record.targetUserUids,
        display_frequency: record.displayFrequency,
        published_at: record.publishedAt,
        updated_at: record.updatedAt,
      });

      if (isTableMissing(error)) {
        const idx = memoryNotifications.findIndex((n) => n.id === record.id);
        if (idx >= 0) {
          memoryNotifications[idx] = record;
        } else {
          memoryNotifications = [record, ...memoryNotifications];
        }
        res.json({ notification: record, schemaMissing: true });
        return;
      }

      if (error) {
        throw new SasPayApiError(500, 'admin_notification_save_failed', error.message);
      }

      res.json({ notification: record, schemaMissing: false });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/notifications/admin/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { caller, accessToken } = await authenticateCallerWithToken(req);
      if (!caller.isAdmin) {
        throw new SasPayApiError(403, 'forbidden', 'Accès réservé au Super Admin.');
      }

      const id = String(req.params.id || '').trim();
      if (!id) {
        throw new SasPayApiError(400, 'missing_id', 'Identifiant requis.');
      }

      const dbClient = SUPABASE_SERVICE_ROLE_KEY
        ? getSupabaseAdmin()
        : getSupabaseUserClient(accessToken);

      const { error } = await dbClient.from('platform_notifications').delete().eq('id', id);

      if (isTableMissing(error)) {
        memoryNotifications = memoryNotifications.filter((n) => n.id !== id);
        res.json({ ok: true, schemaMissing: true });
        return;
      }

      if (error) {
        throw new SasPayApiError(500, 'admin_notification_delete_failed', error.message);
      }

      res.json({ ok: true, schemaMissing: false });
    } catch (err) {
      next(err);
    }
  });

  // Gestion centralisée des erreurs JSON pour /api/*
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SasPayApiError) {
      res.status(err.status).json({
        error: err.message,
        code: err.code,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Erreur serveur inattendue.';
    res.status(500).json({ error: msg, code: 'internal_error' });
  });

  return app;
}
