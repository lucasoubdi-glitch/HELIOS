-- HELIOS VOLTA — Verrouillage strict de l'accès Administrateur unique
-- Seul l'identifiant : Pays = Burkina Faso, Téléphone = 77409899 (+226 77409899 / 22677409899@heliosvolta.africa)
-- est autorisé à accéder à l'administration. Aucun autre utilisateur ne peut obtenir le rôle admin.

-- 1. Retirer immédiatement le rôle admin à tout autre compte existant
SELECT set_config('helios.bypass_profile_guard', '1', true);

UPDATE public.profiles
SET role = 'user',
    updated_at = now()
WHERE role = 'admin'
  AND (
    phone <> '+226 77409899'
    OR lower(email) <> '22677409899@heliosvolta.africa'
  );

UPDATE public.profiles
SET role = 'admin',
    updated_at = now()
WHERE phone = '+226 77409899'
  AND lower(email) = '22677409899@heliosvolta.africa'
  AND role <> 'admin';

-- 2. Empêcher toute attribution du rôle admin à un autre utilisateur (INSERT ou UPDATE)
CREATE OR REPLACE FUNCTION public.enforce_single_admin_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF lower(COALESCE(NEW.email, '')) = '22677409899@heliosvolta.africa'
     AND NEW.phone = '+226 77409899' THEN
    IF NEW.role IS DISTINCT FROM 'admin' AND TG_OP = 'INSERT' THEN
      NEW.role := 'admin';
    END IF;
  ELSE
    NEW.role := 'user';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_single_admin_role ON public.profiles;
CREATE TRIGGER trg_enforce_single_admin_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_single_admin_role();

-- 3. Vérification stricte côté RLS & RPC via public.is_admin()
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    lower(COALESCE(auth.jwt() ->> 'email', '')) = '22677409899@heliosvolta.africa'
    AND EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE auth_uid = auth.uid()
        AND phone = '+226 77409899'
        AND lower(email) = '22677409899@heliosvolta.africa'
        AND role = 'admin'
    ),
    false
  );
$$;

-- 4. Mettre à jour ensure_user_profile pour n'accorder 'admin' qu'au Burkina Faso + 77409899
CREATE OR REPLACE FUNCTION public.ensure_user_profile(
  p_phone text DEFAULT '',
  p_country text DEFAULT 'Burkina Faso',
  p_invite_code text DEFAULT ''
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid uuid := auth.uid();
  v_email text := COALESCE(auth.jwt() ->> 'email', '');
  v_digits text;
  v_uid text;
  v_phone text;
  v_country text;
  v_method text;
  v_ref_code text;
  v_is_admin boolean;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE auth_uid = v_auth_uid LIMIT 1;
  IF FOUND THEN
    IF COALESCE(p_invite_code, '') <> '' AND COALESCE(v_profile.referred_by, '') = '' THEN
      PERFORM public.register_referral_tree(p_invite_code);
      SELECT * INTO v_profile FROM public.profiles WHERE auth_uid = v_auth_uid LIMIT 1;
    END IF;
    RETURN v_profile;
  END IF;

  v_digits := regexp_replace(split_part(v_email, '@', 1), '\D', '', 'g');
  v_uid := CASE WHEN v_digits <> '' THEN 'usr_' || v_digits ELSE 'usr_' || replace(left(v_auth_uid::text, 16), '-', '') END;
  v_phone := NULLIF(trim(COALESCE(p_phone, '')), '');
  IF v_phone IS NULL THEN
    v_phone := CASE WHEN v_digits <> '' THEN '+' || v_digits ELSE v_uid END;
  END IF;

  v_country := COALESCE(NULLIF(trim(COALESCE(p_country, '')), ''), 'Burkina Faso');
  v_method := CASE v_country
    WHEN 'Burkina Faso' THEN 'Orange Money Burkina'
    WHEN 'Côte d''Ivoire' THEN 'Orange Money Côte d''Ivoire'
    WHEN 'Sénégal' THEN 'Wave Sénégal'
    WHEN 'Bénin' THEN 'MTN MoMo Bénin'
    WHEN 'Togo' THEN 'TMoney'
    WHEN 'Cameroun' THEN 'Orange Money Cameroun'
    ELSE 'Orange Money Burkina'
  END;

  v_is_admin := (
    lower(v_email) = '22677409899@heliosvolta.africa'
    AND v_phone = '+226 77409899'
    AND v_country = 'Burkina Faso'
  );
  v_ref_code := CASE
    WHEN v_is_admin THEN 'HV-215980'
    WHEN length(v_digits) >= 6 THEN 'HV-' || right(v_digits, 6)
    ELSE 'HV-' || upper(substr(replace(v_auth_uid::text, '-', ''), 1, 6))
  END;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE referral_code = v_ref_code) THEN
    v_ref_code := 'HV-' || upper(substr(md5(v_auth_uid::text || clock_timestamp()::text), 1, 6));
  END IF;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  INSERT INTO public.profiles (
    uid, auth_uid, email, display_name, phone,
    withdrawal_country, withdrawal_method, withdrawal_account, withdrawal_holder,
    balance, total_invested, total_earned, referral_code, referred_by,
    referral_bonus, referral_count, role
  )
  VALUES (
    v_uid, v_auth_uid, v_email, v_phone, v_phone,
    v_country, '', '', '',
    500, 0, 0, v_ref_code, '',
    0, 0, CASE WHEN v_is_admin THEN 'admin' ELSE 'user' END
  )
  ON CONFLICT (auth_uid) DO NOTHING;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    'tx_welcome_' || v_uid,
    v_uid,
    v_phone,
    'gift',
    500,
    'Bonus de bienvenue',
    v_ref_code,
    'Inscription HELIOS VOLTA',
    'completed'
  )
  ON CONFLICT (id) DO NOTHING;

  IF COALESCE(p_invite_code, '') <> '' THEN
    PERFORM public.register_referral_tree(p_invite_code);
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE auth_uid = v_auth_uid LIMIT 1;
  RETURN v_profile;
END;
$$;

-- 5. Mettre à jour le trigger auth.users pour n'accorder 'admin' qu'au Burkina Faso + 77409899
CREATE OR REPLACE FUNCTION public.handle_auth_user_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := COALESCE(NEW.email, '');
  v_digits text;
  v_uid text;
  v_phone text;
  v_country text;
  v_ref_code text;
  v_invite text;
  v_is_admin boolean;
BEGIN
  v_digits := regexp_replace(split_part(v_email, '@', 1), '\D', '', 'g');
  v_uid := CASE WHEN v_digits <> '' THEN 'usr_' || v_digits ELSE 'usr_' || replace(left(NEW.id::text, 16), '-', '') END;
  v_phone := COALESCE(NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), ''), CASE WHEN v_digits <> '' THEN '+' || v_digits ELSE v_uid END);
  v_country := COALESCE(NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'country', '')), ''), 'Burkina Faso');
  v_invite := upper(trim(COALESCE(NEW.raw_user_meta_data ->> 'referred_by', '')));

  v_is_admin := (
    lower(v_email) = '22677409899@heliosvolta.africa'
    AND v_phone = '+226 77409899'
    AND v_country = 'Burkina Faso'
  );
  v_ref_code := COALESCE(
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'referral_code', '')), ''),
    CASE
      WHEN v_is_admin THEN 'HV-215980'
      WHEN length(v_digits) >= 6 THEN 'HV-' || right(v_digits, 6)
      ELSE 'HV-' || upper(substr(replace(NEW.id::text, '-', ''), 1, 6))
    END
  );

  IF EXISTS (SELECT 1 FROM public.profiles WHERE referral_code = v_ref_code) THEN
    v_ref_code := 'HV-' || upper(substr(md5(NEW.id::text || clock_timestamp()::text), 1, 6));
  END IF;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  INSERT INTO public.profiles (
    uid, auth_uid, email, display_name, phone,
    withdrawal_country, withdrawal_method, withdrawal_account, withdrawal_holder,
    balance, total_invested, total_earned, referral_code, referred_by,
    referral_bonus, referral_count, role
  )
  VALUES (
    v_uid, NEW.id, v_email, v_phone, v_phone,
    v_country, '', '', '',
    500, 0, 0, v_ref_code, '',
    0, 0, CASE WHEN v_is_admin THEN 'admin' ELSE 'user' END
  )
  ON CONFLICT DO NOTHING;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    'tx_welcome_' || v_uid,
    v_uid,
    v_phone,
    'gift',
    500,
    'Bonus de bienvenue',
    v_ref_code,
    'Inscription HELIOS VOLTA',
    'completed'
  )
  ON CONFLICT (id) DO NOTHING;

  IF v_invite <> '' THEN
    DECLARE
      v_sponsor public.profiles%ROWTYPE;
      v_cur_code text;
      v_level integer := 1;
      v_visited text[] := ARRAY[v_uid];
      v_short_name text := regexp_replace(v_phone, '^\+\d+\s*', '');
    BEGIN
      IF v_invite LIKE 'AM-%' THEN
        v_invite := 'HV-' || substr(v_invite, 4);
      END IF;
      SELECT * INTO v_sponsor FROM public.profiles WHERE upper(referral_code) = v_invite OR upper(uid) = v_invite LIMIT 1;
      IF FOUND AND v_sponsor.uid <> v_uid THEN
        UPDATE public.profiles SET referred_by = v_sponsor.referral_code WHERE uid = v_uid;
        v_cur_code := v_sponsor.referral_code;
        WHILE v_level <= 3 AND COALESCE(v_cur_code, '') <> '' LOOP
          SELECT * INTO v_sponsor FROM public.profiles WHERE upper(referral_code) = upper(v_cur_code) OR upper(uid) = upper(v_cur_code) LIMIT 1;
          EXIT WHEN NOT FOUND OR v_sponsor.uid = ANY(v_visited);
          v_visited := array_append(v_visited, v_sponsor.uid);
          INSERT INTO public.referrals (id, referrer_uid, referred_uid, referred_name, level, commission_earned, status)
          VALUES (
            'ref_' || extract(epoch FROM now())::bigint::text || '_l' || v_level::text || '_' || right(v_uid, 4),
            v_sponsor.uid, v_uid, v_short_name, v_level, 0, 'active'
          ) ON CONFLICT DO NOTHING;
          UPDATE public.profiles SET referral_count = (SELECT count(*)::integer FROM public.referrals WHERE referrer_uid = v_sponsor.uid) WHERE uid = v_sponsor.uid;
          v_cur_code := v_sponsor.referred_by;
          v_level := v_level + 1;
        END LOOP;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  RETURN NEW;
END;
$$;
