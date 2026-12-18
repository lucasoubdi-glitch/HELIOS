-- ============================================================================
-- HELIOS VOLTA — Schéma complet Supabase (PostgreSQL + RLS + RPC)
-- Projet : pxzbbiwwtnqhznfgigbx
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tables principales
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  uid text PRIMARY KEY,
  auth_uid uuid UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  display_name text NOT NULL,
  phone text NOT NULL,
  withdrawal_country text NOT NULL DEFAULT 'Burkina Faso',
  withdrawal_method text NOT NULL DEFAULT '',
  withdrawal_account text NOT NULL DEFAULT '',
  withdrawal_holder text NOT NULL DEFAULT '',
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
  total_invested integer NOT NULL DEFAULT 0,
  total_earned integer NOT NULL DEFAULT 0,
  referral_code text UNIQUE NOT NULL,
  referred_by text NOT NULL DEFAULT '',
  referral_bonus integer NOT NULL DEFAULT 0,
  referral_count integer NOT NULL DEFAULT 0,
  checkin_total integer NOT NULL DEFAULT 0,
  checkin_days integer NOT NULL DEFAULT 0,
  last_checkin_date text NOT NULL DEFAULT '',
  claimed_missions text[] NOT NULL DEFAULT '{}',
  redeemed_gift_codes text[] NOT NULL DEFAULT '{}',
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.projects (
  id text PRIMARY KEY,
  title text NOT NULL,
  category text NOT NULL,
  description text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  return_rate integer NOT NULL DEFAULT 900,
  duration_days integer NOT NULL DEFAULT 90,
  min_investment integer NOT NULL DEFAULT 4000,
  daily_income integer NOT NULL DEFAULT 400,
  target_amount bigint NOT NULL DEFAULT 20000000,
  raised_amount bigint NOT NULL DEFAULT 0,
  investors_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'coming_soon')),
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.investments (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.profiles(uid) ON DELETE CASCADE,
  user_name text NOT NULL,
  project_id text NOT NULL,
  project_title text NOT NULL,
  project_category text NOT NULL DEFAULT '',
  amount integer NOT NULL,
  daily_income integer NOT NULL,
  return_rate integer NOT NULL DEFAULT 900,
  expected_profit integer NOT NULL,
  duration_days integer NOT NULL DEFAULT 90,
  days_credited integer NOT NULL DEFAULT 0,
  total_earned_so_far integer NOT NULL DEFAULT 0,
  purchased_at_ms bigint NOT NULL,
  suspended_at_ms bigint,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.transactions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.profiles(uid) ON DELETE CASCADE,
  user_name text NOT NULL,
  type text NOT NULL CHECK (type IN ('deposit', 'withdrawal', 'investment', 'credit', 'referral', 'gift', 'checkin')),
  amount integer NOT NULL,
  method text NOT NULL,
  phone_or_account text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.referrals (
  id text PRIMARY KEY,
  referrer_uid text NOT NULL REFERENCES public.profiles(uid) ON DELETE CASCADE,
  referred_uid text NOT NULL REFERENCES public.profiles(uid) ON DELETE CASCADE,
  referred_name text NOT NULL,
  level integer NOT NULL CHECK (level IN (1, 2, 3)),
  commission_earned integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'rewarded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referrer_uid, referred_uid)
);

CREATE TABLE IF NOT EXISTS public.gift_codes (
  code text PRIMARY KEY,
  min_amount integer NOT NULL DEFAULT 10,
  max_amount integer NOT NULL DEFAULT 100,
  max_uses integer NOT NULL DEFAULT 5000,
  uses_count integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gift_code_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL REFERENCES public.gift_codes(code) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.profiles(uid) ON DELETE CASCADE,
  amount integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (code, user_id)
);

CREATE TABLE IF NOT EXISTS public.settings (
  id text PRIMARY KEY,
  referral_rate integer NOT NULL DEFAULT 30,
  min_deposit integer NOT NULL DEFAULT 4000,
  min_withdrawal integer NOT NULL DEFAULT 1000,
  support_phone text NOT NULL DEFAULT '+226 70 00 88 99',
  support_email text NOT NULL DEFAULT 'support@heliosvolta.africa',
  admin_phone text NOT NULL DEFAULT '+226 77409899',
  announcement text NOT NULL DEFAULT 'Programme Gamme Solaire HELIOS : 5 unités autonomes dès FCFA 4,000 avec rendement quotidien automatique pendant 90 jours.',
  allow_multiple_same_vip boolean NOT NULL DEFAULT true,
  deposit_payment_url text NOT NULL DEFAULT 'https://link.alphapay.me/axrzxnml51i',
  senegal_deposit_payment_url text NOT NULL DEFAULT 'https://payliv.shop/pay/plv_rkermm7f',
  visibility text NOT NULL DEFAULT 'public',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Index utiles
CREATE INDEX IF NOT EXISTS idx_profiles_auth_uid ON public.profiles(auth_uid);
CREATE INDEX IF NOT EXISTS idx_profiles_ref_code ON public.profiles(referral_code);
CREATE INDEX IF NOT EXISTS idx_investments_user_id ON public.investments(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON public.transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer_uid ON public.referrals(referrer_uid);

-- 2. Données initiales (Catalogue officiel HELIOS VOLTA, paramètres & codes cadeaux)
-- ----------------------------------------------------------------------------

INSERT INTO public.settings (id, referral_rate, min_deposit, min_withdrawal, support_phone, support_email, admin_phone, announcement, allow_multiple_same_vip, deposit_payment_url, senegal_deposit_payment_url, visibility)
VALUES (
  'global',
  30,
  4000,
  1000,
  '+226 70 00 88 99',
  'support@heliosvolta.africa',
  '+226 77409899',
  'Programme Gamme Solaire HELIOS : 5 unités autonomes dès FCFA 4,000 avec rendement quotidien automatique pendant 90 jours.',
  true,
  'https://link.alphapay.me/axrzxnml51i',
  'https://payliv.shop/pay/plv_rkermm7f',
  'public'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.projects (id, title, category, description, location, image_url, return_rate, duration_days, min_investment, daily_income, target_amount, raised_amount, investors_count, status, visibility)
VALUES
  ('vip_1', 'Unité 1 · Helios S1 Nomade', 'Station Portable LFP · 500 Wh · Norme CE', 'Conception européenne en aluminium anodisé vert forêt et cuivre satiné, prise secteur 230 V pur sinus et port USB-C 100 W. Génère FCFA 400 par jour pendant 90 jours.', 'Ingénierie Munich & Zurich · Standard CE', '/src/assets/images/helios_3d_nomad_s1_1797289646927.jpg', 900, 90, 4000, 400, 20000000, 8400000, 310, 'active', 'public'),
  ('vip_2', 'Unité 2 · Helios X2 Résidentiel', 'Onduleur Hybride · 1,5 kWh · Certifié TÜV', 'Module mural de conception suisse avec régulateur MPPT haute précision et gestion thermique silencieuse. Génère FCFA 1,000 par jour pendant 90 jours.', 'Hubs Lyon & Genève · Garantie Europe', '/src/assets/images/helios_3d_hybrid_x2_1797289647014.jpg', 1500, 90, 6000, 1000, 30000000, 14400000, 245, 'active', 'public'),
  ('vip_3', 'Unité 3 · Helios Fold V Pro', 'Valise Solaire PERC · 3 kWh · IP66', 'Panneaux monocristallins allemands à haut rendement (23,8 %) avec charnières en laiton brossé et châssis étanche. Génère FCFA 2,500 par jour pendant 90 jours.', 'Distribution Paris, Bruxelles & Luxembourg', '/src/assets/images/helios_3d_fold_v3_1797289646408.jpg', 1500, 90, 15000, 2500, 45000000, 22500000, 180, 'active', 'public'),
  ('vip_4', 'Unité 4 · Helios Ultra LFP', 'Armoire LFP Modulaire · 10 kWh · ISO 9001', 'Baie de stockage européenne LiFePO4 6 000 cycles en acier brossé avec télémétrie intelligente pour sites professionnels. Génère FCFA 8,000 par jour pendant 90 jours.', 'Pôle Industriel Francfort & Milan', '/src/assets/images/helios_3d_ultra_lfp_1797289649341.jpg', 1200, 90, 60000, 8000, 80000000, 38400000, 96, 'active', 'public'),
  ('vip_5', 'Unité 5 · Helios Sovereign Grid', 'Micro-Réseau Solaire · 25 kWh · Ingénierie UE', 'Station photovoltaïque autonome de standard européen avec armoire haute tension et supervision continue. Génère FCFA 10,000 par jour pendant 90 jours.', 'Centrale Européenne Munich & Rotterdam', '/src/assets/images/helios_3d_hero_grid_1797289644669.jpg', 900, 90, 100000, 10000, 150000000, 65000000, 65, 'active', 'public')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.gift_codes (code, min_amount, max_amount, max_uses, uses_count, is_active)
VALUES
  ('HELIOS2026', 10, 100, 5000, 0, true),
  ('VOLTAGIFT', 10, 100, 5000, 0, true),
  ('SOLAR100', 10, 100, 5000, 0, true)
ON CONFLICT (code) DO NOTHING;

-- 3. Fonctions utilitaires & sécurité (Admin / UID courant)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.my_profile_uid()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT uid FROM public.profiles WHERE auth_uid = auth.uid() LIMIT 1;
$$;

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
      SELECT 1 FROM public.profiles
      WHERE auth_uid = auth.uid()
        AND phone = '+226 77409899'
        AND lower(email) = '22677409899@heliosvolta.africa'
        AND role = 'admin'
    ),
    false
  );
$$;

-- Verrouille le rôle administrateur au seul compte Burkina Faso (+226 77409899)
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

-- Empêche un utilisateur non-admin de modifier son solde ou son rôle via l'API REST
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('helios.bypass_profile_guard', true) = '1' THEN
    RETURN NEW;
  END IF;
  IF NOT public.is_admin() THEN
    NEW.balance := OLD.balance;
    NEW.total_invested := OLD.total_invested;
    NEW.total_earned := OLD.total_earned;
    NEW.referral_bonus := OLD.referral_bonus;
    NEW.referral_count := OLD.referral_count;
    NEW.checkin_total := OLD.checkin_total;
    NEW.checkin_days := OLD.checkin_days;
    NEW.last_checkin_date := OLD.last_checkin_date;
    NEW.claimed_missions := OLD.claimed_missions;
    NEW.redeemed_gift_codes := OLD.redeemed_gift_codes;
    NEW.role := OLD.role;
    NEW.referred_by := OLD.referred_by;
    NEW.referral_code := OLD.referral_code;
    NEW.uid := OLD.uid;
    NEW.auth_uid := OLD.auth_uid;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_sensitive_columns();

-- 4. Provisionnement de profil à l'inscription + Arbre de parrainage
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.register_referral_tree(p_invite_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_clean_code text;
  v_sponsor public.profiles%ROWTYPE;
  v_cur_code text;
  v_level integer := 1;
  v_visited text[] := ARRAY[]::text[];
  v_short_name text;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid();
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF COALESCE(v_me.referred_by, '') <> '' THEN
    RETURN;
  END IF;

  v_clean_code := upper(trim(COALESCE(p_invite_code, '')));
  IF v_clean_code = '' THEN
    RETURN;
  END IF;

  IF v_clean_code LIKE 'AM-%' THEN
    v_clean_code := 'HV-' || substr(v_clean_code, 4);
  END IF;

  SELECT * INTO v_sponsor
  FROM public.profiles
  WHERE upper(referral_code) = v_clean_code OR upper(uid) = v_clean_code
  LIMIT 1;

  IF NOT FOUND OR v_sponsor.uid = v_me.uid THEN
    RETURN;
  END IF;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET referred_by = v_sponsor.referral_code,
      updated_at = now()
  WHERE uid = v_me.uid;

  v_visited := array_append(v_visited, v_me.uid);
  v_cur_code := v_sponsor.referral_code;
  v_short_name := regexp_replace(COALESCE(v_me.phone, v_me.display_name), '^\+\d+\s*', '');

  WHILE v_level <= 3 AND COALESCE(v_cur_code, '') <> '' LOOP
    SELECT * INTO v_sponsor
    FROM public.profiles
    WHERE upper(referral_code) = upper(v_cur_code) OR upper(uid) = upper(v_cur_code)
    LIMIT 1;

    EXIT WHEN NOT FOUND OR v_sponsor.uid = ANY(v_visited);
    v_visited := array_append(v_visited, v_sponsor.uid);

    INSERT INTO public.referrals (id, referrer_uid, referred_uid, referred_name, level, commission_earned, status)
    VALUES (
      'ref_' || extract(epoch FROM now())::bigint::text || '_l' || v_level::text || '_' || right(v_me.uid, 4),
      v_sponsor.uid,
      v_me.uid,
      v_short_name,
      v_level,
      0,
      'active'
    )
    ON CONFLICT (referrer_uid, referred_uid) DO NOTHING;

    UPDATE public.profiles
    SET referral_count = (
      SELECT count(*)::integer FROM public.referrals WHERE referrer_uid = v_sponsor.uid
    ),
    updated_at = now()
    WHERE uid = v_sponsor.uid;

    v_cur_code := v_sponsor.referred_by;
    v_level := v_level + 1;
  END LOOP;
END;
$$;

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
    'Inscription HELIOS',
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

-- Trigger automatique à la création d'un compte dans auth.users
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
  v_method text;
  v_ref_code text;
  v_invite text;
  v_is_admin boolean;
BEGIN
  v_digits := regexp_replace(split_part(v_email, '@', 1), '\D', '', 'g');
  v_uid := CASE WHEN v_digits <> '' THEN 'usr_' || v_digits ELSE 'usr_' || replace(left(NEW.id::text, 16), '-', '') END;
  v_phone := COALESCE(NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), ''), CASE WHEN v_digits <> '' THEN '+' || v_digits ELSE v_uid END);
  v_country := COALESCE(NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'country', '')), ''), 'Burkina Faso');
  v_invite := upper(trim(COALESCE(NEW.raw_user_meta_data ->> 'referred_by', '')));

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
    'Inscription HELIOS',
    'completed'
  )
  ON CONFLICT (id) DO NOTHING;

  -- Liaison éventuelle au parrain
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

DROP TRIGGER IF EXISTS on_auth_user_created_helios ON auth.users;
CREATE TRIGGER on_auth_user_created_helios
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_auth_user_created();

-- 5. RPC Métier (Dépôts, Retraits, Achats, Rendements, Pointage, Missions, Cadeaux, Admin)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_deposit(
  p_amount integer,
  p_method text,
  p_phone_or_account text,
  p_instant_credit boolean DEFAULT true
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_settings public.settings%ROWTYPE;
  v_clean_amount integer := round(COALESCE(p_amount, 0));
  v_tx_id text;
  v_status text;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  SELECT * INTO v_settings FROM public.settings WHERE id = 'global';
  IF v_clean_amount < COALESCE(v_settings.min_deposit, 4000) THEN
    RAISE EXCEPTION 'Le montant minimum de recharge est de FCFA %.', COALESCE(v_settings.min_deposit, 4000);
  END IF;

  v_tx_id := 'tx_dep_' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint::text;
  v_status := CASE WHEN p_instant_credit THEN 'completed' ELSE 'pending' END;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    v_tx_id,
    v_me.uid,
    v_me.display_name,
    'deposit',
    v_clean_amount,
    COALESCE(NULLIF(trim(p_method), ''), 'Mobile Money'),
    COALESCE(NULLIF(trim(p_phone_or_account), ''), v_me.phone),
    'DEP-' || right((extract(epoch FROM clock_timestamp()) * 1000)::bigint::text, 6),
    v_status
  );

  IF p_instant_credit THEN
    PERFORM set_config('helios.bypass_profile_guard', '1', true);
    UPDATE public.profiles
    SET balance = balance + v_clean_amount,
        updated_at = now()
    WHERE uid = v_me.uid;
  END IF;

  RETURN v_tx_id;
END;
$$;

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
  v_has_purchased boolean;
  v_has_gifted boolean;
  v_has_referral boolean;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  SELECT * INTO v_settings FROM public.settings WHERE id = 'global';

  IF NOT public.is_admin() THEN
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
    round(v_clean_amount * 0.80),
    p_method,
    p_account,
    'RET-' || right((extract(epoch FROM clock_timestamp()) * 1000)::bigint::text, 6),
    'pending'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.purchase_vip_product(
  p_project_id text,
  p_quantity integer DEFAULT 1
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_unit public.projects%ROWTYPE;
  v_settings public.settings%ROWTYPE;
  v_qty integer := greatest(1, least(20, round(COALESCE(p_quantity, 1))));
  v_total_cost integer;
  v_now_ms bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
  v_sponsor public.profiles%ROWTYPE;
  v_cur_code text;
  v_level integer := 1;
  v_rate numeric;
  v_comm integer;
  v_visited text[] := ARRAY[]::text[];
  i integer;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  SELECT * INTO v_unit FROM public.projects WHERE id = p_project_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unité solaire introuvable.';
  END IF;

  IF v_unit.status <> 'active' THEN
    RAISE EXCEPTION 'Cette unité solaire est actuellement indisponible.';
  END IF;

  SELECT * INTO v_settings FROM public.settings WHERE id = 'global';
  IF COALESCE(v_settings.allow_multiple_same_vip, true) = false THEN
    IF EXISTS (
      SELECT 1 FROM public.investments
      WHERE user_id = v_me.uid AND project_id = v_unit.id AND status = 'active'
    ) THEN
      RAISE EXCEPTION 'Vous possédez déjà un contrat % actif.', v_unit.title;
    END IF;
  END IF;

  v_total_cost := v_unit.min_investment * v_qty;
  IF v_total_cost > v_me.balance THEN
    RAISE EXCEPTION 'Solde disponible insuffisant.';
  END IF;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET balance = balance - v_total_cost,
      total_invested = total_invested + v_total_cost,
      updated_at = now()
  WHERE uid = v_me.uid;

  UPDATE public.projects
  SET raised_amount = raised_amount + v_total_cost,
      investors_count = investors_count + 1,
      updated_at = now()
  WHERE id = v_unit.id;

  FOR i IN 0..(v_qty - 1) LOOP
    INSERT INTO public.investments (
      id, user_id, user_name, project_id, project_title, project_category,
      amount, daily_income, return_rate, expected_profit, duration_days,
      days_credited, total_earned_so_far, purchased_at_ms, status
    )
    VALUES (
      'hv_unit_' || v_now_ms::text || '_' || i::text || '_' || right(v_me.uid, 4),
      v_me.uid,
      v_me.display_name,
      v_unit.id,
      v_unit.title,
      v_unit.category,
      v_unit.min_investment,
      v_unit.daily_income,
      v_unit.return_rate,
      v_unit.daily_income * v_unit.duration_days,
      v_unit.duration_days,
      0,
      0,
      v_now_ms,
      'active'
    );
  END LOOP;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    'tx_buy_' || v_now_ms::text || '_' || right(v_me.uid, 4),
    v_me.uid,
    v_me.display_name,
    'investment',
    v_total_cost,
    'Solde HELIOS',
    v_unit.id,
    'Activation ' || CASE WHEN v_qty > 1 THEN v_qty::text || '× ' ELSE '' END || v_unit.title,
    'completed'
  );

  -- Commissions multi-niveaux (30%, 2%, 1%)
  v_visited := array_append(v_visited, v_me.uid);
  v_cur_code := v_me.referred_by;

  WHILE v_level <= 3 AND COALESCE(v_cur_code, '') <> '' LOOP
    SELECT * INTO v_sponsor
    FROM public.profiles
    WHERE upper(referral_code) = upper(v_cur_code) OR upper(uid) = upper(v_cur_code)
    LIMIT 1
    FOR UPDATE;

    EXIT WHEN NOT FOUND OR v_sponsor.uid = ANY(v_visited);
    v_visited := array_append(v_visited, v_sponsor.uid);

    v_rate := CASE v_level
      WHEN 1 THEN COALESCE(v_settings.referral_rate, 30)::numeric / 100.0
      WHEN 2 THEN 0.02
      ELSE 0.01
    END;
    v_comm := round(v_total_cost * v_rate)::integer;

    IF v_comm > 0 THEN
      UPDATE public.profiles
      SET balance = balance + v_comm,
          referral_bonus = referral_bonus + v_comm,
          updated_at = now()
      WHERE uid = v_sponsor.uid;

      UPDATE public.referrals
      SET commission_earned = commission_earned + v_comm,
          status = 'rewarded',
          updated_at = now()
      WHERE referrer_uid = v_sponsor.uid AND referred_uid = v_me.uid;

      INSERT INTO public.transactions (
        id, user_id, user_name, type, amount, method, phone_or_account, reference, status
      )
      VALUES (
        'tx_comm_' || v_now_ms::text || '_l' || v_level::text || '_' || right(v_sponsor.uid, 4),
        v_sponsor.uid,
        v_sponsor.display_name,
        'referral',
        v_comm,
        'Commission Niveau ' || v_level::text || ' (' || round(v_rate * 100)::integer::text || '%)',
        v_me.phone,
        'Commission sur ' || v_unit.title,
        'completed'
      );
    END IF;

    v_cur_code := v_sponsor.referred_by;
    v_level := v_level + 1;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_daily_payouts()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_inv public.investments%ROWTYPE;
  v_now_ms bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
  v_elapsed_days integer;
  v_delta_days integer;
  v_gain integer;
  v_total_added integer := 0;
  v_next_status text;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  FOR v_inv IN
    SELECT * FROM public.investments WHERE user_id = v_me.uid AND status = 'active' FOR UPDATE
  LOOP
    v_elapsed_days := least(
      v_inv.duration_days,
      greatest(v_inv.days_credited, floor(greatest(0, v_now_ms - v_inv.purchased_at_ms)::numeric / 86400000.0)::integer)
    );
    v_delta_days := greatest(0, v_elapsed_days - v_inv.days_credited);
    v_next_status := CASE WHEN v_elapsed_days >= v_inv.duration_days THEN 'expired' ELSE 'active' END;

    IF v_delta_days > 0 THEN
      v_gain := v_delta_days * v_inv.daily_income;
      v_total_added := v_total_added + v_gain;

      INSERT INTO public.transactions (
        id, user_id, user_name, type, amount, method, phone_or_account, reference, status
      )
      VALUES (
        'tx_yield_' || v_inv.id || '_' || v_elapsed_days::text,
        v_me.uid,
        v_me.display_name,
        'credit',
        v_gain,
        'Rendement solaire quotidien',
        v_inv.project_title,
        'Versement ' || v_delta_days::text || 'j (' || v_elapsed_days::text || '/' || v_inv.duration_days::text || 'j)',
        'completed'
      )
      ON CONFLICT (id) DO NOTHING;

      UPDATE public.investments
      SET days_credited = v_elapsed_days,
          total_earned_so_far = greatest(total_earned_so_far, v_elapsed_days * v_inv.daily_income),
          status = v_next_status,
          updated_at = now()
      WHERE id = v_inv.id;
    ELSIF v_next_status <> v_inv.status THEN
      UPDATE public.investments
      SET status = v_next_status,
          updated_at = now()
      WHERE id = v_inv.id;
    END IF;
  END LOOP;

  IF v_total_added > 0 THEN
    PERFORM set_config('helios.bypass_profile_guard', '1', true);
    UPDATE public.profiles
    SET balance = balance + v_total_added,
        total_earned = total_earned + v_total_added,
        updated_at = now()
    WHERE uid = v_me.uid;
  END IF;

  RETURN v_total_added;
END;
$$;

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

  RETURN jsonb_build_object('reward', v_reward, 'today', v_today, 'timezone', 'Africa/Ouagadougou');
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_gift_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_gift public.gift_codes%ROWTYPE;
  v_clean text := upper(trim(COALESCE(p_code, '')));
  v_min integer;
  v_max integer;
  v_reward integer;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable.';
  END IF;

  SELECT * INTO v_gift FROM public.gift_codes WHERE upper(code) = v_clean FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Code cadeau introuvable ou invalide.';
  END IF;

  IF NOT v_gift.is_active OR v_gift.uses_count >= v_gift.max_uses THEN
    RAISE EXCEPTION 'Ce code cadeau a expiré ou atteint sa limite.';
  END IF;

  IF v_clean = ANY(v_me.redeemed_gift_codes) OR EXISTS (
    SELECT 1 FROM public.gift_code_redemptions WHERE code = v_gift.code AND user_id = v_me.uid
  ) THEN
    RAISE EXCEPTION 'Vous avez déjà utilisé ce code cadeau.';
  END IF;

  v_min := greatest(10, v_gift.min_amount);
  v_max := greatest(v_min, v_gift.max_amount);
  v_reward := v_min + floor(random() * (v_max - v_min + 1))::integer;

  INSERT INTO public.gift_code_redemptions (code, user_id, amount)
  VALUES (v_gift.code, v_me.uid, v_reward);

  UPDATE public.gift_codes
  SET uses_count = uses_count + 1,
      updated_at = now()
  WHERE code = v_gift.code;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET balance = balance + v_reward,
      redeemed_gift_codes = array_append(redeemed_gift_codes, v_clean),
      updated_at = now()
  WHERE uid = v_me.uid;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    'tx_code_' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint::text || '_' || right(v_me.uid, 4),
    v_me.uid,
    v_me.display_name,
    'gift',
    v_reward,
    'Code cadeau',
    v_clean,
    'Code ' || v_clean,
    'completed'
  );

  RETURN jsonb_build_object('code', v_clean, 'amount', v_reward);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_mission_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me public.profiles%ROWTYPE;
  v_lv1_investors integer := 0;
BEGIN
  SELECT * INTO v_me FROM public.profiles WHERE auth_uid = auth.uid();
  IF NOT FOUND THEN
    RETURN jsonb_build_object('level1_investors', 0, 'claimed_missions', ARRAY[]::text[]);
  END IF;

  SELECT count(*)::integer INTO v_lv1_investors
  FROM public.referrals r
  JOIN public.profiles p ON p.uid = r.referred_uid
  WHERE r.referrer_uid = v_me.uid
    AND r.level = 1
    AND (r.status = 'rewarded' OR r.commission_earned > 0 OR p.total_invested > 0);

  RETURN jsonb_build_object(
    'level1_investors', v_lv1_investors,
    'claimed_missions', COALESCE(v_me.claimed_missions, ARRAY[]::text[])
  );
END;
$$;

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

-- RPCs d'administration
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_process_transaction(
  p_tx_id text,
  p_next_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.transactions%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à l''administrateur.';
  END IF;

  IF p_next_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Statut invalide.';
  END IF;

  SELECT * INTO v_tx FROM public.transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction introuvable.';
  END IF;

  IF v_tx.status <> 'pending' THEN
    RETURN;
  END IF;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  IF v_tx.type = 'deposit' AND p_next_status = 'approved' THEN
    UPDATE public.profiles SET balance = balance + v_tx.amount, updated_at = now() WHERE uid = v_tx.user_id;
  ELSIF v_tx.type = 'withdrawal' AND p_next_status = 'rejected' THEN
    UPDATE public.profiles SET balance = balance + v_tx.amount, updated_at = now() WHERE uid = v_tx.user_id;
  END IF;

  UPDATE public.transactions
  SET status = p_next_status,
      updated_at = now()
  WHERE id = v_tx.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_balance(
  p_target_uid text,
  p_delta integer,
  p_reason text DEFAULT 'Ajustement administratif'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target public.profiles%ROWTYPE;
  v_rounded integer := round(COALESCE(p_delta, 0));
  v_next_balance integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à l''administrateur.';
  END IF;

  IF v_rounded = 0 THEN
    RAISE EXCEPTION 'Montant invalide.';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE uid = p_target_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Utilisateur introuvable.';
  END IF;

  v_next_balance := greatest(0, v_target.balance + v_rounded);

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET balance = v_next_balance,
      updated_at = now()
  WHERE uid = v_target.uid;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    'tx_adm_' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint::text || '_' || right(v_target.uid, 4),
    v_target.uid,
    v_target.display_name,
    'credit',
    abs(v_rounded),
    CASE WHEN v_rounded < 0 THEN 'Ajustement Administrateur' ELSE 'Crédit Administrateur' END,
    COALESCE(NULLIF(v_target.referral_code, ''), v_target.phone),
    COALESCE(NULLIF(trim(p_reason), ''), 'Ajustement administratif'),
    'completed'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_gift_product(
  p_target_uid text,
  p_project_id text,
  p_quantity integer DEFAULT 1,
  p_reason text DEFAULT 'Unité offerte par administration'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target public.profiles%ROWTYPE;
  v_unit public.projects%ROWTYPE;
  v_qty integer := greatest(1, least(20, round(COALESCE(p_quantity, 1))));
  v_now_ms bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
  v_total_val integer;
  i integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à l''administrateur.';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE uid = p_target_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Utilisateur introuvable.';
  END IF;

  SELECT * INTO v_unit FROM public.projects WHERE id = p_project_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unité solaire introuvable.';
  END IF;

  v_total_val := v_unit.min_investment * v_qty;

  PERFORM set_config('helios.bypass_profile_guard', '1', true);

  UPDATE public.profiles
  SET total_invested = total_invested + v_total_val,
      updated_at = now()
  WHERE uid = v_target.uid;

  FOR i IN 0..(v_qty - 1) LOOP
    INSERT INTO public.investments (
      id, user_id, user_name, project_id, project_title, project_category,
      amount, daily_income, return_rate, expected_profit, duration_days,
      days_credited, total_earned_so_far, purchased_at_ms, status
    )
    VALUES (
      'hv_gift_' || v_now_ms::text || '_' || i::text || '_' || right(v_target.uid, 4),
      v_target.uid,
      v_target.display_name,
      v_unit.id,
      v_unit.title,
      v_unit.category,
      v_unit.min_investment,
      v_unit.daily_income,
      v_unit.return_rate,
      v_unit.daily_income * v_unit.duration_days,
      v_unit.duration_days,
      0,
      0,
      v_now_ms,
      'active'
    );
  END LOOP;

  INSERT INTO public.transactions (
    id, user_id, user_name, type, amount, method, phone_or_account, reference, status
  )
  VALUES (
    'tx_gift_' || v_now_ms::text || '_' || right(v_target.uid, 4),
    v_target.uid,
    v_target.display_name,
    'gift',
    v_total_val,
    'Cadeau Administrateur',
    COALESCE(NULLIF(v_target.referral_code, ''), v_target.phone),
    COALESCE(NULLIF(trim(p_reason), ''), 'Unité offerte par administration') || ' · ' || CASE WHEN v_qty > 1 THEN v_qty::text || '× ' ELSE '' END || v_unit.title,
    'completed'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_upsert_gift_code(
  p_code text,
  p_min_amount integer DEFAULT 10,
  p_max_amount integer DEFAULT 100,
  p_max_uses integer DEFAULT 1000,
  p_is_active boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := upper(regexp_replace(trim(COALESCE(p_code, '')), '[^A-Z0-9_-]', '', 'g'));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à l''administrateur.';
  END IF;

  IF length(v_clean) < 3 THEN
    RAISE EXCEPTION 'Le code cadeau doit contenir au moins 3 caractères.';
  END IF;

  INSERT INTO public.gift_codes (code, min_amount, max_amount, max_uses, is_active, updated_at)
  VALUES (
    v_clean,
    greatest(10, least(100, round(COALESCE(p_min_amount, 10)))),
    greatest(10, least(100, round(COALESCE(p_max_amount, 100)))),
    greatest(1, round(COALESCE(p_max_uses, 1000))),
    COALESCE(p_is_active, true),
    now()
  )
  ON CONFLICT (code) DO UPDATE
  SET min_amount = EXCLUDED.min_amount,
      max_amount = EXCLUDED.max_amount,
      max_uses = EXCLUDED.max_uses,
      is_active = EXCLUDED.is_active,
      updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_investment_status(
  p_investment_id text,
  p_next_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.investments%ROWTYPE;
  v_now_ms bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
  v_next text := lower(trim(COALESCE(p_next_status, '')));
  v_pause_ms bigint := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé à l''administrateur.';
  END IF;

  IF v_next NOT IN ('active', 'suspended') THEN
    RAISE EXCEPTION 'Statut invalide (valeurs autorisées : active, suspended).';
  END IF;

  SELECT * INTO v_inv
  FROM public.investments
  WHERE id = p_investment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Investissement introuvable.';
  END IF;

  IF v_inv.status = 'expired' THEN
    RAISE EXCEPTION 'Un investissement déjà terminé ne peut pas être suspendu ou réactivé.';
  END IF;

  IF v_next = 'suspended' THEN
    IF v_inv.status = 'suspended' THEN
      RETURN;
    END IF;

    UPDATE public.investments
    SET status = 'suspended',
        suspended_at_ms = v_now_ms,
        updated_at = now()
    WHERE id = v_inv.id;
  ELSE
    IF v_inv.status = 'active' THEN
      RETURN;
    END IF;

    IF v_inv.suspended_at_ms IS NOT NULL AND v_now_ms > v_inv.suspended_at_ms THEN
      v_pause_ms := v_now_ms - v_inv.suspended_at_ms;
    END IF;

    UPDATE public.investments
    SET status = 'active',
        purchased_at_ms = v_inv.purchased_at_ms + v_pause_ms,
        suspended_at_ms = NULL,
        updated_at = now()
    WHERE id = v_inv.id;
  END IF;
END;
$$;

-- 6. Row Level Security (RLS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_code_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
CREATE POLICY profiles_select_own_or_admin ON public.profiles
  FOR SELECT USING (auth_uid = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT WITH CHECK (auth_uid = auth.uid() AND role = 'user');

DROP POLICY IF EXISTS profiles_update_own_or_admin ON public.profiles;
CREATE POLICY profiles_update_own_or_admin ON public.profiles
  FOR UPDATE USING (auth_uid = auth.uid() OR public.is_admin())
  WITH CHECK (auth_uid = auth.uid() OR public.is_admin());

-- Projects & Settings (lecture publique, écriture admin)
DROP POLICY IF EXISTS projects_public_read ON public.projects;
CREATE POLICY projects_public_read ON public.projects
  FOR SELECT USING (true);

DROP POLICY IF EXISTS projects_admin_write ON public.projects;
CREATE POLICY projects_admin_write ON public.projects
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS settings_public_read ON public.settings;
CREATE POLICY settings_public_read ON public.settings
  FOR SELECT USING (true);

DROP POLICY IF EXISTS settings_admin_write ON public.settings;
CREATE POLICY settings_admin_write ON public.settings
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Investments, Transactions, Referrals (lecture propriétaire ou admin)
DROP POLICY IF EXISTS investments_select_own_or_admin ON public.investments;
CREATE POLICY investments_select_own_or_admin ON public.investments
  FOR SELECT USING (user_id = public.my_profile_uid() OR public.is_admin());

DROP POLICY IF EXISTS investments_admin_update ON public.investments;
CREATE POLICY investments_admin_update ON public.investments
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS transactions_select_own_or_admin ON public.transactions;
CREATE POLICY transactions_select_own_or_admin ON public.transactions
  FOR SELECT USING (user_id = public.my_profile_uid() OR public.is_admin());

DROP POLICY IF EXISTS referrals_select_own_or_admin ON public.referrals;
CREATE POLICY referrals_select_own_or_admin ON public.referrals
  FOR SELECT USING (referrer_uid = public.my_profile_uid() OR referred_uid = public.my_profile_uid() OR public.is_admin());

-- Gift codes (admin uniquement; les membres passent par redeem_gift_code)
DROP POLICY IF EXISTS gift_codes_admin_all ON public.gift_codes;
CREATE POLICY gift_codes_admin_all ON public.gift_codes
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS gift_redemptions_own_or_admin ON public.gift_code_redemptions;
CREATE POLICY gift_redemptions_own_or_admin ON public.gift_code_redemptions
  FOR SELECT USING (user_id = public.my_profile_uid() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.verify_admin_bootstrap(p_password text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT encode(digest('hv_admin:' || COALESCE(p_password, ''), 'sha256'), 'hex') = 'fec6a7fcab340d976bc9c32c4141bb1e0dc1f22db063e0a1355d2c638079d8de';
$$;

-- Droits d'exécution des RPC
GRANT EXECUTE ON FUNCTION public.verify_admin_bootstrap(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_user_profile(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_referral_tree(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_deposit(integer, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(integer, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_vip_product(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_daily_payouts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_checkin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_gift_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_mission_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_referral_mission(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_process_transaction(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_balance(text, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_gift_product(text, text, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_gift_code(text, integer, integer, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_investment_status(text, text) TO authenticated;
