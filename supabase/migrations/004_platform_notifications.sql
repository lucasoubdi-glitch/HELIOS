-- ============================================================================
-- HELIOS VOLTA — Migration 004 : Système de fenêtres de notification
-- À exécuter dans Supabase SQL Editor après 001_helios_volta_schema.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.platform_notifications (
  id text PRIMARY KEY,
  header_title text NOT NULL DEFAULT 'Notification',
  welcome_title text NOT NULL DEFAULT 'Bienvenue sur HELIOS VOLTA !',
  content text NOT NULL,
  telegram_url text NOT NULL DEFAULT 'https://t.me/HELLIOSVOLTRA',
  telegram_button_text text NOT NULL DEFAULT 'Rejoindre le groupe Telegram',
  ok_button_text text NOT NULL DEFAULT 'OK',
  is_active boolean NOT NULL DEFAULT true,
  target_mode text NOT NULL DEFAULT 'all' CHECK (target_mode IN ('all', 'selected')),
  target_user_uids text[] NOT NULL DEFAULT '{}',
  display_frequency text NOT NULL DEFAULT 'once' CHECK (display_frequency IN ('once', 'every_login')),
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notification_dismissals (
  id text PRIMARY KEY,
  notification_id text NOT NULL REFERENCES public.platform_notifications(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.profiles(uid) ON DELETE CASCADE,
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (notification_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_platform_notifications_active_pub
  ON public.platform_notifications(is_active, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_notification_dismissals_user
  ON public.notification_dismissals(user_id, notification_id);

-- Notification officielle initiale HELIOS VOLTA
INSERT INTO public.platform_notifications (
  id,
  header_title,
  welcome_title,
  content,
  telegram_url,
  telegram_button_text,
  ok_button_text,
  is_active,
  target_mode,
  target_user_uids,
  display_frequency
)
VALUES (
  'notif_helios_welcome_v1',
  'Notification',
  'Bienvenue sur HELIOS VOLTA !',
  E'Bienvenue dans votre espace HELIOS VOLTA.\n\nDécouvrez nos unités solaires et profitez des fonctionnalités disponibles sur notre plateforme.\n\n- Activation et gestion des unités solaires.\n- Consultation des revenus et historiques.\n- Pointage quotidien.\n- Programme de parrainage et commissions selon les conditions applicables.\n- Dépôts et demandes de retrait.',
  'https://t.me/HELLIOSVOLTRA',
  'Rejoindre le groupe Telegram',
  'OK',
  true,
  'all',
  '{}',
  'once'
)
ON CONFLICT (id) DO NOTHING;

-- Sécurité Row Level Security (RLS)
ALTER TABLE public.platform_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_dismissals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_notifications_select ON public.platform_notifications;
CREATE POLICY platform_notifications_select ON public.platform_notifications
  FOR SELECT USING (
    public.is_admin()
    OR (
      auth.uid() IS NOT NULL
      AND is_active = true
      AND (
        target_mode = 'all'
        OR public.my_profile_uid() = ANY(target_user_uids)
      )
    )
  );

DROP POLICY IF EXISTS platform_notifications_admin_write ON public.platform_notifications;
CREATE POLICY platform_notifications_admin_write ON public.platform_notifications
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS notification_dismissals_own ON public.notification_dismissals;
CREATE POLICY notification_dismissals_own ON public.notification_dismissals
  FOR ALL USING (user_id = public.my_profile_uid() OR public.is_admin())
  WITH CHECK (user_id = public.my_profile_uid() OR public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_notifications TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_dismissals TO authenticated, service_role;

