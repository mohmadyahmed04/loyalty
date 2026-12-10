-- ============================================================================
-- Migration 0015: Subscription Renewal, Churn Reason & Win-Back Engine
-- Adds churn_records (12-reason taxonomy, optional merchant exit feedback)
-- and winback_attempts (Admin-only structured recovery tracking).
-- Preserves all existing billing, payment immutability, and RLS rules.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.churn_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  churn_type text NOT NULL CHECK (churn_type IN ('EXPIRED', 'CANCELLED', 'SUSPENDED')),
  reason_code text NOT NULL DEFAULT 'UNKNOWN' CHECK (reason_code IN (
    'PRICE',
    'INSUFFICIENT_VALUE',
    'LOW_PARTICIPATION',
    'STAFF_DIFFICULTY',
    'TECHNICAL_PROBLEMS',
    'WEAK_OFFER',
    'BUSINESS_CLOSURE',
    'SEASONAL_INACTIVITY',
    'PAYMENT_DIFFICULTY',
    'COMPETITOR_SWITCH',
    'OTHER',
    'UNKNOWN'
  )),
  notes text,
  submitted_by_role text NOT NULL DEFAULT 'PLATFORM_ADMIN' CHECK (submitted_by_role IN (
    'MERCHANT_OPTIONAL',
    'PLATFORM_ADMIN'
  )),
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  churned_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_churn_records_org_time
  ON public.churn_records (organization_id, churned_at DESC);

CREATE INDEX IF NOT EXISTS idx_churn_records_reason
  ON public.churn_records (reason_code, churned_at DESC);

ALTER TABLE public.churn_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.churn_records FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS churn_records_select_owner_or_admin ON public.churn_records;
CREATE POLICY churn_records_select_owner_or_admin
  ON public.churn_records
  FOR SELECT
  TO authenticated
  USING (
    public.is_org_owner(organization_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS churn_records_insert_owner_optional ON public.churn_records;
CREATE POLICY churn_records_insert_owner_optional
  ON public.churn_records
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_org_owner(organization_id)
    AND submitted_by_role = 'MERCHANT_OPTIONAL'
  );

DROP POLICY IF EXISTS churn_records_admin_all ON public.churn_records;
CREATE POLICY churn_records_admin_all
  ON public.churn_records
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

REVOKE ALL ON public.churn_records FROM anon;

-- Win-back attempts (Platform Admin ONLY)
CREATE TABLE IF NOT EXISTS public.winback_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  churn_record_id uuid NOT NULL REFERENCES public.churn_records(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  admin_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  channel text NOT NULL CHECK (channel IN ('PHONE', 'WHATSAPP_MANUAL', 'EMAIL_MANUAL', 'IN_APP')),
  playbook_key text NOT NULL,
  notes text,
  outcome text NOT NULL DEFAULT 'PENDING' CHECK (outcome IN (
    'PENDING',
    'NO_RESPONSE',
    'DECLINED',
    'PROMISED_RENEWAL',
    'REACTIVATED'
  )),
  reactivation_payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  follow_up_at timestamptz,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_winback_attempts_churn
  ON public.winback_attempts (churn_record_id, attempted_at DESC);

CREATE INDEX IF NOT EXISTS idx_winback_attempts_org
  ON public.winback_attempts (organization_id, attempted_at DESC);

ALTER TABLE public.winback_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.winback_attempts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS winback_attempts_admin_only ON public.winback_attempts;
CREATE POLICY winback_attempts_admin_only
  ON public.winback_attempts
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

REVOKE ALL ON public.winback_attempts FROM anon;
