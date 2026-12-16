-- ============================================================================
-- HELIOS VOLTA — Migration 005 : Ajout des unités solaires européennes 6, 7 et 8
-- À exécuter dans Supabase SQL Editor après 001_helios_volta_schema.sql
-- ============================================================================

INSERT INTO public.projects (
  id,
  title,
  category,
  description,
  location,
  image_url,
  return_rate,
  duration_days,
  min_investment,
  daily_income,
  target_amount,
  raised_amount,
  investors_count,
  status,
  visibility
)
VALUES
  (
    'vip_6',
    'Unité 6 · Helios Titan 50 kWh',
    'Tour LFP Industrielle · 50 kWh · Norme VDE & CE',
    'Tour modulaire d’ingénierie germano-suisse en aluminium anodisé vert forêt et cuivre satiné, dotée d’un pilotage thermique actif et d’une télémétrie continue ISO 27001. Génère FCFA 20,000 par jour pendant 90 jours.',
    'Ingénierie Hambourg & Zurich · Standard VDE',
    '/src/assets/images/helios_3d_titan_6_1797358229464.jpg',
    900,
    90,
    200000,
    20000,
    250000000,
    85000000,
    42,
    'active',
    'public'
  ),
  (
    'vip_7',
    'Unité 7 · Helios Horizon 120 kWh',
    'Station Hybride Double Flux · 120 kWh · Certifié TÜV',
    'Architecture photovoltaïque européenne à double voilure monocristalline et châssis en alliage brossé haute dissipation thermique pour sites stratégiques. Génère FCFA 35,000 par jour pendant 90 jours.',
    'Pôles Stuttgart & Milan · Certification TÜV',
    '/src/assets/images/helios_3d_horizon_7_1797358230262.jpg',
    900,
    90,
    350000,
    35000,
    400000000,
    120000000,
    24,
    'active',
    'public'
  ),
  (
    'vip_8',
    'Unité 8 · Helios Apex Megawatt',
    'Centrale Autonome · 250 kWh · Standard EN 50549',
    'Station solaire européenne de référence en titane brossé et verre trempé antireflet avec supervision réseau intelligente et gestion multi-onduleurs continue. Génère FCFA 60,000 par jour pendant 90 jours.',
    'Centrales Munich, Zurich & Rotterdam · Norme UE',
    '/src/assets/images/helios_3d_apex_8_1797358230648.jpg',
    900,
    90,
    600000,
    60000,
    750000000,
    180000000,
    12,
    'active',
    'public'
  )
ON CONFLICT (id) DO UPDATE
SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  description = EXCLUDED.description,
  location = EXCLUDED.location,
  image_url = EXCLUDED.image_url,
  updated_at = now();
