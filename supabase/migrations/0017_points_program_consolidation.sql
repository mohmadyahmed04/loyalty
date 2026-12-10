-- ============================================================================
-- Migration 0017: Unified Visits + Points Loyalty Engine Consolidation
-- Extends existing program_versions, validate_offer_config, publish_loyalty_program,
-- and record_loyalty_visit to support both TYPE A (VISITS) and TYPE B (POINTS)
-- using integer floor arithmetic, atomic row locking, and program-type lock
-- after customer enrollment. (TYPE C Promotional Credit remains disabled/post-MVP.)
-- ============================================================================

-- 1. Extend program_versions for unified Visits & Points rules
ALTER TABLE public.program_versions
  ADD COLUMN IF NOT EXISTS program_type text NOT NULL DEFAULT 'VISITS' CHECK (program_type IN ('VISITS', 'POINTS')),
  ADD COLUMN IF NOT EXISTS points_earning_mode text NOT NULL DEFAULT 'PER_PURCHASE' CHECK (points_earning_mode IN ('PER_PURCHASE', 'FIXED_PER_VISIT')),
  ADD COLUMN IF NOT EXISTS points_per_unit integer NOT NULL DEFAULT 1 CHECK (points_per_unit >= 1 AND points_per_unit <= 10000),
  ADD COLUMN IF NOT EXISTS egp_per_point numeric(10, 2) NOT NULL DEFAULT 10 CHECK (egp_per_point > 0);

-- Widen required_stamps upper bound on program_versions to accommodate points thresholds (e.g. 100..100000)
DO $$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'program_versions'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%required_stamps%'
  LOOP
    EXECUTE format('ALTER TABLE public.program_versions DROP CONSTRAINT %I', v_conname);
  END LOOP;
END;
$$;

ALTER TABLE public.program_versions
  ADD CONSTRAINT program_versions_required_stamps_check
  CHECK (required_stamps BETWEEN 2 AND 100000);

-- 2. Update validate_offer_config to support both VISITS and POINTS safely
CREATE OR REPLACE FUNCTION public.validate_offer_config(cfg jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_type text;
  v_required integer;
  v_per_visit integer;
  v_points_per_unit integer;
  v_egp_per_point numeric;
BEGIN
  IF cfg IS NULL OR jsonb_typeof(cfg) <> 'object' THEN
    RETURN false;
  END IF;

  IF NOT (
    cfg ? 'programName' AND jsonb_typeof(cfg->'programName') = 'string' AND
    cfg ? 'offerTitle' AND jsonb_typeof(cfg->'offerTitle') = 'string' AND
    cfg ? 'rewardTitle' AND jsonb_typeof(cfg->'rewardTitle') = 'string' AND
    cfg ? 'rewardDescription' AND jsonb_typeof(cfg->'rewardDescription') = 'string' AND
    cfg ? 'requiredVisits' AND jsonb_typeof(cfg->'requiredVisits') = 'number' AND
    cfg ? 'stampsPerVisit' AND jsonb_typeof(cfg->'stampsPerVisit') = 'number'
  ) THEN
    RETURN false;
  END IF;

  IF length(trim(cfg->>'programName')) = 0
     OR length(trim(cfg->>'rewardTitle')) = 0
     OR length(trim(cfg->>'rewardDescription')) = 0 THEN
    RETURN false;
  END IF;

  v_type := COALESCE(NULLIF(trim(cfg->>'programType'), ''), 'VISITS');
  IF v_type NOT IN ('VISITS', 'POINTS') THEN
    RETURN false;
  END IF;

  v_required := (cfg->>'requiredVisits')::integer;
  v_per_visit := (cfg->>'stampsPerVisit')::integer;

  IF v_type = 'VISITS' THEN
    IF v_required < 2 OR v_required > 30 THEN
      RETURN false;
    END IF;
    IF v_per_visit < 1 OR v_per_visit > 10 THEN
      RETURN false;
    END IF;
  ELSE
    -- POINTS program: requiredVisits stores requiredPoints (2..100000)
    IF v_required < 2 OR v_required > 100000 THEN
      RETURN false;
    END IF;
    v_points_per_unit := COALESCE((cfg->>'pointsPerUnit')::integer, 1);
    v_egp_per_point := COALESCE((cfg->>'egpPerPoint')::numeric, 10);
    IF v_points_per_unit < 1 OR v_points_per_unit > 10000 OR v_egp_per_point <= 0 THEN
      RETURN false;
    END IF;
  END IF;

  RETURN true;
EXCEPTION
  WHEN others THEN
    RETURN false;
END;
$$;

ALTER TABLE public.loyalty_programs
  DROP CONSTRAINT IF EXISTS loyalty_programs_draft_offer_config_check,
  ADD CONSTRAINT loyalty_programs_draft_offer_config_check
  CHECK (public.validate_offer_config(draft_offer_config));

-- 3. Update publish_loyalty_program to persist Points rules & block unsafe VISITS<->POINTS switch after customers exist
CREATE OR REPLACE FUNCTION public.publish_loyalty_program(
  p_program_id uuid,
  p_requested_slug text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prog public.loyalty_programs%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_active_ver public.program_versions%ROWTYPE;
  v_rules_payload jsonb;
  v_rules_hash text;
  v_rules_changed boolean := true;
  v_version_num integer := 1;
  v_version_id uuid;
  v_slug text;
  v_base_slug text;
  v_counter integer := 0;
  v_min_purchase numeric(10, 2);
  v_exp_days integer;
  v_welcome boolean;
  v_cooldown integer;
  v_prog_type text;
  v_earning_mode text;
  v_points_per_unit integer;
  v_egp_per_point numeric(10, 2);
  v_has_accounts boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_prog
  FROM public.loyalty_programs
  WHERE id = p_program_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROGRAM_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_org_owner(v_prog.organization_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_subscription_operational(v_prog.organization_id) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE' USING ERRCODE = 'P0001';
  END IF;

  IF v_prog.status = 'ARCHIVED' THEN
    RAISE EXCEPTION 'CANNOT_PUBLISH_ARCHIVED_PROGRAM' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.validate_design_config(v_prog.draft_design_config) THEN
    RAISE EXCEPTION 'INVALID_DESIGN_CONFIG' USING ERRCODE = '22023';
  END IF;

  IF NOT public.validate_offer_config(v_prog.draft_offer_config) THEN
    RAISE EXCEPTION 'INVALID_OFFER_CONFIG' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = v_prog.organization_id;

  v_prog_type := COALESCE(NULLIF(trim(v_prog.draft_offer_config->>'programType'), ''), 'VISITS');
  v_earning_mode := COALESCE(NULLIF(trim(v_prog.draft_offer_config->>'pointsEarningMode'), ''), 'PER_PURCHASE');
  v_points_per_unit := GREATEST(1, COALESCE((v_prog.draft_offer_config->>'pointsPerUnit')::integer, 1));
  v_egp_per_point := GREATEST(0.01, COALESCE((v_prog.draft_offer_config->>'egpPerPoint')::numeric(10, 2), 10.00));

  v_min_purchase := CASE
    WHEN v_prog.draft_offer_config ? 'minimumPurchaseAmount'
      AND jsonb_typeof(v_prog.draft_offer_config->'minimumPurchaseAmount') = 'number'
      THEN (v_prog.draft_offer_config->>'minimumPurchaseAmount')::numeric(10, 2)
    ELSE NULL
  END;

  v_exp_days := CASE
    WHEN v_prog.draft_offer_config ? 'rewardExpirationDays'
      AND jsonb_typeof(v_prog.draft_offer_config->'rewardExpirationDays') = 'number'
      THEN (v_prog.draft_offer_config->>'rewardExpirationDays')::integer
    ELSE NULL
  END;

  v_welcome := COALESCE((v_prog.draft_offer_config->>'welcomeStamp')::boolean, false);
  v_cooldown := GREATEST(
    0,
    LEAST(
      43200,
      COALESCE(
        CASE
          WHEN v_prog.draft_offer_config ? 'visitCooldownMinutes'
            AND jsonb_typeof(v_prog.draft_offer_config->'visitCooldownMinutes') = 'number'
            THEN (v_prog.draft_offer_config->>'visitCooldownMinutes')::integer
          ELSE 0
        END,
        0
      )
    )
  );

  v_rules_payload := jsonb_build_object(
    'programType', v_prog_type,
    'pointsEarningMode', v_earning_mode,
    'pointsPerUnit', v_points_per_unit,
    'egpPerPoint', v_egp_per_point,
    'requiredVisits', (v_prog.draft_offer_config->>'requiredVisits')::integer,
    'stampsPerVisit', (v_prog.draft_offer_config->>'stampsPerVisit')::integer,
    'rewardTitle', trim(v_prog.draft_offer_config->>'rewardTitle'),
    'rewardDescription', trim(v_prog.draft_offer_config->>'rewardDescription'),
    'minimumPurchaseAmount', v_min_purchase,
    'rewardExpirationDays', v_exp_days,
    'welcomeStamp', v_welcome,
    'termsAndConditions', trim(COALESCE(v_prog.draft_offer_config->>'termsAndConditions', ''))
  );

  IF v_cooldown > 0 THEN
    v_rules_payload := v_rules_payload || jsonb_build_object('visitCooldownMinutes', v_cooldown);
  END IF;

  v_rules_hash := encode(sha256(convert_to(v_rules_payload::text, 'UTF8')), 'hex');

  IF v_prog.active_version_id IS NOT NULL THEN
    SELECT * INTO v_active_ver FROM public.program_versions WHERE id = v_prog.active_version_id;
    IF FOUND THEN
      -- Block unsafe VISITS <-> POINTS conversion once customer accounts exist
      IF v_active_ver.program_type <> v_prog_type THEN
        SELECT EXISTS (
          SELECT 1 FROM public.loyalty_accounts la WHERE la.program_id = v_prog.id
        ) INTO v_has_accounts;
        IF v_has_accounts THEN
          RAISE EXCEPTION 'PROGRAM_TYPE_CHANGE_BLOCKED_WITH_CUSTOMERS' USING ERRCODE = 'P0001';
        END IF;
      END IF;

      IF v_active_ver.rules_hash = v_rules_hash THEN
        v_rules_changed := false;
      END IF;
    END IF;
  END IF;

  IF v_rules_changed THEN
    SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_version_num
    FROM public.program_versions
    WHERE program_id = v_prog.id;

    INSERT INTO public.program_versions (
      organization_id,
      program_id,
      version_number,
      design_config,
      offer_config,
      program_name,
      offer_title,
      reward_title,
      reward_description,
      required_stamps,
      stamps_per_visit,
      minimum_purchase_amount,
      terms_and_conditions,
      reward_expiration_days,
      welcome_stamp,
      visit_cooldown_minutes,
      program_type,
      points_earning_mode,
      points_per_unit,
      egp_per_point,
      rules_hash,
      published_by
    )
    VALUES (
      v_prog.organization_id,
      v_prog.id,
      v_version_num,
      v_prog.draft_design_config,
      v_prog.draft_offer_config,
      trim(v_prog.draft_offer_config->>'programName'),
      trim(v_prog.draft_offer_config->>'offerTitle'),
      trim(v_prog.draft_offer_config->>'rewardTitle'),
      trim(v_prog.draft_offer_config->>'rewardDescription'),
      (v_prog.draft_offer_config->>'requiredVisits')::integer,
      (v_prog.draft_offer_config->>'stampsPerVisit')::integer,
      v_min_purchase,
      trim(COALESCE(v_prog.draft_offer_config->>'termsAndConditions', '')),
      v_exp_days,
      v_welcome,
      v_cooldown,
      v_prog_type,
      v_earning_mode,
      v_points_per_unit,
      v_egp_per_point,
      v_rules_hash,
      v_uid
    )
    RETURNING id INTO v_version_id;
  ELSE
    v_version_id := v_active_ver.id;
    v_version_num := v_active_ver.version_number;
    UPDATE public.program_versions
    SET design_config = v_prog.draft_design_config,
        offer_config = v_prog.draft_offer_config,
        program_name = trim(v_prog.draft_offer_config->>'programName'),
        offer_title = trim(v_prog.draft_offer_config->>'offerTitle')
    WHERE id = v_version_id;
  END IF;

  IF v_prog.public_slug IS NOT NULL AND (p_requested_slug IS NULL OR trim(p_requested_slug) = '') THEN
    v_slug := v_prog.public_slug;
  ELSE
    v_base_slug := lower(regexp_replace(trim(COALESCE(NULLIF(p_requested_slug, ''), v_org.slug)), '[^a-z0-9]+', '-', 'g'));
    v_base_slug := trim(both '-' FROM v_base_slug);
    IF length(v_base_slug) < 2 THEN
      v_base_slug := 'card-' || substr(replace(v_prog.id::text, '-', ''), 1, 6);
    END IF;

    v_slug := v_base_slug;
    WHILE EXISTS (
      SELECT 1 FROM public.join_links jl WHERE jl.slug = v_slug AND jl.program_id <> v_prog.id
    ) OR EXISTS (
      SELECT 1 FROM public.loyalty_programs lp WHERE lp.public_slug = v_slug AND lp.id <> v_prog.id
    ) LOOP
      v_counter := v_counter + 1;
      v_slug := v_base_slug || '-' || v_counter::text;
    END LOOP;
  END IF;

  UPDATE public.loyalty_programs
  SET
    name = trim(v_prog.draft_offer_config->>'programName'),
    status = 'PUBLISHED',
    active_version_id = v_version_id,
    public_slug = v_slug,
    published_at = COALESCE(published_at, now())
  WHERE id = v_prog.id;

  INSERT INTO public.join_links (organization_id, program_id, slug, is_active)
  VALUES (v_prog.organization_id, v_prog.id, v_slug, true)
  ON CONFLICT (program_id, organization_id) DO UPDATE
    SET slug = EXCLUDED.slug,
        is_active = true;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_prog.organization_id,
    v_uid,
    'OWNER',
    CASE WHEN v_rules_changed THEN 'PROGRAM_VERSION_PUBLISHED' ELSE 'PROGRAM_DESIGN_PUBLISHED' END,
    'loyalty_program',
    v_prog.id,
    jsonb_build_object('version_number', v_version_num, 'public_slug', v_slug, 'rules_changed', v_rules_changed, 'program_type', v_prog_type)
  );

  RETURN jsonb_build_object(
    'program_id', v_prog.id,
    'version_id', v_version_id,
    'version_number', v_version_num,
    'public_slug', v_slug,
    'rules_changed', v_rules_changed,
    'program_type', v_prog_type
  );
END;
$$;

-- 4. Update record_loyalty_visit to compute integer floor points for POINTS programs
CREATE OR REPLACE FUNCTION public.record_loyalty_visit(
  p_loyalty_account_id uuid,
  p_branch_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_purchase_amount numeric DEFAULT NULL,
  p_stamps_override integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_member public.organization_memberships%ROWTYPE;
  v_account public.loyalty_accounts%ROWTYPE;
  v_prog public.loyalty_programs%ROWTYPE;
  v_ver public.program_versions%ROWTYPE;
  v_cust public.customers%ROWTYPE;
  v_existing_event public.loyalty_events%ROWTYPE;
  v_card_id uuid;
  v_branch_id uuid;
  v_stamps_delta integer;
  v_new_stamps integer;
  v_event_id uuid;
  v_visit_id uuid;
  v_reward_id uuid;
  v_rewards_created jsonb := '[]'::jsonb;
  v_existing_available integer := 0;
  v_target_available integer := 0;
  v_rewards_to_issue integer := 0;
  v_i integer;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE id = p_loyalty_account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_member
  FROM public.organization_memberships
  WHERE organization_id = v_account.organization_id
    AND user_id = v_uid
    AND status = 'ACTIVE';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing_event
  FROM public.loyalty_events
  WHERE organization_id = v_account.organization_id
    AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_event.result_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  IF NOT public.is_subscription_operational(v_account.organization_id) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_cust
  FROM public.customers
  WHERE id = v_account.customer_id AND organization_id = v_account.organization_id;

  IF NOT FOUND OR v_cust.status <> 'ACTIVE' OR v_cust.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'CUSTOMER_INACTIVE' USING ERRCODE = 'P0001';
  END IF;

  IF v_account.status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_prog
  FROM public.loyalty_programs
  WHERE id = v_account.program_id AND organization_id = v_account.organization_id AND deleted_at IS NULL;

  IF NOT FOUND OR v_prog.status <> 'PUBLISHED' THEN
    RAISE EXCEPTION 'PROGRAM_NOT_PUBLISHED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_ver
  FROM public.program_versions
  WHERE id = v_account.program_version_id AND organization_id = v_account.organization_id;

  SELECT id INTO v_card_id
  FROM public.digital_cards
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND status = 'ACTIVE'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_card_id IS NULL THEN
    RAISE EXCEPTION 'ACTIVE_CARD_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_ver.visit_cooldown_minutes > 0 AND v_account.last_visit_at IS NOT NULL THEN
    IF v_account.last_visit_at + make_interval(mins => v_ver.visit_cooldown_minutes) > now() THEN
      RAISE EXCEPTION 'VISIT_COOLDOWN_ACTIVE:%', v_ver.visit_cooldown_minutes USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT id INTO v_branch_id
    FROM public.branches
    WHERE id = p_branch_id AND organization_id = v_account.organization_id AND is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVALID_BRANCH' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_branch_id := COALESCE(
      v_member.default_branch_id,
      (SELECT id FROM public.branches WHERE organization_id = v_account.organization_id AND is_default = true LIMIT 1)
    );
  END IF;

  IF v_ver.minimum_purchase_amount IS NOT NULL AND v_ver.minimum_purchase_amount > 0 THEN
    IF p_purchase_amount IS NULL OR p_purchase_amount < v_ver.minimum_purchase_amount THEN
      RAISE EXCEPTION 'MINIMUM_PURCHASE_NOT_MET' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- Compute earned stamps or points deterministically (integer arithmetic only)
  IF v_ver.program_type = 'POINTS' THEN
    IF p_stamps_override IS NOT NULL THEN
      IF v_member.role <> 'OWNER' THEN
        RAISE EXCEPTION 'ONLY_OWNER_CAN_OVERRIDE_STAMPS' USING ERRCODE = '42501';
      END IF;
      IF p_stamps_override < 1 OR p_stamps_override > 10000 THEN
        RAISE EXCEPTION 'INVALID_POINTS_COUNT' USING ERRCODE = '22023';
      END IF;
      v_stamps_delta := p_stamps_override;
    ELSIF v_ver.points_earning_mode = 'PER_PURCHASE' THEN
      IF p_purchase_amount IS NULL OR p_purchase_amount <= 0 THEN
        RAISE EXCEPTION 'PURCHASE_AMOUNT_REQUIRED' USING ERRCODE = '22023';
      END IF;
      v_stamps_delta := FLOOR(p_purchase_amount / v_ver.egp_per_point)::integer * v_ver.points_per_unit;
      IF v_stamps_delta < 1 THEN
        RAISE EXCEPTION 'PURCHASE_BELOW_POINT_THRESHOLD' USING ERRCODE = 'P0001';
      END IF;
    ELSE
      v_stamps_delta := v_ver.points_per_unit;
    END IF;
  ELSE
    IF p_stamps_override IS NOT NULL THEN
      IF v_member.role <> 'OWNER' AND p_stamps_override <> v_ver.stamps_per_visit THEN
        RAISE EXCEPTION 'ONLY_OWNER_CAN_OVERRIDE_STAMPS' USING ERRCODE = '42501';
      END IF;
      IF p_stamps_override < 1 OR p_stamps_override > 10 THEN
        RAISE EXCEPTION 'INVALID_STAMP_COUNT' USING ERRCODE = '22023';
      END IF;
      v_stamps_delta := p_stamps_override;
    ELSE
      v_stamps_delta := v_ver.stamps_per_visit;
    END IF;
  END IF;

  v_event_id := gen_random_uuid();
  v_visit_id := gen_random_uuid();
  v_new_stamps := v_account.current_stamps + v_stamps_delta;

  SELECT count(*)::integer INTO v_existing_available
  FROM public.rewards
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND status = 'AVAILABLE'
    AND stamps_cost > 0
    AND (expires_at IS NULL OR expires_at > now());

  v_target_available := v_new_stamps / v_ver.required_stamps;
  v_rewards_to_issue := GREATEST(v_target_available - v_existing_available, 0);

  v_result := jsonb_build_object(
    'event_id', v_event_id,
    'visit_id', v_visit_id,
    'digital_card_id', v_card_id,
    'loyalty_account_id', v_account.id,
    'program_type', v_ver.program_type,
    'stamps_added', v_stamps_delta,
    'previous_stamps', v_account.current_stamps,
    'current_stamps', v_new_stamps,
    'required_stamps', v_ver.required_stamps,
    'total_visits', v_account.total_visits + 1,
    'rewards_earned_count', v_rewards_to_issue,
    'idempotent_replay', false
  );

  INSERT INTO public.loyalty_events (
    id, organization_id, loyalty_account_id, program_version_id, branch_id,
    actor_user_id, event_type, idempotency_key, request_payload, result_payload
  )
  VALUES (
    v_event_id, v_account.organization_id, v_account.id, v_ver.id, v_branch_id,
    v_uid, 'VISIT_STAMP', p_idempotency_key,
    jsonb_build_object('purchase_amount', p_purchase_amount, 'stamps_override', p_stamps_override),
    v_result
  );

  INSERT INTO public.visits (
    id, organization_id, loyalty_account_id, digital_card_id, customer_id,
    program_id, program_version_id, branch_id, staff_user_id, event_id,
    idempotency_key, stamps_awarded, purchase_amount, status, visited_at
  )
  VALUES (
    v_visit_id, v_account.organization_id, v_account.id, v_card_id, v_account.customer_id,
    v_account.program_id, v_ver.id, v_branch_id, v_uid, v_event_id,
    p_idempotency_key, v_stamps_delta, p_purchase_amount, 'CONFIRMED', now()
  );

  INSERT INTO public.loyalty_ledger (
    organization_id, loyalty_account_id, event_id, branch_id, actor_user_id,
    entry_type, stamps_delta, balance_after, metadata
  )
  VALUES (
    v_account.organization_id, v_account.id, v_event_id, v_branch_id, v_uid,
    'VISIT_STAMP', v_stamps_delta, v_new_stamps,
    jsonb_build_object('visit_id', v_visit_id, 'purchase_amount', p_purchase_amount, 'program_type', v_ver.program_type)
  );

  IF v_rewards_to_issue > 0 THEN
    FOR v_i IN 1..v_rewards_to_issue LOOP
      v_reward_id := gen_random_uuid();

      INSERT INTO public.rewards (
        id, organization_id, loyalty_account_id, customer_id, program_id,
        program_version_id, issued_by_event_id, reward_title, reward_description,
        status, stamps_cost, earned_at, expires_at
      )
      VALUES (
        v_reward_id, v_account.organization_id, v_account.id, v_account.customer_id, v_account.program_id,
        v_ver.id, v_event_id, v_ver.reward_title, v_ver.reward_description,
        'AVAILABLE', v_ver.required_stamps, now(),
        CASE
          WHEN v_ver.reward_expiration_days IS NOT NULL
            THEN now() + make_interval(days => v_ver.reward_expiration_days)
          ELSE NULL
        END
      );

      INSERT INTO public.loyalty_ledger (
        organization_id, loyalty_account_id, event_id, branch_id, actor_user_id,
        entry_type, stamps_delta, balance_after, metadata
      )
      VALUES (
        v_account.organization_id, v_account.id, v_event_id, v_branch_id, v_uid,
        'REWARD_ISSUED', 0, v_new_stamps,
        jsonb_build_object('reward_id', v_reward_id, 'reward_title', v_ver.reward_title)
      );

      v_rewards_created := v_rewards_created || jsonb_build_array(
        jsonb_build_object('id', v_reward_id, 'reward_title', v_ver.reward_title)
      );
    END LOOP;
  END IF;

  UPDATE public.loyalty_accounts
  SET
    current_stamps = v_new_stamps,
    lifetime_stamps = lifetime_stamps + v_stamps_delta,
    total_visits = total_visits + 1,
    last_visit_at = now()
  WHERE id = v_account.id;

  RETURN v_result || jsonb_build_object('rewards_created', v_rewards_created);
END;
$$;

-- Include Points program metadata in customer card & staff scanner RPCs
CREATE OR REPLACE FUNCTION public.get_customer_card_by_access_digest(p_access_token_digest text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_card public.digital_cards%ROWTYPE;
  v_payload jsonb;
BEGIN
  SELECT dc.*
  INTO v_card
  FROM public.digital_card_access_tokens t
  JOIN public.digital_cards dc
    ON dc.id = t.digital_card_id AND dc.organization_id = t.organization_id
  WHERE t.token_digest = p_access_token_digest
    AND t.status = 'ACTIVE'
    AND dc.status = 'ACTIVE'
    AND dc.channel = 'WEB'
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT * INTO v_card
    FROM public.digital_cards dc
    WHERE dc.access_token_digest = p_access_token_digest
      AND dc.status = 'ACTIVE'
      AND dc.channel = 'WEB'
      AND NOT EXISTS (
        SELECT 1 FROM public.digital_card_access_tokens t2
        WHERE t2.digital_card_id = dc.id AND t2.token_digest = p_access_token_digest AND t2.status = 'REVOKED'
      );

    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
  ELSE
    UPDATE public.digital_card_access_tokens
    SET last_used_at = now()
    WHERE token_digest = p_access_token_digest AND status = 'ACTIVE';
  END IF;

  UPDATE public.digital_cards
  SET last_viewed_at = now()
  WHERE id = v_card.id;

  SELECT jsonb_build_object(
    'card', jsonb_build_object(
      'id', dc.id,
      'channel', dc.channel,
      'card_code', dc.card_code,
      'scan_token_digest', dc.scan_token_digest,
      'token_version', dc.token_version,
      'created_at', dc.created_at,
      'last_viewed_at', now()
    ),
    'customer', jsonb_build_object(
      'id', c.id,
      'first_name', c.first_name,
      'last_name', c.last_name,
      'status', c.status
    ),
    'organization', jsonb_build_object(
      'id', o.id,
      'name', o.name,
      'category', o.category,
      'logo_url', o.logo_url,
      'address', o.address,
      'phone_e164', o.phone_e164,
      'preferred_language', o.preferred_language,
      'status', o.status
    ),
    'program', jsonb_build_object(
      'id', lp.id,
      'status', lp.status,
      'public_slug', lp.public_slug
    ),
    'version', jsonb_build_object(
      'id', pv.id,
      'version_number', pv.version_number,
      'program_name', pv.program_name,
      'offer_title', pv.offer_title,
      'reward_title', pv.reward_title,
      'reward_description', pv.reward_description,
      'program_type', pv.program_type,
      'points_earning_mode', pv.points_earning_mode,
      'points_per_unit', pv.points_per_unit,
      'egp_per_point', pv.egp_per_point,
      'required_stamps', pv.required_stamps,
      'stamps_per_visit', pv.stamps_per_visit,
      'minimum_purchase_amount', pv.minimum_purchase_amount,
      'visit_cooldown_minutes', pv.visit_cooldown_minutes,
      'terms_and_conditions', pv.terms_and_conditions,
      'design_config', pv.design_config
    ),
    'account', jsonb_build_object(
      'id', la.id,
      'current_stamps', la.current_stamps,
      'lifetime_stamps', la.lifetime_stamps,
      'total_visits', la.total_visits,
      'last_visit_at', la.last_visit_at,
      'status', la.status
    ),
    'has_recovery_pin', EXISTS (
      SELECT 1
      FROM public.customer_recovery_credentials crc
      WHERE crc.customer_id = c.id
        AND crc.organization_id = c.organization_id
        AND crc.pin_hash IS NOT NULL
    ),
    'has_backup_recovery_code', EXISTS (
      SELECT 1
      FROM public.customer_recovery_credentials crc
      WHERE crc.customer_id = c.id
        AND crc.organization_id = c.organization_id
        AND crc.recovery_code_digest IS NOT NULL
    ),
    'subscription_operational', public.is_subscription_operational(o.id),
    'visits', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', v_row.id,
          'stamps_awarded', v_row.stamps_awarded,
          'status', v_row.status,
          'visited_at', v_row.visited_at,
          'branch_name', v_row.branch_name
        )
        ORDER BY v_row.visited_at DESC
      )
      FROM (
        SELECT
          v.id,
          v.stamps_awarded,
          v.status,
          v.visited_at,
          b.name AS branch_name
        FROM public.visits v
        LEFT JOIN public.branches b ON b.id = v.branch_id AND b.organization_id = v.organization_id
        WHERE v.loyalty_account_id = la.id
          AND v.organization_id = la.organization_id
        ORDER BY v.visited_at DESC
        LIMIT 25
      ) v_row
    ), '[]'::jsonb),
    'rewards', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'reward_title', r.reward_title,
          'reward_description', r.reward_description,
          'status', r.status,
          'stamps_cost', r.stamps_cost,
          'earned_at', r.earned_at,
          'expires_at', r.expires_at,
          'redeemed_at', r.redeemed_at
        )
        ORDER BY
          CASE WHEN r.status = 'AVAILABLE' THEN 0 ELSE 1 END,
          r.earned_at DESC
      )
      FROM public.rewards r
      WHERE r.loyalty_account_id = la.id
        AND r.organization_id = la.organization_id
    ), '[]'::jsonb),
    'history', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ll.id,
          'entry_type', ll.entry_type,
          'stamps_delta', ll.stamps_delta,
          'balance_after', ll.balance_after,
          'created_at', ll.created_at
        )
        ORDER BY ll.created_at DESC
      )
      FROM (
        SELECT id, entry_type, stamps_delta, balance_after, created_at
        FROM public.loyalty_ledger
        WHERE loyalty_account_id = la.id
          AND organization_id = la.organization_id
        ORDER BY created_at DESC
        LIMIT 25
      ) ll
    ), '[]'::jsonb)
  ) INTO v_payload
  FROM public.digital_cards dc
  JOIN public.loyalty_accounts la ON la.id = dc.loyalty_account_id AND la.organization_id = dc.organization_id
  JOIN public.customers c ON c.id = la.customer_id AND c.organization_id = la.organization_id
  JOIN public.loyalty_programs lp ON lp.id = la.program_id AND lp.organization_id = la.organization_id
  JOIN public.program_versions pv ON pv.id = la.program_version_id AND pv.organization_id = la.organization_id
  JOIN public.organizations o ON o.id = la.organization_id
  WHERE dc.id = v_card.id
    AND c.status = 'ACTIVE'
    AND c.deleted_at IS NULL
    AND la.status = 'ACTIVE'
    AND o.deleted_at IS NULL;

  RETURN v_payload;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_loyalty_card_for_staff(p_scan_token_digest text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_card public.digital_cards%ROWTYPE;
  v_payload jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_card
  FROM public.digital_cards
  WHERE scan_token_digest = p_scan_token_digest
    AND status = 'ACTIVE';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CARD_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_org_member(v_card.organization_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'organization_id', la.organization_id,
    'loyalty_account_id', la.id,
    'digital_card_id', v_card.id,
    'card_code', v_card.card_code,
    'program_id', lp.id,
    'program_name', pv.program_name,
    'program_status', lp.status,
    'subscription_operational', public.is_subscription_operational(la.organization_id),
    'customer', jsonb_build_object(
      'id', c.id,
      'first_name', c.first_name,
      'last_name', c.last_name,
      'phone_masked', c.phone_masked,
      'status', c.status
    ),
    'account', jsonb_build_object(
      'current_stamps', la.current_stamps,
      'lifetime_stamps', la.lifetime_stamps,
      'total_visits', la.total_visits,
      'last_visit_at', la.last_visit_at,
      'status', la.status
    ),
    'rules', jsonb_build_object(
      'program_type', pv.program_type,
      'points_earning_mode', pv.points_earning_mode,
      'points_per_unit', pv.points_per_unit,
      'egp_per_point', pv.egp_per_point,
      'required_stamps', pv.required_stamps,
      'stamps_per_visit', pv.stamps_per_visit,
      'reward_title', pv.reward_title,
      'reward_description', pv.reward_description,
      'minimum_purchase_amount', pv.minimum_purchase_amount,
      'visit_cooldown_minutes', pv.visit_cooldown_minutes
    ),
    'available_rewards', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'reward_title', r.reward_title,
          'reward_description', r.reward_description,
          'stamps_cost', r.stamps_cost,
          'earned_at', r.earned_at,
          'expires_at', r.expires_at
        )
        ORDER BY r.earned_at ASC
      )
      FROM public.rewards r
      WHERE r.loyalty_account_id = la.id
        AND r.organization_id = la.organization_id
        AND r.status = 'AVAILABLE'
        AND (r.expires_at IS NULL OR r.expires_at > now())
    ), '[]'::jsonb),
    'recent_ledger', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ll.id,
          'entry_type', ll.entry_type,
          'stamps_delta', ll.stamps_delta,
          'balance_after', ll.balance_after,
          'created_at', ll.created_at
        )
        ORDER BY ll.created_at DESC
      )
      FROM (
        SELECT id, entry_type, stamps_delta, balance_after, created_at
        FROM public.loyalty_ledger
        WHERE loyalty_account_id = la.id
          AND organization_id = la.organization_id
        ORDER BY created_at DESC
        LIMIT 10
      ) ll
    ), '[]'::jsonb)
  ) INTO v_payload
  FROM public.loyalty_accounts la
  JOIN public.customers c ON c.id = la.customer_id AND c.organization_id = la.organization_id
  JOIN public.loyalty_programs lp ON lp.id = la.program_id AND lp.organization_id = la.organization_id
  JOIN public.program_versions pv ON pv.id = la.program_version_id AND pv.organization_id = la.organization_id
  WHERE la.id = v_card.loyalty_account_id
    AND la.organization_id = v_card.organization_id;

  RETURN v_payload;
END;
$$;
