-- ============================================================================
-- Migration 0012: Merchant Activation & First Value Engine
-- Tracks 12 authoritative onboarding & first-value milestones per organization,
-- computes time-between-milestones, excludes test accounts from production
-- activation metrics, and provides Super Admin stuck-merchant visibility.
-- Non-destructive migration: preserves all existing data and policies.
-- ============================================================================

-- 1. Exclude test/demo organizations from production activation metrics
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS is_test_account boolean NOT NULL DEFAULT false;

-- 2. Authoritative merchant_onboarding_milestones table
CREATE TABLE IF NOT EXISTS public.merchant_onboarding_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  milestone_key text NOT NULL CHECK (milestone_key IN (
    'ACCOUNT_CREATED',
    'BUSINESS_PROFILE_COMPLETED',
    'PROGRAM_DRAFT_SAVED',
    'REWARD_CONFIGURED',
    'CARD_PREVIEW_COMPLETED',
    'SUBSCRIPTION_ACTIVATED',
    'PROGRAM_PUBLISHED',
    'ENROLLMENT_QR_GENERATED',
    'FIRST_CUSTOMER_REGISTERED',
    'FIRST_VALID_VISIT_RECORDED',
    'FIRST_RETURNING_CUSTOMER_RECORDED',
    'FIRST_REWARD_REDEEMED'
  )),
  achieved_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'BACKEND_VERIFIED' CHECK (source IN (
    'BACKEND_VERIFIED',
    'VERIFIED_UI_EVENT',
    'BACKFILLED'
  )),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, milestone_key)
);

CREATE INDEX IF NOT EXISTS idx_merchant_milestones_org_time
  ON public.merchant_onboarding_milestones (organization_id, achieved_at ASC);

CREATE INDEX IF NOT EXISTS idx_merchant_milestones_key_time
  ON public.merchant_onboarding_milestones (milestone_key, achieved_at DESC);

ALTER TABLE public.merchant_onboarding_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_onboarding_milestones FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS merchant_milestones_select_owner_or_admin ON public.merchant_onboarding_milestones;
CREATE POLICY merchant_milestones_select_owner_or_admin
  ON public.merchant_onboarding_milestones
  FOR SELECT
  TO authenticated
  USING (
    public.is_org_owner(organization_id)
    OR public.is_platform_admin()
  );

-- Prevent direct client-side checkbox/table tampering
REVOKE INSERT, UPDATE, DELETE ON public.merchant_onboarding_milestones FROM anon, authenticated;

-- 3. Record verified UI milestones that have no standalone transactional table
--    (CARD_PREVIEW_COMPLETED, ENROLLMENT_QR_GENERATED after publish)
CREATE OR REPLACE FUNCTION public.record_merchant_activation_event(
  p_organization_id uuid,
  p_milestone_key text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_published boolean := false;
BEGIN
  IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
     AND NOT public.is_org_owner(p_organization_id)
     AND NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  IF p_milestone_key NOT IN ('CARD_PREVIEW_COMPLETED', 'ENROLLMENT_QR_GENERATED') THEN
    RAISE EXCEPTION 'INVALID_ACTIVATION_EVENT_KEY' USING ERRCODE = '22023';
  END IF;

  IF p_milestone_key = 'ENROLLMENT_QR_GENERATED' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.loyalty_programs lp
      WHERE lp.organization_id = p_organization_id
        AND lp.deleted_at IS NULL
        AND lp.status = 'PUBLISHED'
    ) INTO v_is_published;

    IF NOT v_is_published THEN
      RETURN false;
    END IF;
  END IF;

  INSERT INTO public.merchant_onboarding_milestones (
    organization_id,
    milestone_key,
    achieved_at,
    source,
    metadata
  )
  VALUES (
    p_organization_id,
    p_milestone_key,
    now(),
    'VERIFIED_UI_EVENT',
    COALESCE(p_metadata, '{}'::jsonb)
  )
  ON CONFLICT (organization_id, milestone_key) DO NOTHING;

  RETURN true;
END;
$$;

-- 4. Authoritative milestone sync RPC: derives completion from real DB records
CREATE OR REPLACE FUNCTION public.sync_merchant_activation_milestones(
  p_organization_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org record;
  v_prog record;
  v_sub record;
  v_first_payment_at timestamptz;
  v_first_join_at timestamptz;
  v_first_customer_at timestamptz;
  v_first_visit_at timestamptz;
  v_first_returning_at timestamptz;
  v_first_reward_at timestamptz;
  v_milestones jsonb;
BEGIN
  IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
     AND NOT public.is_org_owner(p_organization_id)
     AND NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  SELECT id, name, category, address, phone_e164, logo_url, created_at
  INTO v_org
  FROM public.organizations
  WHERE id = p_organization_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- 1. Account created
  INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
  VALUES (p_organization_id, 'ACCOUNT_CREATED', v_org.created_at, 'BACKEND_VERIFIED')
  ON CONFLICT (organization_id, milestone_key) DO NOTHING;

  -- 2. Business profile completed
  IF length(trim(COALESCE(v_org.name, ''))) >= 2
     AND v_org.category IS NOT NULL
     AND (
       length(trim(COALESCE(v_org.phone_e164, ''))) >= 6
       OR length(trim(COALESCE(v_org.address, ''))) >= 3
       OR v_org.logo_url IS NOT NULL
     ) THEN
    INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
    VALUES (p_organization_id, 'BUSINESS_PROFILE_COMPLETED', v_org.created_at, 'BACKEND_VERIFIED')
    ON CONFLICT (organization_id, milestone_key) DO NOTHING;
  END IF;

  -- 3 & 4. Loyalty program draft saved & Reward configured
  SELECT id, status, draft_offer_config, published_at, created_at, updated_at
  INTO v_prog
  FROM public.loyalty_programs
  WHERE organization_id = p_organization_id
    AND deleted_at IS NULL
    AND status <> 'ARCHIVED'
  ORDER BY created_at ASC
  LIMIT 1;

  IF FOUND THEN
    INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
    VALUES (p_organization_id, 'PROGRAM_DRAFT_SAVED', v_prog.created_at, 'BACKEND_VERIFIED')
    ON CONFLICT (organization_id, milestone_key) DO NOTHING;

    IF length(trim(COALESCE(v_prog.draft_offer_config->>'rewardTitle', ''))) >= 2
       AND COALESCE((v_prog.draft_offer_config->>'requiredVisits')::integer, 0) >= 2 THEN
      INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
      VALUES (p_organization_id, 'REWARD_CONFIGURED', COALESCE(v_prog.updated_at, v_prog.created_at), 'BACKEND_VERIFIED')
      ON CONFLICT (organization_id, milestone_key) DO NOTHING;
    END IF;

    IF v_prog.status = 'PUBLISHED' THEN
      -- Publishing implies preview was completed
      INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
      VALUES (p_organization_id, 'CARD_PREVIEW_COMPLETED', COALESCE(v_prog.published_at, v_prog.updated_at), 'BACKEND_VERIFIED')
      ON CONFLICT (organization_id, milestone_key) DO NOTHING;

      INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
      VALUES (p_organization_id, 'PROGRAM_PUBLISHED', COALESCE(v_prog.published_at, v_prog.updated_at), 'BACKEND_VERIFIED')
      ON CONFLICT (organization_id, milestone_key) DO NOTHING;
    END IF;
  END IF;

  -- 6. Subscription activated (via confirmed payment or active/complimentary sub)
  SELECT MIN(paid_at) INTO v_first_payment_at
  FROM public.payments
  WHERE organization_id = p_organization_id;

  SELECT status, is_complimentary, starts_at, current_period_starts_at, updated_at
  INTO v_sub
  FROM public.subscriptions
  WHERE organization_id = p_organization_id;

  IF v_first_payment_at IS NOT NULL THEN
    INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
    VALUES (p_organization_id, 'SUBSCRIPTION_ACTIVATED', v_first_payment_at, 'BACKEND_VERIFIED')
    ON CONFLICT (organization_id, milestone_key) DO NOTHING;
  ELSIF FOUND AND (v_sub.status IN ('ACTIVE', 'TRIAL') OR v_sub.is_complimentary = true) THEN
    INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
    VALUES (
      p_organization_id,
      'SUBSCRIPTION_ACTIVATED',
      COALESCE(v_sub.starts_at, v_sub.current_period_starts_at, v_sub.updated_at, now()),
      'BACKEND_VERIFIED'
    )
    ON CONFLICT (organization_id, milestone_key) DO NOTHING;
  END IF;

  -- 8. Enrollment QR generated (join_links active for published program)
  SELECT MIN(jl.created_at) INTO v_first_join_at
  FROM public.join_links jl
  JOIN public.loyalty_programs lp ON lp.id = jl.program_id
  WHERE jl.organization_id = p_organization_id
    AND jl.is_active = true
    AND lp.deleted_at IS NULL
    AND lp.status = 'PUBLISHED';

  IF v_first_join_at IS NOT NULL THEN
    INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
    VALUES (p_organization_id, 'ENROLLMENT_QR_GENERATED', v_first_join_at, 'BACKEND_VERIFIED')
    ON CONFLICT (organization_id, milestone_key) DO NOTHING;
  END IF;

  -- 9. First real customer registered
  SELECT MIN(created_at) INTO v_first_customer_at
  FROM public.loyalty_accounts
  WHERE organization_id = p_organization_id;

  IF v_first_customer_at IS NOT NULL THEN
    INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
    VALUES (p_organization_id, 'FIRST_CUSTOMER_REGISTERED', v_first_customer_at, 'BACKEND_VERIFIED')
    ON CONFLICT (organization_id, milestone_key) DO NOTHING;
  END IF;

  -- 10. First valid visit recorded
  SELECT MIN(visited_at) INTO v_first_visit_at
  FROM public.visits
  WHERE organization_id = p_organization_id
    AND status = 'CONFIRMED';

  IF v_first_visit_at IS NOT NULL THEN
    INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
    VALUES (p_organization_id, 'FIRST_VALID_VISIT_RECORDED', v_first_visit_at, 'BACKEND_VERIFIED')
    ON CONFLICT (organization_id, milestone_key) DO NOTHING;
  END IF;

  -- 11. First returning customer recorded (2+ visits on any account)
  SELECT MIN(v2.visited_at) INTO v_first_returning_at
  FROM (
    SELECT loyalty_account_id,
           visited_at,
           ROW_NUMBER() OVER (PARTITION BY loyalty_account_id ORDER BY visited_at ASC) AS rn
    FROM public.visits
    WHERE organization_id = p_organization_id
      AND status = 'CONFIRMED'
  ) v2
  WHERE v2.rn = 2;

  IF v_first_returning_at IS NOT NULL THEN
    INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
    VALUES (p_organization_id, 'FIRST_RETURNING_CUSTOMER_RECORDED', v_first_returning_at, 'BACKEND_VERIFIED')
    ON CONFLICT (organization_id, milestone_key) DO NOTHING;
  END IF;

  -- 12. First reward redeemed
  SELECT MIN(redeemed_at) INTO v_first_reward_at
  FROM public.rewards
  WHERE organization_id = p_organization_id
    AND status = 'REDEEMED'
    AND redeemed_at IS NOT NULL;

  IF v_first_reward_at IS NOT NULL THEN
    INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key, achieved_at, source)
    VALUES (p_organization_id, 'FIRST_REWARD_REDEEMED', v_first_reward_at, 'BACKEND_VERIFIED')
    ON CONFLICT (organization_id, milestone_key) DO NOTHING;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'milestone_key', m.milestone_key,
        'achieved_at', m.achieved_at,
        'source', m.source
      )
      ORDER BY m.achieved_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_milestones
  FROM public.merchant_onboarding_milestones m
  WHERE m.organization_id = p_organization_id;

  RETURN jsonb_build_object(
    'organization_id', p_organization_id,
    'milestones', v_milestones
  );
END;
$$;

-- 5. Super Admin Activation Funnel & Stuck-Merchant Visibility RPC
CREATE OR REPLACE FUNCTION public.admin_get_activation_funnel()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_total_orgs bigint := 0;
  v_stages jsonb;
  v_timings jsonb;
  v_stuck jsonb;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  -- Sync milestones for non-test active/recent orgs first so counts are fresh
  PERFORM public.sync_merchant_activation_milestones(o.id)
  FROM public.organizations o
  WHERE o.deleted_at IS NULL
    AND o.is_test_account = false;

  SELECT count(*) INTO v_total_orgs
  FROM public.organizations
  WHERE deleted_at IS NULL
    AND is_test_account = false;

  WITH stage_order(idx, key) AS (
    VALUES
      (1, 'ACCOUNT_CREATED'),
      (2, 'BUSINESS_PROFILE_COMPLETED'),
      (3, 'PROGRAM_DRAFT_SAVED'),
      (4, 'REWARD_CONFIGURED'),
      (5, 'CARD_PREVIEW_COMPLETED'),
      (6, 'SUBSCRIPTION_ACTIVATED'),
      (7, 'PROGRAM_PUBLISHED'),
      (8, 'ENROLLMENT_QR_GENERATED'),
      (9, 'FIRST_CUSTOMER_REGISTERED'),
      (10, 'FIRST_VALID_VISIT_RECORDED'),
      (11, 'FIRST_RETURNING_CUSTOMER_RECORDED'),
      (12, 'FIRST_REWARD_REDEEMED')
  ),
  counts AS (
    SELECT
      so.idx,
      so.key,
      count(DISTINCT m.organization_id) AS org_count
    FROM stage_order so
    LEFT JOIN public.merchant_onboarding_milestones m
      ON m.milestone_key = so.key
    LEFT JOIN public.organizations o
      ON o.id = m.organization_id AND o.deleted_at IS NULL AND o.is_test_account = false
    WHERE m.organization_id IS NULL OR o.id IS NOT NULL
    GROUP BY so.idx, so.key
  )
  SELECT jsonb_agg(
    jsonb_build_object(
      'step', idx,
      'milestone_key', key,
      'merchant_count', org_count,
      'conversion_pct', CASE WHEN v_total_orgs > 0 THEN ROUND((org_count::numeric / v_total_orgs) * 100, 1) ELSE 0 END
    )
    ORDER BY idx
  ) INTO v_stages
  FROM counts;

  -- Median/average durations between key milestones (in hours)
  WITH pivoted AS (
    SELECT
      o.id,
      MAX(CASE WHEN m.milestone_key = 'ACCOUNT_CREATED' THEN m.achieved_at END) AS t_created,
      MAX(CASE WHEN m.milestone_key = 'SUBSCRIPTION_ACTIVATED' THEN m.achieved_at END) AS t_paid,
      MAX(CASE WHEN m.milestone_key = 'PROGRAM_PUBLISHED' THEN m.achieved_at END) AS t_published,
      MAX(CASE WHEN m.milestone_key = 'FIRST_CUSTOMER_REGISTERED' THEN m.achieved_at END) AS t_first_cust,
      MAX(CASE WHEN m.milestone_key = 'FIRST_VALID_VISIT_RECORDED' THEN m.achieved_at END) AS t_first_visit
    FROM public.organizations o
    JOIN public.merchant_onboarding_milestones m ON m.organization_id = o.id
    WHERE o.deleted_at IS NULL AND o.is_test_account = false
    GROUP BY o.id
  )
  SELECT jsonb_build_object(
    'avg_minutes_to_publish_from_activation', COALESCE((
      SELECT ROUND(AVG(GREATEST(0, EXTRACT(EPOCH FROM (t_published - t_paid)) / 60.0))::numeric, 1)
      FROM pivoted WHERE t_published IS NOT NULL AND t_paid IS NOT NULL
    ), 0),
    'avg_hours_to_first_customer_from_publish', COALESCE((
      SELECT ROUND(AVG(GREATEST(0, EXTRACT(EPOCH FROM (t_first_cust - t_published)) / 3600.0))::numeric, 1)
      FROM pivoted WHERE t_first_cust IS NOT NULL AND t_published IS NOT NULL
    ), 0),
    'avg_hours_to_first_visit_from_customer', COALESCE((
      SELECT ROUND(AVG(GREATEST(0, EXTRACT(EPOCH FROM (t_first_visit - t_first_cust)) / 3600.0))::numeric, 1)
      FROM pivoted WHERE t_first_visit IS NOT NULL AND t_first_cust IS NOT NULL
    ), 0)
  ) INTO v_timings;

  -- Stuck merchants (not yet at FIRST_VALID_VISIT_RECORDED)
  WITH org_progress AS (
    SELECT
      o.id AS organization_id,
      o.name AS organization_name,
      o.category,
      o.phone_e164,
      o.created_at,
      COALESCE(s.status, 'UNPAID') AS subscription_status,
      BOOL_OR(m.milestone_key = 'PROGRAM_DRAFT_SAVED') AS has_draft,
      BOOL_OR(m.milestone_key = 'SUBSCRIPTION_ACTIVATED') AS is_paid,
      BOOL_OR(m.milestone_key = 'PROGRAM_PUBLISHED') AS is_published,
      BOOL_OR(m.milestone_key = 'FIRST_CUSTOMER_REGISTERED') AS has_customer,
      BOOL_OR(m.milestone_key = 'FIRST_VALID_VISIT_RECORDED') AS has_visit,
      MAX(m.achieved_at) AS last_milestone_at,
      COUNT(DISTINCT m.milestone_key) AS milestones_completed
    FROM public.organizations o
    LEFT JOIN public.subscriptions s ON s.organization_id = o.id
    LEFT JOIN public.merchant_onboarding_milestones m ON m.organization_id = o.id
    WHERE o.deleted_at IS NULL
      AND o.is_test_account = false
    GROUP BY o.id, o.name, o.category, o.phone_e164, o.created_at, s.status
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'organization_id', organization_id,
        'organization_name', organization_name,
        'category', category,
        'phone_e164', phone_e164,
        'subscription_status', subscription_status,
        'milestones_completed', milestones_completed,
        'days_since_last_progress', GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (now() - COALESCE(last_milestone_at, created_at))) / 86400.0))::integer,
        'stuck_stage', CASE
          WHEN NOT has_draft THEN 'NEEDS_DRAFT_CARD'
          WHEN NOT is_paid THEN 'AWAITING_PAYMENT'
          WHEN NOT is_published THEN 'PAID_NOT_PUBLISHED'
          WHEN NOT has_customer THEN 'PUBLISHED_NO_CUSTOMERS'
          ELSE 'CUSTOMERS_NO_VISITS'
        END,
        'recommended_intervention', CASE
          WHEN NOT has_draft THEN 'Send quick-start template link so merchant previews their branded card.'
          WHEN NOT is_paid THEN 'Follow up with InstaPay activation instructions (300 EGP/mo).'
          WHEN NOT is_published THEN 'Urgent CS check-in: merchant paid but has not published their QR.'
          WHEN NOT has_customer THEN 'Share counter QR placement & cashier script to enroll first customer.'
          ELSE 'Guide staff on scanning customer QR at checkout to record first visit.'
        END
      )
      ORDER BY COALESCE(last_milestone_at, created_at) ASC
    ),
    '[]'::jsonb
  ) INTO v_stuck
  FROM org_progress
  WHERE NOT has_visit
    AND COALESCE(last_milestone_at, created_at) <= now() - interval '1 day';

  RETURN jsonb_build_object(
    'total_production_merchants', v_total_orgs,
    'stages', COALESCE(v_stages, '[]'::jsonb),
    'timings', v_timings,
    'stuck_merchants', v_stuck
  );
END;
$$;
