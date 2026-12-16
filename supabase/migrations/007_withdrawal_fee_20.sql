-- HELIOS VOLTA — Frais de retrait 20 % (net_amount = 80 %)
-- Script idempotent à exécuter dans Supabase SQL Editor.

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS net_amount numeric(14,2);

CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_amount integer,
  p_method text,
  p_account text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_settings public.settings%ROWTYPE;
  v_clean_amount integer := round(COALESCE(p_amount, 0));
  v_net_amount integer := round(round(COALESCE(p_amount, 0)) * 0.80);
  v_has_purchased boolean;
  v_has_gifted boolean;
  v_has_referral boolean;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  SELECT * INTO v_settings FROM public.settings WHERE id = 'global';

  IF v_me.role <> 'admin' AND v_me.phone <> '+226 77409899' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.investments WHERE user_id = v_me.uid AND id NOT LIKE 'hv_gift_%'
    ) OR EXISTS (
      SELECT 1 FROM public.transactions WHERE user_id = v_me.uid AND type = 'investment'
    ) INTO v_has_purchased;

    IF NOT v_has_purchased THEN
      SELECT EXISTS (
        SELECT 1 FROM public.investments WHERE user_id = v_me.uid AND id LIKE 'hv_gift_%'
      ) INTO v_has_gifted;

      v_has_referral := COALESCE(v_me.referral_count, 0) > 0 OR EXISTS (
        SELECT 1 FROM public.referrals WHERE referrer_uid = v_me.uid
      );

      IF v_has_gifted THEN
        IF NOT v_has_referral THEN
          RAISE EXCEPTION 'Retrait bloqué : votre unité a été offerte par l''administration. Invitez au moins un partenaire ou achetez une unité pour retirer.';
        END IF;
      ELSE
        RAISE EXCEPTION 'Retrait impossible : activez au moins une unité solaire avant de demander un retrait.';
      END IF;
    END IF;
  END IF;

  IF v_clean_amount < COALESCE(v_settings.min_withdrawal, 1000) THEN
    RAISE EXCEPTION 'Le montant minimum de retrait est de FCFA %.', COALESCE(v_settings.min_withdrawal, 1000);
  END IF;

  IF v_clean_amount > v_me.balance THEN
    RAISE EXCEPTION 'Solde disponible insuffisant.';
  END IF;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET balance = balance - v_clean_amount,
      withdrawal_method = COALESCE(NULLIF(trim(p_method), ''), withdrawal_method),
      withdrawal_account = COALESCE(NULLIF(trim(p_account), ''), withdrawal_account),
      updated_at = now()
  WHERE uid = v_me.uid;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, net_amount, method, phone_or_account, reference, status
  )
  VALUES (
    'tx_wit_' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint::text,
    v_me.uid,
    v_me.display_name,
    'withdrawal',
    v_clean_amount,
    v_net_amount,
    p_method,
    p_account,
    'RET-' || right((extract(epoch FROM clock_timestamp()) * 1000)::bigint::text, 6),
    'pending'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_withdrawal(integer, text, text) TO authenticated;
