-- ============================================================================
-- Migration 0016: Dynamic Pricing, Plan Versioning & Entitlements
-- Reversible, non-destructive migration preserving all existing Starter
-- subscriptions, historical payments, and customer records.
-- ============================================================================

-- 1. Extend public.plans with status (DRAFT | PUBLISHED | ARCHIVED), version, flags & limits
ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  ADD COLUMN IF NOT EXISTS version_number integer NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  ADD COLUMN IF NOT EXISTS feature_flags jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS service_limits jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Backfill existing plans safely
UPDATE public.plans
SET
  status = 'PUBLISHED',
  feature_flags = jsonb_build_object(
    'customer_database', true,
    'csv_export', true,
    'basic_analytics', true,
    'recall_advisor', false,
    'recall_insights', false,
    'partner_coaching', false
  )
WHERE code = 'starter';

UPDATE public.plans
SET
  status = 'ARCHIVED',
  is_active = false,
  is_public = false
WHERE code = 'starter_trial';

-- Seed Growth (500 EGP, DRAFT) & Partner (900 EGP, DRAFT) — NOT publicly sold yet
INSERT INTO public.plans (
  code, name, name_ar, description, description_ar,
  price_egp, currency, billing_period_months, max_loyalty_programs, max_branches,
  features, features_ar, is_active, is_public, sort_order, status, version_number,
  feature_flags, service_limits
)
VALUES
  (
    'growth',
    'Recall Growth',
    'ريـكول النمو (Growth)',
    'Understand your customers, optimize repeat visits, and simulate reward profitability.',
    'افهم عملاءك واعرف إزاي تحسن فرص رجوعهم.',
    500.00,
    'EGP',
    1,
    1,
    1,
    '[
      "Everything in Starter",
      "Recall Advisor (Strategy & Reward Economics)",
      "ROI & Break-Even Simulator",
      "Recall Insights (Mature Cohorts & Action Center)",
      "Monthly Value Report"
    ]'::jsonb,
    '[
      "كل مميزات باقة Starter",
      "مستشار الولاء Recall Advisor وحاسبة اقتصاديات المكافأة",
      "محاكي العائد ونقطة التعادل",
      "تحليلات Recall Insights والأفواج الناضجة ومركز الإجراءات",
      "تقرير القيمة الشهري القابل للطباعة والتحميل"
    ]'::jsonb,
    false,
    false,
    2,
    'DRAFT',
    1,
    '{
      "customer_database": true,
      "csv_export": true,
      "basic_analytics": true,
      "recall_advisor": true,
      "recall_insights": true,
      "partner_coaching": false
    }'::jsonb,
    '{"monthly_strategy_sessions": 0, "staff_training_sessions": 0}'::jsonb
  ),
  (
    'partner',
    'Recall Partner',
    'ريـكول الشريك (Partner)',
    'Software combined with bounded monthly human strategy and staff training.',
    'مش بس منصة ولاء، شريك يساعدك تطور علاقتك بعملائك.',
    900.00,
    'EGP',
    1,
    1,
    1,
    '[
      "Everything in Growth",
      "1 monthly strategy session (up to 30 min)",
      "Monthly loyalty program review",
      "1 initial staff training session (up to 20 min)",
      "Priority support during business hours"
    ]'::jsonb,
    '[
      "كل مميزات باقة Growth",
      "جلسة استراتيجية شهرية (حتى ٣٠ دقيقة)",
      "مراجعة شهرية لأداء برنامج الولاء",
      "جلسة تدريب أولية للموظفين (حتى ٢٠ دقيقة)",
      "أولوية الدعم الفني خلال ساعات العمل الرسمية"
    ]'::jsonb,
    false,
    false,
    3,
    'DRAFT',
    1,
    '{
      "customer_database": true,
      "csv_export": true,
      "basic_analytics": true,
      "recall_advisor": true,
      "recall_insights": true,
      "partner_coaching": true
    }'::jsonb,
    '{"monthly_strategy_sessions": 1, "strategy_session_minutes": 30, "staff_training_sessions": 1, "staff_training_minutes": 20}'::jsonb
  )
ON CONFLICT (code) DO NOTHING;

-- 2. Immutable Plan Versions Snapshot Table
CREATE TABLE IF NOT EXISTS public.plan_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  version_number integer NOT NULL CHECK (version_number >= 1),
  price_egp numeric(10, 2) NOT NULL CHECK (price_egp >= 0),
  currency text NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD')),
  billing_period_months integer NOT NULL DEFAULT 1,
  max_loyalty_programs integer NOT NULL DEFAULT 1,
  max_branches integer NOT NULL DEFAULT 1,
  feature_flags jsonb NOT NULL DEFAULT '{}'::jsonb,
  service_limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, version_number)
);

CREATE TRIGGER trg_plan_versions_immutable
  BEFORE UPDATE OR DELETE ON public.plan_versions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

ALTER TABLE public.plan_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_versions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plan_versions_select_authenticated ON public.plan_versions;
CREATE POLICY plan_versions_select_authenticated
  ON public.plan_versions
  FOR SELECT
  TO authenticated
  USING (true);

REVOKE INSERT, UPDATE, DELETE ON public.plan_versions FROM anon, authenticated;

-- Backfill initial v1 plan_versions for existing plans
INSERT INTO public.plan_versions (
  plan_id, version_number, price_egp, currency, billing_period_months,
  max_loyalty_programs, max_branches, feature_flags, service_limits
)
SELECT
  id, version_number, price_egp, currency, billing_period_months,
  max_loyalty_programs, max_branches, feature_flags, service_limits
FROM public.plans
ON CONFLICT (plan_id, version_number) DO NOTHING;

-- 3. Extend subscriptions with agreed price snapshot & next-renewal scheduled plan
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS plan_version_id uuid REFERENCES public.plan_versions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS agreed_price_egp numeric(10, 2),
  ADD COLUMN IF NOT EXISTS scheduled_next_plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS scheduled_next_plan_version_id uuid REFERENCES public.plan_versions(id) ON DELETE SET NULL;

-- Backfill existing subscriptions non-destructively
UPDATE public.subscriptions s
SET
  plan_version_id = pv.id,
  agreed_price_egp = COALESCE(s.agreed_price_egp, pv.price_egp)
FROM public.plan_versions pv
WHERE pv.plan_id = s.plan_id
  AND pv.version_number = 1
  AND s.plan_version_id IS NULL;

-- 4. Audited Subscription Change Requests (Next-Renewal Default)
CREATE TABLE IF NOT EXISTS public.subscription_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  from_plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  to_plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  to_plan_version_id uuid REFERENCES public.plan_versions(id) ON DELETE SET NULL,
  change_type text NOT NULL CHECK (change_type IN ('UPGRADE', 'DOWNGRADE')),
  effective_mode text NOT NULL DEFAULT 'NEXT_RENEWAL' CHECK (effective_mode IN ('NEXT_RENEWAL', 'IMMEDIATE_ADMIN')),
  expected_amount_egp numeric(10, 2) NOT NULL CHECK (expected_amount_egp >= 0),
  payment_request_id uuid REFERENCES public.payment_requests(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (status IN (
    'PENDING_PAYMENT',
    'SCHEDULED',
    'APPLIED',
    'CANCELLED'
  )),
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  effective_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_change_req_org
  ON public.subscription_change_requests (organization_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_sub_change_req_updated_at ON public.subscription_change_requests;
CREATE TRIGGER trg_sub_change_req_updated_at
  BEFORE UPDATE ON public.subscription_change_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.subscription_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_change_requests FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sub_change_req_select_owner_or_admin ON public.subscription_change_requests;
CREATE POLICY sub_change_req_select_owner_or_admin
  ON public.subscription_change_requests
  FOR SELECT
  TO authenticated
  USING (
    public.is_org_owner(organization_id)
    OR public.is_platform_admin()
  );

REVOKE INSERT, UPDATE, DELETE ON public.subscription_change_requests FROM anon, authenticated;

-- 5. Admin Publish / Archive Plan RPCs
CREATE OR REPLACE FUNCTION public.admin_publish_plan(p_plan_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_plan public.plans%ROWTYPE;
  v_new_ver integer;
  v_ver_id uuid;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLAN_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  v_new_ver := v_plan.version_number + CASE WHEN v_plan.status = 'PUBLISHED' THEN 1 ELSE 0 END;

  UPDATE public.plans
  SET
    status = 'PUBLISHED',
    is_active = true,
    is_public = true,
    version_number = v_new_ver,
    updated_at = now()
  WHERE id = p_plan_id;

  INSERT INTO public.plan_versions (
    plan_id, version_number, price_egp, currency, billing_period_months,
    max_loyalty_programs, max_branches, feature_flags, service_limits, published_by
  )
  VALUES (
    v_plan.id, v_new_ver, v_plan.price_egp, v_plan.currency, v_plan.billing_period_months,
    v_plan.max_loyalty_programs, v_plan.max_branches, v_plan.feature_flags, v_plan.service_limits, v_uid
  )
  ON CONFLICT (plan_id, version_number) DO NOTHING
  RETURNING id INTO v_ver_id;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_uid, 'PLATFORM_ADMIN', 'ADMIN_PUBLISHED_PLAN', 'plan', p_plan_id,
    jsonb_build_object('code', v_plan.code, 'version_number', v_new_ver, 'price_egp', v_plan.price_egp)
  );

  RETURN jsonb_build_object('plan_id', p_plan_id, 'version_number', v_new_ver, 'status', 'PUBLISHED');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_archive_plan(p_plan_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  UPDATE public.plans
  SET status = 'ARCHIVED', is_active = false, is_public = false, updated_at = now()
  WHERE id = p_plan_id;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (v_uid, 'PLATFORM_ADMIN', 'ADMIN_ARCHIVED_PLAN', 'plan', p_plan_id, '{}'::jsonb);

  RETURN jsonb_build_object('plan_id', p_plan_id, 'status', 'ARCHIVED');
END;
$$;
