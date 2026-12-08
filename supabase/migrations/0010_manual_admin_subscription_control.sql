-- RECALL SaaS — Final MVP Simplification: Manual Admin Subscription Control
-- Non-destructive migration: preserves all existing organizations, programs, customers, cards, visits & payments.

-- =============================================================================
-- 1. PROFILES: PHONE, TERMS CONSENT & PRIVILEGE ESCALATION GUARD
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone_e164 text,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

CREATE OR REPLACE FUNCTION public.prevent_profile_role_self_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.platform_role IS DISTINCT FROM OLD.platform_role THEN
    IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
       AND NOT public.is_platform_admin() THEN
      RAISE EXCEPTION 'FORBIDDEN_ROLE_CHANGE' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_self_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_self_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_role_self_escalation();

-- =============================================================================
-- 2. ORGANIZATIONS & SUBSCRIPTIONS: UNPAID DEFAULT, SUSPENSION REASONS & COMPLIMENTARY
-- =============================================================================

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS suspension_reason text,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspended_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS is_complimentary boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS complimentary_reason text,
  ADD COLUMN IF NOT EXISTS complimentary_granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS complimentary_granted_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspension_reason text;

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
      AND t.relname = 'subscriptions'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.subscriptions DROP CONSTRAINT %I', v_conname);
  END LOOP;
END;
$$;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_status_check
  CHECK (
    status IN (
      'UNPAID',
      'PENDING_PAYMENT',
      'PENDING_ACTIVATION',
      'TRIAL',
      'ACTIVE',
      'EXPIRED',
      'SUSPENDED',
      'CANCELLED'
    )
  );

ALTER TABLE public.subscriptions
  ALTER COLUMN status SET DEFAULT 'UNPAID';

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
      AND t.relname = 'subscription_history'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%event_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.subscription_history DROP CONSTRAINT %I', v_conname);
  END LOOP;
END;
$$;

ALTER TABLE public.subscription_history
  ADD CONSTRAINT subscription_history_event_type_check
  CHECK (
    event_type IN (
      'ACTIVATED',
      'RENEWED',
      'EARLY_RENEWAL_EXTENDED',
      'EXPIRED',
      'SUSPENDED',
      'CANCELLED',
      'PLAN_CHANGED',
      'MIGRATION_REVIEWED',
      'COMPLIMENTARY_GRANTED',
      'RESTORED',
      'ADMIN_UPDATED'
    )
  );

-- =============================================================================
-- 3. ALLOW AUTHENTICATED MERCHANTS TO CREATE THEIR DRAFT ORGANIZATION (UNPAID)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.create_merchant_organization(
  p_name text,
  p_slug text,
  p_category text,
  p_address text DEFAULT NULL,
  p_phone_e164 text DEFAULT NULL,
  p_preferred_language text DEFAULT 'ar',
  p_logo_url text DEFAULT NULL,
  p_logo_storage_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing_org_id uuid;
  v_org_id uuid;
  v_branch_id uuid;
  v_clean_slug text;
  v_candidate_slug text;
  v_suffix integer := 0;
  v_starter_plan_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  -- Prevent duplicate organization creation by the same owner account
  SELECT om.organization_id
  INTO v_existing_org_id
  FROM public.organization_memberships om
  WHERE om.user_id = v_uid
    AND om.role = 'OWNER'
    AND om.status = 'ACTIVE'
  LIMIT 1;

  IF v_existing_org_id IS NOT NULL THEN
    RAISE EXCEPTION 'MERCHANT_ORG_ALREADY_EXISTS' USING ERRCODE = '23505';
  END IF;

  v_clean_slug := lower(regexp_replace(trim(COALESCE(p_slug, '')), '[^a-z0-9]+', '-', 'g'));
  v_clean_slug := trim(both '-' FROM v_clean_slug);
  IF length(v_clean_slug) < 2 THEN
    v_clean_slug := 'shop-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  END IF;

  v_candidate_slug := v_clean_slug;
  WHILE EXISTS (SELECT 1 FROM public.organizations WHERE slug = v_candidate_slug) LOOP
    v_suffix := v_suffix + 1;
    v_candidate_slug := v_clean_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
    IF v_suffix > 10 THEN
      RAISE EXCEPTION 'SLUG_GENERATION_FAILED';
    END IF;
  END LOOP;

  SELECT id INTO v_starter_plan_id FROM public.plans WHERE code = 'starter' LIMIT 1;

  INSERT INTO public.organizations (
    name, slug, category, address, phone_e164, preferred_language, logo_url, logo_storage_path, migration_review_status
  )
  VALUES (
    trim(p_name),
    v_candidate_slug,
    p_category,
    NULLIF(trim(COALESCE(p_address, '')), ''),
    NULLIF(trim(COALESCE(p_phone_e164, '')), ''),
    CASE WHEN p_preferred_language IN ('en', 'ar') THEN p_preferred_language ELSE 'ar' END,
    NULLIF(trim(COALESCE(p_logo_url, '')), ''),
    NULLIF(trim(COALESCE(p_logo_storage_path, '')), ''),
    'NOT_REQUIRED'
  )
  RETURNING id INTO v_org_id;

  INSERT INTO public.branches (organization_id, name, address, phone_e164, is_default)
  VALUES (
    v_org_id,
    'Main Branch',
    NULLIF(trim(COALESCE(p_address, '')), ''),
    NULLIF(trim(COALESCE(p_phone_e164, '')), ''),
    true
  )
  RETURNING id INTO v_branch_id;

  INSERT INTO public.organization_memberships (organization_id, user_id, role, default_branch_id, status)
  VALUES (v_org_id, v_uid, 'OWNER', v_branch_id, 'ACTIVE');

  INSERT INTO public.subscriptions (
    organization_id,
    plan_id,
    plan_code,
    status,
    starts_at,
    current_period_starts_at,
    current_period_ends_at,
    is_complimentary
  )
  VALUES (
    v_org_id,
    v_starter_plan_id,
    'starter',
    'UNPAID',
    NULL,
    NULL,
    NULL,
    false
  );

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_org_id,
    v_uid,
    CASE WHEN public.is_platform_admin() THEN 'PLATFORM_ADMIN' ELSE 'OWNER' END,
    'ORGANIZATION_CREATED',
    'organization',
    v_org_id,
    jsonb_build_object('category', p_category, 'slug', v_candidate_slug, 'initial_subscription_status', 'UNPAID')
  );

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'branch_id', v_branch_id,
    'slug', v_candidate_slug
  );
END;
$$;

-- =============================================================================
-- 4. DRAFT PROGRAM ALLOWED BEFORE PAYMENT; PUBLISHING STRICTLY LOCKED TO ACTIVE SUB
-- =============================================================================

CREATE OR REPLACE FUNCTION public.enforce_loyalty_program_plan_limits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org_status text;
  v_max_programs integer := 1;
  v_active_count integer := 0;
  v_needs_limit_check boolean := false;
  v_needs_operational_check boolean := false;
BEGIN
  IF NEW.deleted_at IS NOT NULL OR NEW.status = 'ARCHIVED' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_needs_limit_check := true;
    v_needs_operational_check := (NEW.status = 'PUBLISHED');
  ELSE
    IF OLD.deleted_at IS NOT NULL OR OLD.status = 'ARCHIVED' THEN
      v_needs_limit_check := true;
    END IF;
    IF NEW.status = 'PUBLISHED' AND OLD.status IS DISTINCT FROM 'PUBLISHED' THEN
      v_needs_operational_check := true;
    END IF;
  END IF;

  -- Serialize concurrent program creation/publishing requests for the same organization
  SELECT status INTO v_org_status
  FROM public.organizations
  WHERE id = NEW.organization_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_org_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'ORGANIZATION_SUSPENDED' USING ERRCODE = '42501';
  END IF;

  IF v_needs_operational_check AND NOT public.is_subscription_operational(NEW.organization_id) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE' USING ERRCODE = 'P0001';
  END IF;

  IF v_needs_limit_check THEN
    SELECT COALESCE(p.max_loyalty_programs, 1)
    INTO v_max_programs
    FROM public.subscriptions s
    LEFT JOIN public.plans p
      ON p.id = s.plan_id OR p.code = s.plan_code
    WHERE s.organization_id = NEW.organization_id
    LIMIT 1;

    v_max_programs := COALESCE(v_max_programs, 1);

    SELECT count(*)::integer
    INTO v_active_count
    FROM public.loyalty_programs lp
    WHERE lp.organization_id = NEW.organization_id
      AND lp.deleted_at IS NULL
      AND lp.status <> 'ARCHIVED'
      AND lp.id <> NEW.id;

    IF v_active_count >= v_max_programs THEN
      RAISE EXCEPTION 'PROGRAM_LIMIT_REACHED:%', v_max_programs USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- =============================================================================
-- 5. ADMIN PAYMENT APPROVAL: DIRECT SUBSCRIPTION UNLOCK (NO EMAIL INVITE NEEDED)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.admin_approve_payment_request(
  p_payment_request_id uuid,
  p_invitation_token_digest text DEFAULT NULL,
  p_note text DEFAULT NULL,
  p_verified_bank_tx_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pr public.payment_requests%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_app public.merchant_applications%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_existing_payment public.payments%ROWTYPE;
  v_existing_inv public.merchant_invitations%ROWTYPE;
  v_payment_id uuid;
  v_inv_id uuid;
  v_prev_status text;
  v_base_time timestamptz;
  v_new_start timestamptz;
  v_new_end timestamptz;
  v_event_type text;
  v_verified_tx text;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pr
  FROM public.payment_requests
  WHERE id = p_payment_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_REQUEST_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_pr.status = 'APPROVED' THEN
    SELECT * INTO v_existing_payment FROM public.payments WHERE payment_request_id = v_pr.id;
    SELECT * INTO v_existing_inv FROM public.merchant_invitations WHERE payment_id = v_existing_payment.id;
    RETURN jsonb_build_object(
      'payment_request_id', v_pr.id,
      'payment_id', v_existing_payment.id,
      'purpose', v_pr.purpose,
      'application_id', v_pr.application_id,
      'organization_id', v_pr.organization_id,
      'invitation_id', v_existing_inv.id,
      'idempotent_replay', true
    );
  END IF;

  IF v_pr.status NOT IN ('PENDING_VERIFICATION', 'SUBMITTED', 'CORRECTION_REQUIRED') THEN
    RAISE EXCEPTION 'PAYMENT_REQUEST_ALREADY_FINALIZED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = v_pr.plan_id;

  v_verified_tx := COALESCE(
    NULLIF(upper(regexp_replace(trim(COALESCE(p_verified_bank_tx_id, '')), '[^A-Za-z0-9]+', '', 'g')), ''),
    v_pr.transaction_reference_normalized
  );

  IF v_verified_tx IS NULL OR length(v_verified_tx) < 3 THEN
    RAISE EXCEPTION 'VERIFIED_BANK_TX_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE (payment_method = v_pr.payment_method AND transaction_reference_normalized = v_pr.transaction_reference_normalized)
       OR verified_bank_transaction_id = v_verified_tx
       OR (payment_method = v_pr.payment_method AND transaction_reference_normalized = v_verified_tx)
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_TRANSACTION_REFERENCE' USING ERRCODE = '23505';
  END IF;

  v_payment_id := gen_random_uuid();
  INSERT INTO public.payments (
    id,
    payment_request_id,
    application_id,
    organization_id,
    subscription_id,
    plan_id,
    plan_code,
    amount,
    currency,
    payment_method,
    transaction_reference_normalized,
    verified_bank_transaction_id,
    transfer_date,
    paid_at,
    verified_by,
    metadata
  )
  VALUES (
    v_payment_id,
    v_pr.id,
    v_pr.application_id,
    v_pr.organization_id,
    v_pr.subscription_id,
    v_plan.id,
    v_plan.code,
    v_pr.expected_amount,
    v_pr.currency,
    v_pr.payment_method,
    v_pr.transaction_reference_normalized,
    v_verified_tx,
    v_pr.transfer_date,
    now(),
    v_uid,
    jsonb_build_object(
      'sender_name', v_pr.sender_name,
      'verified_bank_transaction_id', v_verified_tx,
      'note', NULLIF(trim(COALESCE(p_note, '')), '')
    )
  );

  UPDATE public.payment_requests
  SET status = 'APPROVED',
      verified_bank_transaction_id = v_verified_tx,
      verified_by = v_uid,
      verified_at = now(),
      rejection_reason = NULL,
      correction_note = NULL
  WHERE id = v_pr.id;

  -- Authenticated merchant account already exists (new simplified MVP flow)
  IF v_pr.organization_id IS NOT NULL THEN
    SELECT * INTO v_sub
    FROM public.subscriptions
    WHERE organization_id = v_pr.organization_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;

    v_prev_status := v_sub.status;
    v_new_start := now();
    IF v_sub.status = 'ACTIVE' AND v_sub.current_period_ends_at IS NOT NULL AND v_sub.current_period_ends_at > now() THEN
      v_base_time := v_sub.current_period_ends_at;
      v_event_type := 'EARLY_RENEWAL_EXTENDED';
    ELSIF v_prev_status IN ('UNPAID', 'PENDING_PAYMENT', 'PENDING_ACTIVATION') THEN
      v_base_time := now();
      v_event_type := 'ACTIVATED';
    ELSE
      v_base_time := now();
      v_event_type := 'RENEWED';
    END IF;

    v_new_end := v_base_time + make_interval(months => COALESCE(v_plan.billing_period_months, 1));

    UPDATE public.subscriptions
    SET
      plan_id = v_plan.id,
      plan_code = v_plan.code,
      status = 'ACTIVE',
      starts_at = COALESCE(starts_at, v_new_start),
      current_period_starts_at = v_new_start,
      current_period_ends_at = v_new_end,
      billing_provider = 'INSTAPAY',
      last_confirmed_payment_id = v_payment_id,
      is_complimentary = false,
      complimentary_reason = NULL,
      expired_at = NULL,
      suspended_at = NULL,
      suspension_reason = NULL,
      cancelled_at = NULL,
      renewal_reminder_7d_sent_at = NULL,
      renewal_reminder_3d_sent_at = NULL,
      updated_by = v_uid
    WHERE id = v_sub.id;

    INSERT INTO public.subscription_history (
      subscription_id,
      organization_id,
      plan_id,
      plan_code,
      payment_id,
      event_type,
      previous_status,
      new_status,
      period_starts_at,
      period_ends_at,
      actor_user_id,
      note
    )
    VALUES (
      v_sub.id,
      v_pr.organization_id,
      v_plan.id,
      v_plan.code,
      v_payment_id,
      v_event_type,
      v_prev_status,
      'ACTIVE',
      v_new_start,
      v_new_end,
      v_uid,
      NULLIF(trim(COALESCE(p_note, '')), '')
    );

    INSERT INTO public.audit_logs (
      organization_id,
      actor_user_id,
      actor_role,
      action,
      target_type,
      target_id,
      metadata
    )
    VALUES (
      v_pr.organization_id,
      v_uid,
      'PLATFORM_ADMIN',
      'ADMIN_APPROVED_MERCHANT_PAYMENT',
      'payment_request',
      v_pr.id,
      jsonb_build_object(
        'payment_id', v_payment_id,
        'purpose', v_pr.purpose,
        'plan_code', v_plan.code,
        'previous_status', v_prev_status,
        'new_period_ends_at', v_new_end,
        'verified_bank_transaction_id', v_verified_tx
      )
    );

    RETURN jsonb_build_object(
      'payment_request_id', v_pr.id,
      'payment_id', v_payment_id,
      'purpose', v_pr.purpose,
      'organization_id', v_pr.organization_id,
      'new_period_ends_at', v_new_end,
      'verified_bank_transaction_id', v_verified_tx,
      'idempotent_replay', false
    );
  END IF;

  -- Legacy unauthenticated application flow (preserved for existing historical applications)
  IF p_invitation_token_digest IS NULL OR length(trim(p_invitation_token_digest)) < 16 THEN
    RAISE EXCEPTION 'INVITATION_TOKEN_DIGEST_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_app
  FROM public.merchant_applications
  WHERE id = v_pr.application_id
  FOR UPDATE;

  UPDATE public.merchant_applications
  SET status = 'APPROVED',
      reviewed_by = v_uid,
      reviewed_at = now(),
      rejection_reason = NULL
  WHERE id = v_app.id;

  v_inv_id := gen_random_uuid();
  INSERT INTO public.merchant_invitations (
    id,
    application_id,
    payment_id,
    plan_id,
    email,
    token_digest,
    status,
    invited_by,
    expires_at
  )
  VALUES (
    v_inv_id,
    v_app.id,
    v_payment_id,
    v_plan.id,
    lower(v_app.email),
    p_invitation_token_digest,
    'PENDING',
    v_uid,
    now() + interval '7 days'
  );

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_APPROVED_APPLICATION_PAYMENT',
    'payment_request',
    v_pr.id,
    jsonb_build_object(
      'application_id', v_app.id,
      'payment_id', v_payment_id,
      'invitation_id', v_inv_id,
      'plan_code', v_plan.code,
      'verified_bank_transaction_id', v_verified_tx
    )
  );

  RETURN jsonb_build_object(
    'payment_request_id', v_pr.id,
    'payment_id', v_payment_id,
    'purpose', v_pr.purpose,
    'application_id', v_app.id,
    'invitation_id', v_inv_id,
    'owner_email', lower(v_app.email),
    'business_name', v_app.business_name,
    'verified_bank_transaction_id', v_verified_tx,
    'idempotent_replay', false
  );
END;
$$;

-- =============================================================================
-- 6. DIRECT ADMIN CONTROLS: COMPLIMENTARY ACCESS, SUSPEND, RESTORE
-- =============================================================================

CREATE OR REPLACE FUNCTION public.admin_grant_complimentary_subscription(
  p_organization_id uuid,
  p_expires_at timestamptz,
  p_reason text,
  p_plan_code text DEFAULT 'starter'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_prev_status text;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF length(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'COMPLIMENTARY_REASON_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF p_expires_at IS NULL OR p_expires_at <= now() THEN
    RAISE EXCEPTION 'INVALID_EXPIRATION_TIMESTAMP' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE code = COALESCE(NULLIF(trim(p_plan_code), ''), v_sub.plan_code) LIMIT 1;
  v_prev_status := v_sub.status;

  UPDATE public.subscriptions
  SET
    status = 'ACTIVE',
    plan_id = COALESCE(v_plan.id, plan_id),
    plan_code = COALESCE(v_plan.code, plan_code),
    starts_at = COALESCE(starts_at, now()),
    current_period_starts_at = now(),
    current_period_ends_at = p_expires_at,
    is_complimentary = true,
    complimentary_reason = v_clean_reason,
    complimentary_granted_by = v_uid,
    complimentary_granted_at = now(),
    expired_at = NULL,
    suspended_at = NULL,
    suspension_reason = NULL,
    cancelled_at = NULL,
    billing_provider = 'MANUAL',
    updated_by = v_uid
  WHERE id = v_sub.id;

  -- Notice: NEVER creates a fake payments row or collected revenue!
  INSERT INTO public.subscription_history (
    subscription_id,
    organization_id,
    plan_id,
    plan_code,
    event_type,
    previous_status,
    new_status,
    period_starts_at,
    period_ends_at,
    actor_user_id,
    note
  )
  VALUES (
    v_sub.id,
    p_organization_id,
    COALESCE(v_plan.id, v_sub.plan_id),
    COALESCE(v_plan.code, v_sub.plan_code, 'starter'),
    'COMPLIMENTARY_GRANTED',
    v_prev_status,
    'ACTIVE',
    now(),
    p_expires_at,
    v_uid,
    'Complimentary: ' || v_clean_reason
  );

  INSERT INTO public.audit_logs (
    organization_id,
    actor_user_id,
    actor_role,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    p_organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_GRANTED_COMPLIMENTARY_SUBSCRIPTION',
    'subscription',
    v_sub.id,
    jsonb_build_object(
      'previous_status', v_prev_status,
      'expires_at', p_expires_at,
      'reason', v_clean_reason,
      'is_complimentary', true
    )
  );

  RETURN jsonb_build_object(
    'subscription_id', v_sub.id,
    'status', 'ACTIVE',
    'is_complimentary', true,
    'expires_at', p_expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_suspend_or_restore_subscription(
  p_organization_id uuid,
  p_action text,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_prev_status text;
  v_new_status text;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF p_action NOT IN ('SUSPEND', 'RESTORE') THEN
    RAISE EXCEPTION 'INVALID_ACTION' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  v_prev_status := v_sub.status;

  IF p_action = 'SUSPEND' THEN
    IF length(v_clean_reason) < 3 THEN
      RAISE EXCEPTION 'SUSPENSION_REASON_REQUIRED' USING ERRCODE = '22023';
    END IF;
    v_new_status := 'SUSPENDED';

    UPDATE public.subscriptions
    SET
      status = 'SUSPENDED',
      suspended_at = now(),
      suspension_reason = v_clean_reason,
      updated_by = v_uid
    WHERE id = v_sub.id;
  ELSE
    -- Restore without silently extending or resetting expiration dates!
    IF v_sub.current_period_ends_at IS NOT NULL AND v_sub.current_period_ends_at > now() THEN
      v_new_status := 'ACTIVE';
    ELSIF v_sub.current_period_ends_at IS NOT NULL THEN
      v_new_status := 'EXPIRED';
    ELSE
      v_new_status := 'UNPAID';
    END IF;

    UPDATE public.subscriptions
    SET
      status = v_new_status,
      suspended_at = NULL,
      suspension_reason = NULL,
      updated_by = v_uid
    WHERE id = v_sub.id;
  END IF;

  INSERT INTO public.subscription_history (
    subscription_id,
    organization_id,
    plan_id,
    plan_code,
    event_type,
    previous_status,
    new_status,
    period_starts_at,
    period_ends_at,
    actor_user_id,
    note
  )
  VALUES (
    v_sub.id,
    p_organization_id,
    v_sub.plan_id,
    COALESCE(v_sub.plan_code, 'starter'),
    CASE WHEN p_action = 'SUSPEND' THEN 'SUSPENDED' ELSE 'RESTORED' END,
    v_prev_status,
    v_new_status,
    v_sub.current_period_starts_at,
    v_sub.current_period_ends_at,
    v_uid,
    NULLIF(v_clean_reason, '')
  );

  INSERT INTO public.audit_logs (
    organization_id,
    actor_user_id,
    actor_role,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    p_organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    CASE WHEN p_action = 'SUSPEND' THEN 'ADMIN_SUSPENDED_SUBSCRIPTION' ELSE 'ADMIN_RESTORED_SUBSCRIPTION' END,
    'subscription',
    v_sub.id,
    jsonb_build_object(
      'previous_status', v_prev_status,
      'new_status', v_new_status,
      'reason', NULLIF(v_clean_reason, '')
    )
  );

  RETURN jsonb_build_object(
    'subscription_id', v_sub.id,
    'previous_status', v_prev_status,
    'new_status', v_new_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_organization_status(
  p_organization_id uuid,
  p_status text,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org public.organizations%ROWTYPE;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('ACTIVE', 'SUSPENDED') THEN
    RAISE EXCEPTION 'INVALID_ORGANIZATION_STATUS' USING ERRCODE = '22023';
  END IF;

  IF p_status = 'SUSPENDED' AND length(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'SUSPENSION_REASON_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.organizations
  SET
    status = p_status,
    suspended_at = CASE WHEN p_status = 'SUSPENDED' THEN now() ELSE NULL END,
    suspended_by = CASE WHEN p_status = 'SUSPENDED' THEN v_uid ELSE NULL END,
    suspension_reason = CASE WHEN p_status = 'SUSPENDED' THEN v_clean_reason ELSE NULL END
  WHERE id = p_organization_id;

  INSERT INTO public.audit_logs (
    organization_id,
    actor_user_id,
    actor_role,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    p_organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    CASE WHEN p_status = 'SUSPENDED' THEN 'ADMIN_SUSPENDED_ORGANIZATION' ELSE 'ADMIN_RESTORED_ORGANIZATION' END,
    'organization',
    p_organization_id,
    jsonb_build_object(
      'previous_status', v_org.status,
      'new_status', p_status,
      'reason', NULLIF(v_clean_reason, '')
    )
  );

  RETURN jsonb_build_object(
    'organization_id', p_organization_id,
    'previous_status', v_org.status,
    'new_status', p_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_grant_complimentary_subscription(uuid, timestamptz, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_grant_complimentary_subscription(uuid, timestamptz, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_suspend_or_restore_subscription(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_suspend_or_restore_subscription(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_organization_status(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_organization_status(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_subscription(
  p_organization_id uuid,
  p_status text,
  p_plan_code text DEFAULT 'starter',
  p_period_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_prev_status text;
  v_new_end timestamptz;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('UNPAID', 'PENDING_PAYMENT', 'PENDING_ACTIVATION', 'TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED', 'CANCELLED') THEN
    RAISE EXCEPTION 'INVALID_SUBSCRIPTION_STATUS' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE code = COALESCE(NULLIF(trim(p_plan_code), ''), v_sub.plan_code) LIMIT 1;
  v_prev_status := v_sub.status;

  IF p_status = 'ACTIVE' THEN
    v_new_end := CASE
      WHEN v_sub.status = 'ACTIVE' AND v_sub.current_period_ends_at IS NOT NULL AND v_sub.current_period_ends_at > now()
        THEN v_sub.current_period_ends_at + make_interval(days => GREATEST(COALESCE(p_period_days, 30), 1))
      ELSE now() + make_interval(days => GREATEST(COALESCE(p_period_days, 30), 1))
    END;
  ELSIF p_status = 'EXPIRED' THEN
    v_new_end := now() - interval '1 second';
  ELSIF p_status IN ('UNPAID', 'PENDING_PAYMENT') THEN
    v_new_end := NULL;
  ELSE
    v_new_end := v_sub.current_period_ends_at;
  END IF;

  UPDATE public.subscriptions
  SET
    status = p_status,
    plan_id = COALESCE(v_plan.id, plan_id),
    plan_code = COALESCE(v_plan.code, plan_code),
    starts_at = CASE WHEN p_status = 'ACTIVE' THEN COALESCE(starts_at, now()) ELSE starts_at END,
    current_period_starts_at = CASE WHEN p_status = 'ACTIVE' THEN COALESCE(current_period_starts_at, now()) ELSE current_period_starts_at END,
    current_period_ends_at = v_new_end,
    expired_at = CASE WHEN p_status = 'EXPIRED' THEN now() ELSE NULL END,
    suspended_at = CASE WHEN p_status = 'SUSPENDED' THEN now() ELSE NULL END,
    cancelled_at = CASE WHEN p_status = 'CANCELLED' THEN now() ELSE NULL END,
    billing_provider = COALESCE(billing_provider, 'MANUAL'),
    updated_by = v_uid
  WHERE id = v_sub.id
  RETURNING * INTO v_sub;

  INSERT INTO public.subscription_history (
    subscription_id,
    organization_id,
    plan_id,
    plan_code,
    event_type,
    previous_status,
    new_status,
    period_starts_at,
    period_ends_at,
    actor_user_id,
    note
  )
  VALUES (
    v_sub.id,
    p_organization_id,
    v_sub.plan_id,
    COALESCE(v_sub.plan_code, 'starter'),
    'ADMIN_UPDATED',
    v_prev_status,
    p_status,
    v_sub.current_period_starts_at,
    v_sub.current_period_ends_at,
    v_uid,
    'Manual admin status update'
  );

  INSERT INTO public.audit_logs (
    organization_id,
    actor_user_id,
    actor_role,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    p_organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_UPDATED_SUBSCRIPTION',
    'subscription',
    v_sub.id,
    jsonb_build_object(
      'previous_status', v_prev_status,
      'new_status', p_status,
      'plan_code', v_sub.plan_code,
      'period_ends_at', v_sub.current_period_ends_at
    )
  );

  RETURN jsonb_build_object(
    'subscription_id', v_sub.id,
    'status', v_sub.status,
    'current_period_ends_at', v_sub.current_period_ends_at
  );
END;
$$;
