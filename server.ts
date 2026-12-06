import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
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
} from './server/saspay.ts';

const PORT = Number(process.env.PORT || 3000);
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const SUPABASE_PUBLISHABLE_KEY = (process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const ADMIN_PHONE = '+226 77409899';
const ADMIN_EMAIL = '22677409899@heliosvolta.africa';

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

async function authenticateCaller(req: Request): Promise<CallerContext> {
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
  const reader = SUPABASE_SERVICE_ROLE_KEY ? getSupabaseAdmin() : authClient;
  const profileQuery = SUPABASE_SERVICE_ROLE_KEY
    ? await reader.from('profiles').select('*').eq('auth_uid', user.id).maybeSingle()
    : await createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      })
        .from('profiles')
        .select('*')
        .eq('auth_uid', user.id)
        .maybeSingle();

  const row = (profileQuery.data || {}) as Record<string, unknown>;
  const phone = String(row.phone || user.user_metadata?.phone || '');
  const isAdmin =
    String(user.email || '').toLowerCase() === ADMIN_EMAIL ||
    row.role === 'admin' ||
    phone === ADMIN_PHONE;

  if (!row.uid) {
    throw new SasPayApiError(400, 'profile_missing', 'Profil utilisateur introuvable.');
  }

  return {
    authUid: user.id,
    email: String(user.email || ''),
    profileUid: String(row.uid),
    displayName: String(row.display_name || phone || row.uid),
    phone,
    country: String(row.withdrawal_country || 'Burkina Faso'),
    isAdmin,
  };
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

async function executePayoutInitializeForTx(
  supabaseAdmin: SupabaseClient,
  tx: Record<string, unknown>
) {
  const countryIso = resolveCountryIso(
    String(tx.country_iso || '') ||
      (await (async () => {
        const { data: owner } = await supabaseAdmin
          .from('profiles')
          .select('withdrawal_country')
          .eq('uid', String(tx.user_id))
          .maybeSingle();
        return String(owner?.withdrawal_country || 'Burkina Faso');
      })())
  );
  const countryMeta = COUNTRY_META_BY_ISO[countryIso] || COUNTRY_META_BY_ISO.BF;
  const mapping = resolveNetworkMapping(countryIso, String(tx.method || ''));
  if (!mapping) {
    throw new SasPayApiError(
      422,
      'unsupported_payout_method',
      `Opérateur non compatible avec les retraits automatiques SasPay : ${String(tx.method || '')}.`
    );
  }

  // Règle SasPay Payout : pas de conversion automatique, devise doit correspondre au pays
  const currency = countryMeta.currency;
  const grossAmount = Math.round(Number(tx.amount || 0));
  const netPayoutAmount = Math.max(100, Math.round(grossAmount * 0.85));
  const amountStr = toDecimalAmount(netPayoutAmount);

  const { international, localMsisdn } = formatPhoneForSasPay(
    String(tx.phone_or_account || ''),
    mapping.dialCode
  );
  const { firstName, lastName } = splitName(String(tx.user_name || ''));

  const idempotencyKey = String(tx.idempotency_key || '') || crypto.randomUUID();
  const txId = String(tx.id);

  // Enregistrer la clé d'idempotence avant l'appel pour qu'un retry réseau réutilise exactement la même clé
  await supabaseAdmin
    .from('transactions')
    .update({
      idempotency_key: idempotencyKey,
      country_iso: mapping.countryIso,
      network_code: mapping.networkCode,
      currency,
      updated_at: new Date().toISOString(),
    })
    .eq('id', txId);

  const saspayResp = await saspayRequest<Record<string, unknown>>({
    method: 'POST',
    path: '/payouts/initialize/',
    idempotencyKey,
    body: {
      amount: amountStr,
      currency,
      country: mapping.countryIso,
      description: `Retrait HELIOS VOLTA #${String(tx.reference || txId)}`,
      customer: {
        first_name: firstName,
        last_name: lastName,
        phone: international,
      },
      method: mapping.networkCode,
      recipient: {
        msisdn: localMsisdn,
      },
      metadata: {
        helios_tx_id: txId,
        user_id: String(tx.user_id),
        gross_amount: grossAmount,
      },
    },
  });

  const payoutId = String(saspayResp.id || '');
  await supabaseAdmin.rpc('saspay_attach_payout_init', {
    p_tx_id: txId,
    p_provider_tx_id: payoutId,
    p_idempotency_key: idempotencyKey,
    p_country_iso: mapping.countryIso,
    p_network_code: mapping.networkCode,
    p_currency: currency,
    p_net_payout_sent: netPayoutAmount,
  });

  return {
    txId,
    payoutId,
    status: String(saspayResp.status || 'PENDING').toUpperCase(),
    currency,
    countryIso: mapping.countryIso,
    networkCode: mapping.networkCode,
    netPayoutAmount,
    message: String(saspayResp.message || 'Retrait initialisé via SasPay.'),
  };
}

async function processWebhookEventAsync(payload: Record<string, unknown>, rawEventHeader: string) {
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

  // Idempotence webhook en base de données
  const { error: dedupErr } = await supabaseAdmin.from('saspay_webhook_events').insert({
    delivery_key: deliveryKey,
    event_type: eventType,
    provider_tx_id: providerTxId,
    payload,
  });

  if (dedupErr && dedupErr.code === '23505') {
    return; // Déjà traité
  }

  // Règle SasPay : le contenu de data pour settlement.* n'est pas garanti, vérifier via GET /payouts/{id}/verify/
  if (eventType.startsWith('settlement.') && providerTxId) {
    const verified = await saspayRequest<Record<string, unknown>>({
      method: 'GET',
      path: `/payouts/${encodeURIComponent(providerTxId)}/verify/`,
    });
    await settleVerifiedSasPayPayout(supabaseAdmin, verified);
    return;
  }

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
    // Identifier si payin ou payout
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

    if (txType === 'RETRAIT') {
      await settleVerifiedSasPayPayout(supabaseAdmin, verifyShape, txIdHint);
    } else {
      await settleVerifiedSasPayPayment(supabaseAdmin, verifyShape, txIdHint);
    }
  }
}

async function createAppServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Reachability probe (GET/HEAD) for dashboard URL validation — zero side effects
  app.head('/api/saspay/webhook', (_req: Request, res: Response) => {
    res.status(200).end();
  });

  app.get('/api/saspay/webhook', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true, endpoint: 'saspay-webhook' });
  });

  // IMPORTANT : Le webhook SasPay DOIT être monté AVANT express.json() pour conserver le corps brut exact
  app.post(
    '/api/saspay/webhook',
    express.raw({ type: 'application/json', limit: '512kb' }),
    (req: Request, res: Response) => {
      const secret = getSasPayWebhookSecret();
      if (!secret) {
        res.status(503).json({
          error: 'SASPAY_WEBHOOK_SECRET non configuré côté serveur.',
        });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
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

      // Répondre rapidement (2xx) puis traiter de manière idempotente
      res.status(200).json({ received: true });

      void processWebhookEventAsync(payload, eventHeader).catch((err) => {
        console.error('[SasPay webhook async error]', err instanceof Error ? err.message : err);
      });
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
          appUrlConfigured: Boolean(process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'),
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
      const rawCountry = String(body.countryIso || body.country || caller.country || 'BF');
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
      const returnUrl = buildSafeReturnUrl(getRequestOrigin(req));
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
            description: `Recharge HELIOS VOLTA (${caller.phone})`,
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
          p_method: `SasPay Checkout (${countryMeta.country})`,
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
        description: `Recharge HELIOS VOLTA (${caller.phone})`,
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
          throw new SasPayApiError(400, 'missing_provider_id', 'ID SasPay manquant.');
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
          throw new SasPayApiError(400, 'missing_provider_id', 'Aucun identifiant SasPay associé.');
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

  // Initier un payout Mobile Money SasPay sur un retrait en attente
  app.post('/api/saspay/payouts/initiate', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const caller = await authenticateCaller(req);
      const supabaseAdmin = getSupabaseAdmin();
      const body = (req.body || {}) as Record<string, unknown>;
      const txId = String(body.txId || '').trim();
      if (!txId) {
        throw new SasPayApiError(400, 'missing_tx_id', 'Identifiant de retrait manquant.');
      }

      const { data: tx } = await supabaseAdmin
        .from('transactions')
        .select('*')
        .eq('id', txId)
        .maybeSingle();

      if (!tx) {
        throw new SasPayApiError(404, 'not_found', 'Demande de retrait introuvable.');
      }

      if (!caller.isAdmin) {
        if (tx.user_id !== caller.profileUid) {
          throw new SasPayApiError(403, 'forbidden', 'Accès refusé.');
        }
        const { data: settingsRow } = await supabaseAdmin
          .from('settings')
          .select('auto_payout_enabled')
          .eq('id', 'global')
          .maybeSingle();
        if (!settingsRow?.auto_payout_enabled) {
          throw new SasPayApiError(
            403,
            'auto_payout_disabled',
            'Le décaissement automatique instantané n’est pas activé ; la demande reste en validation admin.'
          );
        }
      }

      if (tx.type !== 'withdrawal' || tx.status !== 'pending') {
        throw new SasPayApiError(409, 'not_pending', 'Ce retrait n’est plus en attente.');
      }

      const result = await executePayoutInitializeForTx(supabaseAdmin, tx as Record<string, unknown>);
      res.status(201).json(result);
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

  // Vite dev middleware en développement / fichiers statiques dist en production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build introuvable.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HELIOS VOLTA full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

void createAppServer();
