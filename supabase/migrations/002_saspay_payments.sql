-- ============================================================================
-- HELIOS VOLTA — Migration 002 : Dépôts automatiques Mobile Money (SasPay)
-- À exécuter dans Supabase SQL Editor après 001_helios_volta_schema.sql
-- (Les retraits restent 100 % manuels et validés par l'administrateur.)
-- ============================================================================

-- 1. Colonnes de suivi et de comptabilité des dépôts automatiques
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS provider_flow text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS provider_tx_id text,
  ADD COLUMN IF NOT EXISTS provider_reference text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS checkout_session_id text,
  ADD COLUMN IF NOT EXISTS checkout_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'XOF',
  ADD COLUMN IF NOT EXISTS country_iso text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS network_code text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS fee_charge_mode text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS charged_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS net_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS provider_status text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_provider_tx_id
  ON public.transactions(provider_tx_id)
  WHERE provider_tx_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_checkout_session_id
  ON public.transactions(checkout_session_id)
  WHERE checkout_session_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_idempotency_key
  ON public.transactions(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 2. Journal d'idempotence des webhooks (évite tout double crédit)
CREATE TABLE IF NOT EXISTS public.saspay_webhook_events (
  delivery_key text PRIMARY KEY,
  event_type text NOT NULL,
  provider_tx_id text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.saspay_webhook_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.saspay_webhook_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.saspay_webhook_events TO service_role;

-- 3. Fonctions RPC serveur uniquement (service_role) pour les dépôts automatiques
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.saspay_create_pending_deposit(
  p_tx_id text,
  p_user_uid text,
  p_amount integer,
  p_method text,
  p_phone_or_account text,
  p_flow text,
  p_provider_tx_id text,
  p_checkout_session_id text,
  p_checkout_url text,
  p_idempotency_key text,
  p_country_iso text,
  p_network_code text,
  p_currency text,
  p_provider_reference text DEFAULT ''
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.profiles%ROWTYPE;
  v_settings public.settings%ROWTYPE;
  v_clean_amount integer := round(COALESCE(p_amount, 0));
  v_tx public.transactions%ROWTYPE;
BEGIN
  SELECT * INTO v_user FROM public.profiles WHERE uid = p_user_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil utilisateur introuvable.';
  END IF;

  SELECT * INTO v_settings FROM public.settings WHERE id = 'global';
  IF v_clean_amount < COALESCE(v_settings.min_deposit, 4000) THEN
    RAISE EXCEPTION 'Le montant minimum de recharge est de FCFA %.', COALESCE(v_settings.min_deposit, 4000);
  END IF;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status,
    provider, provider_flow, provider_tx_id, provider_reference,
    checkout_session_id, checkout_url, idempotency_key,
    currency, country_iso, network_code, provider_status
  )
  VALUES (
    p_tx_id,
    v_user.uid,
    v_user.display_name,
    'deposit',
    v_clean_amount,
    COALESCE(NULLIF(trim(p_method), ''), 'Paiement Mobile Money'),
    COALESCE(NULLIF(trim(p_phone_or_account), ''), v_user.phone),
    COALESCE(NULLIF(trim(p_provider_reference), ''), 'SP-' || right(p_tx_id, 6)),
    'pending',
    'saspay',
    COALESCE(p_flow, 'softpay'),
    NULLIF(trim(COALESCE(p_provider_tx_id, '')), ''),
    COALESCE(p_provider_reference, ''),
    NULLIF(trim(COALESCE(p_checkout_session_id, '')), ''),
    COALESCE(p_checkout_url, ''),
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    COALESCE(NULLIF(trim(p_currency), ''), 'XOF'),
    COALESCE(p_country_iso, ''),
    COALESCE(p_network_code, ''),
    'PENDING'
  )
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

-- Crédite le solde une seule fois sur statut vérifié SUCCESS uniquement
CREATE OR REPLACE FUNCTION public.saspay_settle_deposit_success(
  p_tx_id text DEFAULT NULL,
  p_provider_tx_id text DEFAULT NULL,
  p_checkout_session_id text DEFAULT NULL,
  p_provider_reference text DEFAULT '',
  p_charged_amount numeric DEFAULT NULL,
  p_net_amount numeric DEFAULT NULL,
  p_fee_charge_mode text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.transactions%ROWTYPE;
  v_credit integer;
BEGIN
  SELECT * INTO v_tx
  FROM public.transactions
  WHERE (p_tx_id IS NOT NULL AND id = p_tx_id)
     OR (p_provider_tx_id IS NOT NULL AND provider_tx_id = p_provider_tx_id)
     OR (p_checkout_session_id IS NOT NULL AND checkout_session_id = p_checkout_session_id)
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false, 'settled', false, 'already_settled', false);
  END IF;

  IF v_tx.type <> 'deposit' THEN
    RETURN jsonb_build_object('found', true, 'settled', false, 'already_settled', false, 'error', 'not_deposit');
  END IF;

  -- Idempotence stricte : ne jamais créditer deux fois
  IF v_tx.status IN ('completed', 'approved') THEN
    RETURN jsonb_build_object(
      'found', true,
      'settled', true,
      'already_settled', true,
      'tx_id', v_tx.id,
      'user_id', v_tx.user_id,
      'credited_amount', v_tx.amount
    );
  END IF;

  IF v_tx.status = 'rejected' THEN
    RETURN jsonb_build_object('found', true, 'settled', false, 'already_settled', false, 'error', 'already_rejected');
  END IF;

  v_credit := CASE
    WHEN p_net_amount IS NOT NULL AND p_net_amount > 0 THEN round(p_net_amount)::integer
    ELSE v_tx.amount
  END;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET balance = balance + v_credit,
      updated_at = now()
  WHERE uid = v_tx.user_id;

  UPDATE public.transactions
  SET status = 'completed',
      provider = 'saspay',
      provider_status = 'SUCCESS',
      provider_tx_id = COALESCE(NULLIF(trim(COALESCE(p_provider_tx_id, '')), ''), provider_tx_id),
      provider_reference = COALESCE(NULLIF(trim(COALESCE(p_provider_reference, '')), ''), provider_reference),
      reference = COALESCE(NULLIF(trim(COALESCE(p_provider_reference, '')), ''), reference),
      charged_amount = COALESCE(p_charged_amount, charged_amount),
      net_amount = COALESCE(p_net_amount, net_amount),
      fee_charge_mode = COALESCE(NULLIF(trim(COALESCE(p_fee_charge_mode, '')), ''), fee_charge_mode),
      updated_at = now()
  WHERE id = v_tx.id;

  RETURN jsonb_build_object(
    'found', true,
    'settled', true,
    'already_settled', false,
    'tx_id', v_tx.id,
    'user_id', v_tx.user_id,
    'credited_amount', v_credit
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.saspay_mark_deposit_failed(
  p_tx_id text DEFAULT NULL,
  p_provider_tx_id text DEFAULT NULL,
  p_provider_status text DEFAULT 'FAILED',
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.transactions%ROWTYPE;
BEGIN
  SELECT * INTO v_tx
  FROM public.transactions
  WHERE (p_tx_id IS NOT NULL AND id = p_tx_id)
     OR (p_provider_tx_id IS NOT NULL AND provider_tx_id = p_provider_tx_id)
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  IF v_tx.status IN ('completed', 'approved') THEN
    RETURN jsonb_build_object('found', true, 'already_settled', true);
  END IF;

  UPDATE public.transactions
  SET status = 'rejected',
      provider_status = COALESCE(NULLIF(trim(COALESCE(p_provider_status, '')), ''), 'FAILED'),
      metadata = metadata || jsonb_build_object('failure_reason', COALESCE(p_reason, '')),
      updated_at = now()
  WHERE id = v_tx.id;

  RETURN jsonb_build_object('found', true, 'marked_failed', true, 'tx_id', v_tx.id);
END;
$$;

-- Verrouiller les RPC financières uniquement sur service_role (backend serveur)
REVOKE ALL ON FUNCTION public.saspay_create_pending_deposit(text, text, integer, text, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saspay_create_pending_deposit(text, text, integer, text, text, text, text, text, text, text, text, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.saspay_settle_deposit_success(text, text, text, text, numeric, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saspay_settle_deposit_success(text, text, text, text, numeric, numeric, text) TO service_role;

REVOKE ALL ON FUNCTION public.saspay_mark_deposit_failed(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saspay_mark_deposit_failed(text, text, text, text) TO service_role;
