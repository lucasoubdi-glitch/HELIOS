-- ============================================================================
-- HELIOS VOLTA — Migration 006 : Centre des missions (Lv1-Lv3 + Helios 2 à 8)
-- À exécuter dans Supabase → SQL Editor
-- ============================================================================

CREATE OR REPLACE FUNCTION public.claim_referral_mission(p_mission_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_target integer;
  v_reward integer;
  v_title text;
  v_project_id text := NULL;
  v_lv1_investors integer;
  v_purchased_count integer;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  IF p_mission_id = ANY(v_me.claimed_missions) THEN
    RAISE EXCEPTION 'Récompense déjà réclamée pour cette mission.';
  END IF;

  CASE p_mission_id
    WHEN 'mission_ref_3' THEN v_target := 3; v_reward := 1000; v_title := 'Lv1 · Invitez 3 investisseurs de niveau 1';
    WHEN 'mission_ref_10' THEN v_target := 10; v_reward := 2500; v_title := 'Lv2 · Invitez 10 investisseurs de niveau 1';
    WHEN 'mission_ref_30' THEN v_target := 30; v_reward := 5000; v_title := 'Lv3 · Invitez 30 investisseurs de niveau 1';
    WHEN 'mission_ref_50' THEN v_target := 50; v_reward := 15000; v_title := 'Parrainez 50 partenaires';
    WHEN 'mission_unit_vip_2' THEN v_target := 1; v_reward := 70; v_project_id := 'vip_2'; v_title := 'Produit · Achat Helios 2';
    WHEN 'mission_unit_vip_3' THEN v_target := 1; v_reward := 150; v_project_id := 'vip_3'; v_title := 'Produit · Achat Helios 3';
    WHEN 'mission_unit_vip_4' THEN v_target := 1; v_reward := 300; v_project_id := 'vip_4'; v_title := 'Produit · Achat Helios 4';
    WHEN 'mission_unit_vip_5' THEN v_target := 1; v_reward := 600; v_project_id := 'vip_5'; v_title := 'Produit · Achat Helios 5';
    WHEN 'mission_unit_vip_6' THEN v_target := 1; v_reward := 1200; v_project_id := 'vip_6'; v_title := 'Produit · Achat Helios 6';
    WHEN 'mission_unit_vip_7' THEN v_target := 1; v_reward := 2500; v_project_id := 'vip_7'; v_title := 'Produit · Achat Helios 7';
    WHEN 'mission_unit_vip_8' THEN v_target := 1; v_reward := 5000; v_project_id := 'vip_8'; v_title := 'Produit · Achat Helios 8';
    ELSE RAISE EXCEPTION 'Mission inconnue.';
  END CASE;

  IF v_project_id IS NOT NULL THEN
    SELECT count(*)::integer INTO v_purchased_count
    FROM public.investments
    WHERE user_id = v_me.uid
      AND project_id = v_project_id
      AND id NOT LIKE 'hv_gift_%';

    IF v_purchased_count < v_target THEN
      RAISE EXCEPTION 'Achetez d''abord cette unité solaire pour débloquer cette mission.';
    END IF;
  ELSE
    SELECT count(*)::integer INTO v_lv1_investors
    FROM public.referrals r
    JOIN public.profiles p ON p.uid = r.referred_uid
    WHERE r.referrer_uid = v_me.uid
      AND r.level = 1
      AND (r.status = 'rewarded' OR r.commission_earned > 0 OR p.total_invested > 0);

    IF v_lv1_investors < v_target THEN
      RAISE EXCEPTION 'Il vous faut % investisseurs de niveau 1 (%/%)', v_target, v_lv1_investors, v_target;
    END IF;
  END IF;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET balance = balance + v_reward,
      claimed_missions = array_append(claimed_missions, p_mission_id),
      updated_at = now()
  WHERE uid = v_me.uid;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    'tx_mission_' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint::text || '_' || p_mission_id,
    v_me.uid,
    v_me.display_name,
    'referral',
    v_reward,
    'Centre des missions',
    v_me.phone,
    v_title,
    'completed'
  );

  RETURN jsonb_build_object('mission_id', p_mission_id, 'reward', v_reward);
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_referral_mission(text) TO authenticated;
