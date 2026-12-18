-- ============================================================================
-- HELIOS — Suspension et réactivation des investissements par l'administrateur
-- ============================================================================

-- 1. Ajouter la colonne suspended_at_ms sur public.investments
ALTER TABLE public.investments
  ADD COLUMN IF NOT EXISTS suspended_at_ms bigint;

-- 2. Mettre à jour la contrainte CHECK sur investments.status pour inclure 'suspended'
DO $$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'investments'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.investments DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;
END $$;

ALTER TABLE public.investments
  ADD CONSTRAINT investments_status_check
  CHECK (status IN ('active', 'suspended', 'expired'));

-- 3. Politique RLS permettant à l'administrateur de mettre à jour les investissements
DROP POLICY IF EXISTS investments_admin_update ON public.investments;
CREATE POLICY investments_admin_update ON public.investments
  FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. RPC sécurisé pour suspendre ou réactiver un investissement en cours
-- Lors d'une réactivation, la durée de pause est ajoutée à purchased_at_ms afin
-- de ne pas créditer ni décompter les jours pendant lesquels l'unité était suspendue.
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

GRANT EXECUTE ON FUNCTION public.admin_set_investment_status(text, text) TO authenticated;
