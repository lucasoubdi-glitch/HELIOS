-- ============================================================================
-- HELIOS VOLTA — Migration 003 : Pointage quotidien à 50 FCFA & fuseau horaire serveur
-- À exécuter dans Supabase SQL Editor après 001_helios_volta_schema.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.claim_daily_checkin()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_today text := to_char(now() AT TIME ZONE 'Africa/Ouagadougou', 'YYYY-MM-DD');
  v_reward integer := 50;
  v_tx_id text;
  v_inserted integer := 0;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  v_tx_id := 'tx_checkin_' || v_me.uid || '_' || v_today;

  IF v_me.last_checkin_date = v_today OR EXISTS (
    SELECT 1 FROM public.transactions WHERE id = v_tx_id
  ) THEN
    RAISE EXCEPTION 'Pointage déjà validé aujourd’hui. Revenez demain à 00h00.';
  END IF;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    v_tx_id,
    v_me.uid,
    v_me.display_name,
    'checkin',
    v_reward,
    'Pointage quotidien',
    v_me.phone,
    'Validation du ' || v_today,
    'completed'
  )
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RAISE EXCEPTION 'Pointage déjà validé aujourd’hui. Revenez demain à 00h00.';
  END IF;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET balance = balance + v_reward,
      checkin_total = checkin_total + v_reward,
      checkin_days = checkin_days + 1,
      last_checkin_date = v_today,
      updated_at = now()
  WHERE uid = v_me.uid;

  RETURN jsonb_build_object(
    'reward', v_reward,
    'today', v_today,
    'timezone', 'Africa/Ouagadougou'
  );
END;
$$;

-- Fonction serveur dédiée (service_role) appelée par /api/checkin
CREATE OR REPLACE FUNCTION public.claim_daily_checkin_for_user(p_user_uid text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_today text := to_char(now() AT TIME ZONE 'Africa/Ouagadougou', 'YYYY-MM-DD');
  v_reward integer := 50;
  v_tx_id text;
  v_inserted integer := 0;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE uid = p_user_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  v_tx_id := 'tx_checkin_' || v_me.uid || '_' || v_today;

  IF v_me.last_checkin_date = v_today OR EXISTS (
    SELECT 1 FROM public.transactions WHERE id = v_tx_id
  ) THEN
    RAISE EXCEPTION 'Pointage déjà validé aujourd’hui. Revenez demain à 00h00.';
  END IF;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    v_tx_id,
    v_me.uid,
    v_me.display_name,
    'checkin',
    v_reward,
    'Pointage quotidien',
    v_me.phone,
    'Validation du ' || v_today,
    'completed'
  )
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RAISE EXCEPTION 'Pointage déjà validé aujourd’hui. Revenez demain à 00h00.';
  END IF;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET balance = balance + v_reward,
      checkin_total = checkin_total + v_reward,
      checkin_days = checkin_days + 1,
      last_checkin_date = v_today,
      updated_at = now()
  WHERE uid = v_me.uid;

  RETURN jsonb_build_object(
    'reward', v_reward,
    'today', v_today,
    'timezone', 'Africa/Ouagadougou'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_daily_checkin_for_user(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_checkin_for_user(text) TO service_role;
