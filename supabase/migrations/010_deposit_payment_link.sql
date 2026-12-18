-- ============================================================================
-- HELIOS — Lien de paiement configuré pour les dépôts (AlphaPay)
-- ============================================================================

ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS deposit_payment_url text NOT NULL DEFAULT 'https://link.alphapay.me/axrzxnml51i';

UPDATE public.settings
SET deposit_payment_url = 'https://link.alphapay.me/axrzxnml51i',
    updated_at = now()
WHERE id = 'global';
