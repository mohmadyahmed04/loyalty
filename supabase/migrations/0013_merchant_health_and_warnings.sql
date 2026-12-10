-- ============================================================================
-- Migration 0013: Merchant Health Score, Engagement Telemetry & CS Tasks
-- Adds lifecycle-aware health snapshots, early churn warning CS tasks,
-- merchant engagement telemetry, and merchant feedback/support tracking.
-- Non-destructive migration: preserves all existing tables and entitlements.
-- ============================================================================

-- 1. Seasonal closure flag on organizations (lifecycle-aware scoring)
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS is_seasonally_closed boolean NOT NULL DEFAULT false;

-- 2. Merchant Engagement Events (daily deduplicated telemetry)
CREATE TABLE IF NOT EXISTS public.merchant_engagement_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'DASHBOARD_VIEWED',
    'VALUE_REPORT_VIEWED',
    'ANALYTICS_VIEWED',
    'QR_DOWNLOADED',
    'SCANNER_OPENED',
    'ROI_CALCULATED',
    'RENEWAL_PAGE_VIEWED'
  )),
  event_date date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, actor_user_id, event_type, event_date)
);

CREATE INDEX IF NOT EXISTS idx_engagement_org_date
  ON public.merchant_engagement_events (organization_id, event_date DESC);

ALTER TABLE public.merchant_engagement_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_engagement_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS engagement_select_owner_or_admin ON public.merchant_engagement_events;
CREATE POLICY engagement_select_owner_or_admin
  ON public.merchant_engagement_events
  FOR SELECT
  TO authenticated
  USING (
    public.is_org_owner(organization_id)
    OR public.is_platform_admin()
  );

REVOKE INSERT, UPDATE, DELETE ON public.merchant_engagement_events FROM anon, authenticated;

-- 3. Merchant Feedback & Support Issues
CREATE TABLE IF NOT EXISTS public.merchant_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  feedback_type text NOT NULL CHECK (feedback_type IN ('NPS', 'CSAT', 'SUPPORT_ISSUE', 'EXIT_SURVEY')),
  score integer CHECK (score IS NULL OR score BETWEEN 0 AND 10),
  is_critical_issue boolean NOT NULL DEFAULT false,
  comment text,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED')),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_merchant_feedback_org
  ON public.merchant_feedback (organization_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_merchant_feedback_updated_at ON public.merchant_feedback;
CREATE TRIGGER trg_merchant_feedback_updated_at
  BEFORE UPDATE ON public.merchant_feedback
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.merchant_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_feedback FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS merchant_feedback_select_owner_or_admin ON public.merchant_feedback;
CREATE POLICY merchant_feedback_select_owner_or_admin
  ON public.merchant_feedback
  FOR SELECT
  TO authenticated
  USING (
    public.is_org_owner(organization_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS merchant_feedback_insert_owner ON public.merchant_feedback;
CREATE POLICY merchant_feedback_insert_owner
  ON public.merchant_feedback
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_org_owner(organization_id));

DROP POLICY IF EXISTS merchant_feedback_admin_update ON public.merchant_feedback;
CREATE POLICY merchant_feedback_admin_update
  ON public.merchant_feedback
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- 4. Merchant Health Snapshots (Platform Admin ONLY)
CREATE TABLE IF NOT EXISTS public.merchant_health_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  snapshot_date date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  model_version text NOT NULL DEFAULT 'v1.0.0',
  health_score integer NOT NULL CHECK (health_score BETWEEN 0 AND 100),
  risk_level text NOT NULL CHECK (risk_level IN (
    'HEALTHY',
    'NEEDS_ATTENTION',
    'AT_RISK',
    'INSUFFICIENT_DATA'
  )),
  confidence_level text NOT NULL CHECK (confidence_level IN ('HIGH', 'MEDIUM', 'LOW')),
  program_published_score integer NOT NULL CHECK (program_published_score BETWEEN 0 AND 15),
  first_customer_score integer NOT NULL CHECK (first_customer_score BETWEEN 0 AND 15),
  operational_usage_score integer NOT NULL CHECK (operational_usage_score BETWEEN 0 AND 20),
  returning_activity_score integer NOT NULL CHECK (returning_activity_score BETWEEN 0 AND 25),
  engagement_score integer NOT NULL CHECK (engagement_score BETWEEN 0 AND 10),
  feedback_support_score integer NOT NULL CHECK (feedback_support_score BETWEEN 0 AND 15),
  breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_health_snapshots_risk_date
  ON public.merchant_health_snapshots (risk_level, snapshot_date DESC);

ALTER TABLE public.merchant_health_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_health_snapshots FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS health_snapshots_admin_only ON public.merchant_health_snapshots;
CREATE POLICY health_snapshots_admin_only
  ON public.merchant_health_snapshots
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

REVOKE ALL ON public.merchant_health_snapshots FROM anon;

-- 5. Customer Success Tasks (Platform Admin ONLY)
CREATE TABLE IF NOT EXISTS public.cs_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  trigger_rule text NOT NULL CHECK (trigger_rule IN (
    'NO_PROGRAM_PUBLISHED',
    'NO_FIRST_CUSTOMER',
    'SCANNER_INTERRUPTION',
    'NO_REPEAT_VISITS',
    'CRITICAL_SUPPORT_ISSUE',
    'NEGATIVE_FEEDBACK',
    'SUBSCRIPTION_EXPIRING',
    'SUBSCRIPTION_EXPIRED',
    'MANUAL'
  )),
  priority text NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'DISMISSED')),
  supporting_evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  recommended_intervention text NOT NULL,
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  due_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent duplicate open/in-progress tasks for the same unresolved issue
CREATE UNIQUE INDEX IF NOT EXISTS uq_cs_tasks_open_rule
  ON public.cs_tasks (organization_id, trigger_rule)
  WHERE status IN ('OPEN', 'IN_PROGRESS');

CREATE INDEX IF NOT EXISTS idx_cs_tasks_priority_status
  ON public.cs_tasks (status, priority, due_at);

DROP TRIGGER IF EXISTS trg_cs_tasks_updated_at ON public.cs_tasks;
CREATE TRIGGER trg_cs_tasks_updated_at
  BEFORE UPDATE ON public.cs_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cs_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cs_tasks FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cs_tasks_admin_only ON public.cs_tasks;
CREATE POLICY cs_tasks_admin_only
  ON public.cs_tasks
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

REVOKE ALL ON public.cs_tasks FROM anon;
