-- ============================================================================
-- Migration 0014: Customer Success Command Center
-- Adds merchant_cs_profiles (11-stage CS pipeline separate from billing status)
-- and merchant_contact_history (manual outreach + support workload tracking).
-- Non-destructive migration: Platform Admin ONLY via FORCE ROW LEVEL SECURITY.
-- ============================================================================

-- 1. Merchant Customer Success Profiles (1:1 with organizations)
CREATE TABLE IF NOT EXISTS public.merchant_cs_profiles (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  cs_stage text NOT NULL DEFAULT 'NEW_MERCHANT' CHECK (cs_stage IN (
    'NEW_MERCHANT',
    'ONBOARDING',
    'FIRST_VALUE_ACHIEVED',
    'ADOPTION',
    'HEALTHY',
    'NEEDS_ATTENTION',
    'AT_RISK',
    'RENEWAL_DUE',
    'CHURNED',
    'WIN_BACK',
    'REACTIVATED'
  )),
  assigned_owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  next_follow_up_at timestamptz,
  last_interaction_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cs_profiles_stage_followup
  ON public.merchant_cs_profiles (cs_stage, next_follow_up_at);

DROP TRIGGER IF EXISTS trg_merchant_cs_profiles_updated_at ON public.merchant_cs_profiles;
CREATE TRIGGER trg_merchant_cs_profiles_updated_at
  BEFORE UPDATE ON public.merchant_cs_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.merchant_cs_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_cs_profiles FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS merchant_cs_profiles_admin_only ON public.merchant_cs_profiles;
CREATE POLICY merchant_cs_profiles_admin_only
  ON public.merchant_cs_profiles
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

REVOKE ALL ON public.merchant_cs_profiles FROM anon;

-- 2. Merchant Contact History & Support Workload Log (append-only CRM log)
CREATE TABLE IF NOT EXISTS public.merchant_contact_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  cs_task_id uuid REFERENCES public.cs_tasks(id) ON DELETE SET NULL,
  admin_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  channel text NOT NULL CHECK (channel IN (
    'PHONE',
    'WHATSAPP_MANUAL',
    'EMAIL_MANUAL',
    'IN_PERSON',
    'INTERNAL_NOTE'
  )),
  direction text NOT NULL DEFAULT 'OUTBOUND' CHECK (direction IN ('OUTBOUND', 'INBOUND', 'INTERNAL')),
  template_key text,
  summary text NOT NULL CHECK (length(trim(summary)) BETWEEN 2 AND 2000),
  outcome text NOT NULL CHECK (outcome IN (
    'REACHED',
    'NO_ANSWER',
    'CALLBACK_REQUESTED',
    'ISSUE_RESOLVED',
    'RENEWAL_CONFIRMED',
    'CHURN_CONFIRMED',
    'NOTE_RECORDED'
  )),
  duration_minutes integer NOT NULL DEFAULT 5 CHECK (duration_minutes BETWEEN 0 AND 480),
  confirmed_sent boolean NOT NULL DEFAULT true,
  contacted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_history_org_time
  ON public.merchant_contact_history (organization_id, contacted_at DESC);

CREATE INDEX IF NOT EXISTS idx_contact_history_time
  ON public.merchant_contact_history (contacted_at DESC);

ALTER TABLE public.merchant_contact_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_contact_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS merchant_contact_history_admin_only ON public.merchant_contact_history;
CREATE POLICY merchant_contact_history_admin_only
  ON public.merchant_contact_history
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

REVOKE ALL ON public.merchant_contact_history FROM anon;
