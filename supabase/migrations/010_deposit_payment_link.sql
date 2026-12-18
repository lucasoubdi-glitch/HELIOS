-- ============================================================================
-- HELIOS — Liens de paiement configurés pour les dépôts :
-- Chaîne 1 (Autres pays) : https://link.alphapay.me/axrzxnml51i
-- Chaîne 2 (Sénégal Wave) : https://payliv.shop/pay/plv_rkermm7f
-- ============================================================================

ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS deposit_payment_url text NOT NULL DEFAULT 'https://link.alphapay.me/axrzxnml51i',
  ADD COLUMN IF NOT EXISTS senegal_deposit_payment_url text NOT NULL DEFAULT 'https://payliv.shop/pay/plv_rkermm7f';

UPDATE public.settings
SET deposit_payment_url = 'https://link.alphapay.me/axrzxnml51i',
    senegal_deposit_payment_url = 'https://payliv.shop/pay/plv_rkermm7f',
    updated_at = now()
WHERE id = 'global';
