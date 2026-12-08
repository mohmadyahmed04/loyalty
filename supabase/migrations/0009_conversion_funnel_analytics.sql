-- ============================================================================
-- Migration 0009: First-Party Conversion Funnel Analytics (Privacy-Conscious)
-- Tracks anonymous funnel stages + UTM attribution without storing PII or
-- payment receipts. Computes real conversion metrics for Super Admin.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.funnel_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name text NOT NULL CHECK (event_name IN (
    'landing_page_viewed',
    'hero_cta_clicked',
    'demo_started',
    'demo_completed',
    'card_design_started',
    'card_design_completed',
    'pricing_viewed',
    'checkout_started',
    'merchant_application_submitted',
    'payment_instructions_viewed',
    'receipt_submitted',
    'payment_approved',
    'merchant_activated',
    'loyalty_program_published',
    'first_customer_registered'
  )),
  anonymous_session_id text NOT NULL CHECK (length(trim(anonymous_session_id)) BETWEEN 8 AND 128),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  application_id uuid REFERENCES public.merchant_applications(id) ON DELETE SET NULL,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  referrer text,
  page_path text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_funnel_events_name_created
  ON public.funnel_events (event_name, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_funnel_events_session_created
  ON public.funnel_events (anonymous_session_id, created_at DESC);

ALTER TABLE public.funnel_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "funnel_events_select_admin" ON public.funnel_events;
CREATE POLICY "funnel_events_select_admin"
  ON public.funnel_events
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());

REVOKE INSERT, UPDATE, DELETE ON public.funnel_events FROM anon, authenticated;

-- Super Admin Conversion Funnel RPC (real DB metrics over measurement window)
CREATE OR REPLACE FUNCTION public.admin_get_conversion_funnel(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_days integer := GREATEST(1, LEAST(COALESCE(p_days, 30), 365));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_unique_visitors bigint;
  v_hero_cta bigint;
  v_demo_started bigint;
  v_demo_completed bigint;
  v_design_started bigint;
  v_design_completed bigint;
  v_pricing_viewed bigint;
  v_checkout_started bigint;
  v_apps_submitted bigint;
  v_receipts_submitted bigint;
  v_payments_approved bigint;
  v_merchants_activated bigint;
  v_programs_published bigint;
  v_first_customers bigint;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  SELECT count(DISTINCT anonymous_session_id) INTO v_unique_visitors
  FROM public.funnel_events
  WHERE created_at >= v_since;

  SELECT count(DISTINCT anonymous_session_id) INTO v_hero_cta
  FROM public.funnel_events WHERE created_at >= v_since AND event_name = 'hero_cta_clicked';

  SELECT count(DISTINCT anonymous_session_id) INTO v_demo_started
  FROM public.funnel_events WHERE created_at >= v_since AND event_name = 'demo_started';

  SELECT count(DISTINCT anonymous_session_id) INTO v_demo_completed
  FROM public.funnel_events WHERE created_at >= v_since AND event_name = 'demo_completed';

  SELECT count(DISTINCT anonymous_session_id) INTO v_design_started
  FROM public.funnel_events WHERE created_at >= v_since AND event_name = 'card_design_started';

  SELECT count(DISTINCT anonymous_session_id) INTO v_design_completed
  FROM public.funnel_events WHERE created_at >= v_since AND event_name = 'card_design_completed';

  SELECT count(DISTINCT anonymous_session_id) INTO v_pricing_viewed
  FROM public.funnel_events WHERE created_at >= v_since AND event_name = 'pricing_viewed';

  SELECT count(DISTINCT anonymous_session_id) INTO v_checkout_started
  FROM public.funnel_events WHERE created_at >= v_since AND event_name = 'checkout_started';

  SELECT count(*) INTO v_apps_submitted
  FROM public.merchant_applications WHERE created_at >= v_since;

  SELECT count(*) INTO v_receipts_submitted
  FROM public.payment_requests WHERE created_at >= v_since;

  SELECT count(*) INTO v_payments_approved
  FROM public.payments WHERE paid_at >= v_since;

  SELECT count(*) INTO v_merchants_activated
  FROM public.organizations WHERE deleted_at IS NULL AND created_at >= v_since;

  SELECT count(*) INTO v_programs_published
  FROM public.loyalty_programs WHERE deleted_at IS NULL AND status = 'PUBLISHED' AND created_at >= v_since;

  SELECT count(DISTINCT organization_id) INTO v_first_customers
  FROM public.loyalty_accounts WHERE created_at >= v_since;

  RETURN jsonb_build_object(
    'window_days', v_days,
    'unique_visitors', v_unique_visitors,
    'hero_cta_clicks', v_hero_cta,
    'demo_started', v_demo_started,
    'demo_completed', v_demo_completed,
    'demo_completion_rate', CASE WHEN v_demo_started > 0 THEN ROUND((v_demo_completed::numeric / v_demo_started) * 100, 1) ELSE 0 END,
    'card_design_started', v_design_started,
    'card_design_completed', v_design_completed,
    'card_design_completion_rate', CASE WHEN v_design_started > 0 THEN ROUND((v_design_completed::numeric / v_design_started) * 100, 1) ELSE 0 END,
    'pricing_viewed', v_pricing_viewed,
    'checkout_started', v_checkout_started,
    'checkout_initiation_rate', CASE WHEN v_unique_visitors > 0 THEN ROUND((v_checkout_started::numeric / v_unique_visitors) * 100, 1) ELSE 0 END,
    'merchant_applications_submitted', v_apps_submitted,
    'receipts_submitted', v_receipts_submitted,
    'receipt_submission_rate', CASE WHEN v_apps_submitted > 0 THEN ROUND((v_receipts_submitted::numeric / v_apps_submitted) * 100, 1) ELSE 0 END,
    'payments_approved', v_payments_approved,
    'payment_approval_rate', CASE WHEN v_receipts_submitted > 0 THEN ROUND((v_payments_approved::numeric / v_receipts_submitted) * 100, 1) ELSE 0 END,
    'merchants_activated', v_merchants_activated,
    'merchant_activation_rate', CASE WHEN v_payments_approved > 0 THEN ROUND((v_merchants_activated::numeric / v_payments_approved) * 100, 1) ELSE 0 END,
    'programs_published', v_programs_published,
    'first_program_publication_rate', CASE WHEN v_merchants_activated > 0 THEN ROUND((v_programs_published::numeric / v_merchants_activated) * 100, 1) ELSE 0 END,
    'first_customers_registered', v_first_customers,
    'visitor_to_paid_merchant_rate', CASE WHEN v_unique_visitors > 0 THEN ROUND((v_payments_approved::numeric / v_unique_visitors) * 100, 2) ELSE 0 END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_conversion_funnel(integer) TO authenticated;
