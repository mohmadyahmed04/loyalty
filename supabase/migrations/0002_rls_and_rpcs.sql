-- Loyalty Studio MVP V1 — Row Level Security, Storage Policies, and Transactional RPCs

-- =============================================================================
-- 1. AUTH PROFILE SYNC & ROLE PROTECTION
-- =============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name, preferred_locale)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    CASE
      WHEN (NEW.raw_user_meta_data->>'preferred_locale') IN ('en', 'ar')
        THEN NEW.raw_user_meta_data->>'preferred_locale'
      ELSE 'en'
    END
  )
  ON CONFLICT (user_id) DO UPDATE
    SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Prevent users from self-promoting to PLATFORM_ADMIN
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.platform_role IS DISTINCT FROM OLD.platform_role THEN
    IF current_user NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Cannot modify platform_role directly' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_protect_profile_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

-- =============================================================================
-- 2. AUTHORIZATION & TENANT ISOLATION HELPERS
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_id = auth.uid()
      AND platform_role = 'PLATFORM_ADMIN'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships om
    JOIN public.organizations o ON o.id = om.organization_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
      AND om.status = 'ACTIVE'
      AND o.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_owner(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships om
    JOIN public.organizations o ON o.id = om.organization_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
      AND om.role = 'OWNER'
      AND om.status = 'ACTIVE'
      AND o.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_subscription_operational(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    JOIN public.subscriptions s ON s.organization_id = o.id
    WHERE o.id = p_org_id
      AND o.status = 'ACTIVE'
      AND o.deleted_at IS NULL
      AND (
        (s.status = 'ACTIVE' AND (s.current_period_ends_at IS NULL OR s.current_period_ends_at > now()))
        OR (s.status = 'TRIAL' AND s.trial_ends_at > now())
      )
  );
$$;

-- =============================================================================
-- 3. ENABLE & FORCE ROW LEVEL SECURITY ON ALL TABLES
-- =============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.join_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.digital_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.branches FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE public.staff_invitations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.card_templates FORCE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_programs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.program_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.join_links FORCE ROW LEVEL SECURITY;
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.digital_cards FORCE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_ledger FORCE ROW LEVEL SECURITY;
ALTER TABLE public.rewards FORCE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records FORCE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_buckets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY profiles_select_self_or_admin ON public.profiles
  FOR SELECT USING (user_id = auth.uid() OR public.is_platform_admin());

CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Organizations
CREATE POLICY organizations_select_member_or_admin ON public.organizations
  FOR SELECT USING (public.is_org_member(id) OR public.is_platform_admin());

CREATE POLICY organizations_update_owner ON public.organizations
  FOR UPDATE USING (public.is_org_owner(id)) WITH CHECK (public.is_org_owner(id));

-- Branches
CREATE POLICY branches_select_member ON public.branches
  FOR SELECT USING (public.is_org_member(organization_id));

CREATE POLICY branches_manage_owner ON public.branches
  FOR ALL USING (public.is_org_owner(organization_id)) WITH CHECK (public.is_org_owner(organization_id));

-- Memberships
CREATE POLICY memberships_select_self_or_owner ON public.organization_memberships
  FOR SELECT USING (user_id = auth.uid() OR public.is_org_owner(organization_id));

CREATE POLICY memberships_manage_staff_owner ON public.organization_memberships
  FOR UPDATE USING (public.is_org_owner(organization_id) AND role = 'STAFF')
  WITH CHECK (public.is_org_owner(organization_id) AND role = 'STAFF');

CREATE POLICY memberships_delete_staff_owner ON public.organization_memberships
  FOR DELETE USING (public.is_org_owner(organization_id) AND role = 'STAFF');

-- Staff Invitations (Owner only)
CREATE POLICY staff_invitations_owner_all ON public.staff_invitations
  FOR ALL USING (public.is_org_owner(organization_id)) WITH CHECK (public.is_org_owner(organization_id));

-- Card Templates (public read active, admin write)
CREATE POLICY card_templates_public_select ON public.card_templates
  FOR SELECT USING (is_active = true OR public.is_platform_admin());

CREATE POLICY card_templates_admin_all ON public.card_templates
  FOR ALL USING (public.is_platform_admin()) WITH CHECK (public.is_platform_admin());

-- Loyalty Programs (members read, owners write)
CREATE POLICY loyalty_programs_select_member ON public.loyalty_programs
  FOR SELECT USING (public.is_org_member(organization_id));

CREATE POLICY loyalty_programs_insert_owner ON public.loyalty_programs
  FOR INSERT WITH CHECK (public.is_org_owner(organization_id));

CREATE POLICY loyalty_programs_update_owner ON public.loyalty_programs
  FOR UPDATE USING (public.is_org_owner(organization_id)) WITH CHECK (public.is_org_owner(organization_id));

-- Program Versions (members read; mutations only via RPC)
CREATE POLICY program_versions_select_member ON public.program_versions
  FOR SELECT USING (public.is_org_member(organization_id));

-- Join Links (members read, owners update active flag)
CREATE POLICY join_links_select_member ON public.join_links
  FOR SELECT USING (public.is_org_member(organization_id));

CREATE POLICY join_links_update_owner ON public.join_links
  FOR UPDATE USING (public.is_org_owner(organization_id)) WITH CHECK (public.is_org_owner(organization_id));

-- Customers (strictly OWNER only for bulk reads; staff uses bounded lookup RPC)
CREATE POLICY customers_select_owner ON public.customers
  FOR SELECT USING (public.is_org_owner(organization_id));

-- Loyalty Accounts (members read, mutations via RPC only)
CREATE POLICY loyalty_accounts_select_member ON public.loyalty_accounts
  FOR SELECT USING (public.is_org_member(organization_id));

-- Digital Cards (owner read metadata only; sensitive token digests never queried directly by staff)
CREATE POLICY digital_cards_select_owner ON public.digital_cards
  FOR SELECT USING (public.is_org_owner(organization_id));

-- Loyalty Events & Ledger & Rewards (members read permitted history, mutations via RPC only)
CREATE POLICY loyalty_events_select_member ON public.loyalty_events
  FOR SELECT USING (public.is_org_member(organization_id));

CREATE POLICY loyalty_ledger_select_member ON public.loyalty_ledger
  FOR SELECT USING (public.is_org_member(organization_id));

CREATE POLICY rewards_select_member ON public.rewards
  FOR SELECT USING (public.is_org_member(organization_id));

-- Subscriptions (OWNER or PLATFORM_ADMIN only; Staff MUST NOT access subscription info)
CREATE POLICY subscriptions_select_owner_or_admin ON public.subscriptions
  FOR SELECT USING (public.is_org_owner(organization_id) OR public.is_platform_admin());

-- Consent Records (OWNER only)
CREATE POLICY consent_records_select_owner ON public.consent_records
  FOR SELECT USING (public.is_org_owner(organization_id));

-- Audit Logs (OWNER for own org, PLATFORM_ADMIN for all)
CREATE POLICY audit_logs_select_owner_or_admin ON public.audit_logs
  FOR SELECT USING (
    (organization_id IS NOT NULL AND public.is_org_owner(organization_id))
    OR public.is_platform_admin()
  );

-- Explicit table privilege hardening: never allow direct table writes to transactional/ledger tables
REVOKE INSERT, UPDATE, DELETE ON public.loyalty_accounts FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.digital_cards FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.loyalty_events FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.loyalty_ledger FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.rewards FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.subscriptions FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.consent_records FROM anon, authenticated;
REVOKE ALL ON public.rate_limit_buckets FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.program_versions FROM anon, authenticated;
REVOKE INSERT, DELETE ON public.organizations FROM anon, authenticated;
REVOKE INSERT ON public.organization_memberships FROM anon, authenticated;

-- =============================================================================
-- 4. STORAGE BUCKETS & POLICIES (Supabase Storage for Merchant Logos & Card Assets)
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'merchant-assets',
      'merchant-assets',
      false,
      2097152,
      ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
    )
    ON CONFLICT (id) DO UPDATE
      SET public = false,
          file_size_limit = 2097152,
          allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS merchant_assets_owner_select ON storage.objects;
    DROP POLICY IF EXISTS merchant_assets_owner_insert ON storage.objects;
    DROP POLICY IF EXISTS merchant_assets_owner_update ON storage.objects;
    DROP POLICY IF EXISTS merchant_assets_owner_delete ON storage.objects;

    CREATE POLICY merchant_assets_owner_select ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'merchant-assets'
        AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
        AND public.is_org_member(split_part(name, '/', 1)::uuid)
      );

    CREATE POLICY merchant_assets_owner_insert ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'merchant-assets'
        AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
        AND public.is_org_owner(split_part(name, '/', 1)::uuid)
      );

    CREATE POLICY merchant_assets_owner_update ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'merchant-assets'
        AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
        AND public.is_org_owner(split_part(name, '/', 1)::uuid)
      );

    CREATE POLICY merchant_assets_owner_delete ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'merchant-assets'
        AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
        AND public.is_org_owner(split_part(name, '/', 1)::uuid)
      );
  END IF;
END $$;

-- =============================================================================
-- 5. RATE LIMITING & TRANSACTIONAL POSTGRESQL RPCS
-- =============================================================================

CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_max_requests integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_window interval := make_interval(secs => GREATEST(p_window_seconds, 1));
  v_row public.rate_limit_buckets%ROWTYPE;
BEGIN
  INSERT INTO public.rate_limit_buckets (bucket_key, window_start, request_count, updated_at)
  VALUES (p_bucket_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
    SET
      request_count = CASE
        WHEN rate_limit_buckets.window_start + v_window <= v_now THEN 1
        ELSE rate_limit_buckets.request_count + 1
      END,
      window_start = CASE
        WHEN rate_limit_buckets.window_start + v_window <= v_now THEN v_now
        ELSE rate_limit_buckets.window_start
      END,
      updated_at = v_now
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'allowed', v_row.request_count <= p_max_requests,
    'count', v_row.request_count,
    'remaining', GREATEST(p_max_requests - v_row.request_count, 0),
    'reset_at', v_row.window_start + v_window
  );
END;
$$;

-- Create Merchant Organization + Default Branch + Owner Membership + 14-day Trial
CREATE OR REPLACE FUNCTION public.create_merchant_organization(
  p_name text,
  p_slug text,
  p_category text,
  p_address text DEFAULT NULL,
  p_phone_e164 text DEFAULT NULL,
  p_preferred_language text DEFAULT 'en',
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
  v_org_id uuid;
  v_branch_id uuid;
  v_clean_slug text;
  v_candidate_slug text;
  v_suffix integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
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

  INSERT INTO public.organizations (
    name, slug, category, address, phone_e164, preferred_language, logo_url, logo_storage_path
  )
  VALUES (
    trim(p_name),
    v_candidate_slug,
    p_category,
    NULLIF(trim(COALESCE(p_address, '')), ''),
    NULLIF(trim(COALESCE(p_phone_e164, '')), ''),
    CASE WHEN p_preferred_language IN ('en', 'ar') THEN p_preferred_language ELSE 'en' END,
    NULLIF(trim(COALESCE(p_logo_url, '')), ''),
    NULLIF(trim(COALESCE(p_logo_storage_path, '')), '')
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

  INSERT INTO public.subscriptions (organization_id, plan_code, status, trial_starts_at, trial_ends_at)
  VALUES (v_org_id, 'starter_trial', 'TRIAL', now(), now() + interval '14 days');

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_org_id,
    v_uid,
    'OWNER',
    'ORGANIZATION_CREATED',
    'organization',
    v_org_id,
    jsonb_build_object('category', p_category, 'slug', v_candidate_slug)
  );

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'branch_id', v_branch_id,
    'slug', v_candidate_slug
  );
END;
$$;

-- Publish Loyalty Program (handles visual-only updates vs rule-version bumps)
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
  v_version_id uuid;
  v_version_num integer;
  v_rules_changed boolean := true;
  v_slug text;
  v_base_slug text;
  v_counter integer := 0;
  v_min_purchase numeric(10, 2);
  v_exp_days integer;
  v_welcome boolean;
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

  v_rules_payload := jsonb_build_object(
    'requiredVisits', (v_prog.draft_offer_config->>'requiredVisits')::integer,
    'stampsPerVisit', (v_prog.draft_offer_config->>'stampsPerVisit')::integer,
    'rewardTitle', trim(v_prog.draft_offer_config->>'rewardTitle'),
    'rewardDescription', trim(v_prog.draft_offer_config->>'rewardDescription'),
    'minimumPurchaseAmount', v_min_purchase,
    'rewardExpirationDays', v_exp_days,
    'welcomeStamp', v_welcome,
    'termsAndConditions', trim(COALESCE(v_prog.draft_offer_config->>'termsAndConditions', ''))
  );

  v_rules_hash := encode(sha256(convert_to(v_rules_payload::text, 'UTF8')), 'hex');

  IF v_prog.active_version_id IS NOT NULL THEN
    SELECT * INTO v_active_ver FROM public.program_versions WHERE id = v_prog.active_version_id;
    IF FOUND AND v_active_ver.rules_hash = v_rules_hash THEN
      v_rules_changed := false;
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
      v_rules_hash,
      v_uid
    )
    RETURNING id INTO v_version_id;
  ELSE
    -- Design-only update on existing published version; preserves rules & customer progress
    v_version_id := v_active_ver.id;
    v_version_num := v_active_ver.version_number;
    UPDATE public.program_versions
    SET design_config = v_prog.draft_design_config,
        offer_config = v_prog.draft_offer_config,
        program_name = trim(v_prog.draft_offer_config->>'programName'),
        offer_title = trim(v_prog.draft_offer_config->>'offerTitle')
    WHERE id = v_version_id;
  END IF;

  -- Generate or preserve public slug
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
    jsonb_build_object('version_number', v_version_num, 'public_slug', v_slug, 'rules_changed', v_rules_changed)
  );

  RETURN jsonb_build_object(
    'program_id', v_prog.id,
    'version_id', v_version_id,
    'version_number', v_version_num,
    'public_slug', v_slug,
    'rules_changed', v_rules_changed
  );
END;
$$;

-- Pause, Resume, or Archive Program
CREATE OR REPLACE FUNCTION public.set_program_status(
  p_program_id uuid,
  p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prog public.loyalty_programs%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  IF p_status NOT IN ('PUBLISHED', 'PAUSED', 'ARCHIVED') THEN
    RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_prog FROM public.loyalty_programs WHERE id = p_program_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROGRAM_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_org_owner(v_prog.organization_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_prog.active_version_id IS NULL THEN
    RAISE EXCEPTION 'PROGRAM_NEVER_PUBLISHED' USING ERRCODE = 'P0001';
  END IF;

  IF v_prog.status = 'ARCHIVED' AND p_status <> 'ARCHIVED' THEN
    RAISE EXCEPTION 'ARCHIVED_PROGRAM_IMMUTABLE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.loyalty_programs
  SET status = p_status
  WHERE id = p_program_id;

  UPDATE public.join_links
  SET is_active = (p_status = 'PUBLISHED')
  WHERE program_id = p_program_id AND organization_id = v_prog.organization_id;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_prog.organization_id,
    v_uid,
    'OWNER',
    'PROGRAM_STATUS_CHANGED',
    'loyalty_program',
    p_program_id,
    jsonb_build_object('previous_status', v_prog.status, 'new_status', p_status)
  );

  RETURN jsonb_build_object('program_id', p_program_id, 'status', p_status);
END;
$$;

-- Public Join Page Read (minimal safe projection, never exposes customer counts or PII)
CREATE OR REPLACE FUNCTION public.get_public_join_program(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'program_id', lp.id,
    'organization_id', o.id,
    'slug', jl.slug,
    'program_status', lp.status,
    'organization_status', o.status,
    'enrollment_open', (
      jl.is_active = true
      AND lp.status = 'PUBLISHED'
      AND lp.deleted_at IS NULL
      AND o.status = 'ACTIVE'
      AND o.deleted_at IS NULL
      AND public.is_subscription_operational(o.id)
    ),
    'organization', jsonb_build_object(
      'name', o.name,
      'category', o.category,
      'logo_url', o.logo_url,
      'address', o.address,
      'phone_e164', o.phone_e164,
      'preferred_language', o.preferred_language
    ),
    'version', jsonb_build_object(
      'id', pv.id,
      'version_number', pv.version_number,
      'program_name', pv.program_name,
      'offer_title', pv.offer_title,
      'reward_title', pv.reward_title,
      'reward_description', pv.reward_description,
      'required_stamps', pv.required_stamps,
      'stamps_per_visit', pv.stamps_per_visit,
      'minimum_purchase_amount', pv.minimum_purchase_amount,
      'terms_and_conditions', pv.terms_and_conditions,
      'reward_expiration_days', pv.reward_expiration_days,
      'welcome_stamp', pv.welcome_stamp,
      'design_config', pv.design_config
    )
  ) INTO v_result
  FROM public.join_links jl
  JOIN public.loyalty_programs lp ON lp.id = jl.program_id AND lp.organization_id = jl.organization_id
  JOIN public.program_versions pv ON pv.id = lp.active_version_id AND pv.organization_id = lp.organization_id
  JOIN public.organizations o ON o.id = lp.organization_id
  WHERE jl.slug = lower(trim(p_slug))
    AND lp.deleted_at IS NULL
    AND o.deleted_at IS NULL;

  RETURN v_result;
END;
$$;

-- Customer Self-Enrollment + Digital Card Issuance
CREATE OR REPLACE FUNCTION public.enroll_customer_with_card(
  p_slug text,
  p_first_name text,
  p_last_name text,
  p_phone_e164 text,
  p_phone_masked text,
  p_privacy_consent boolean,
  p_marketing_consent boolean,
  p_access_token_digest text,
  p_scan_token_digest text,
  p_card_code text,
  p_idempotency_key text,
  p_ip_hash text DEFAULT NULL,
  p_ua_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jl public.join_links%ROWTYPE;
  v_prog public.loyalty_programs%ROWTYPE;
  v_ver public.program_versions%ROWTYPE;
  v_existing_customer_id uuid;
  v_customer_id uuid;
  v_account_id uuid;
  v_card_id uuid;
  v_event_id uuid;
  v_initial_stamps integer;
BEGIN
  IF p_privacy_consent IS NOT TRUE THEN
    RAISE EXCEPTION 'PRIVACY_CONSENT_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_jl
  FROM public.join_links
  WHERE slug = lower(trim(p_slug)) AND is_active = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'JOIN_LINK_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_prog
  FROM public.loyalty_programs
  WHERE id = v_jl.program_id
    AND organization_id = v_jl.organization_id
    AND status = 'PUBLISHED'
    AND deleted_at IS NULL
  FOR SHARE;

  IF NOT FOUND OR v_prog.active_version_id IS NULL THEN
    RAISE EXCEPTION 'PROGRAM_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_subscription_operational(v_prog.organization_id) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_ver
  FROM public.program_versions
  WHERE id = v_prog.active_version_id AND organization_id = v_prog.organization_id;

  -- Serialize concurrent signups for the same org+phone without leaking existence
  PERFORM pg_advisory_xact_lock(hashtext(v_prog.organization_id::text || ':' || p_phone_e164));

  SELECT id INTO v_existing_customer_id
  FROM public.customers
  WHERE organization_id = v_prog.organization_id
    AND phone_e164 = p_phone_e164
    AND status <> 'ANONYMIZED'
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_existing_customer_id IS NOT NULL THEN
    -- Anti-enumeration & security: never return an existing customer's card or confirm existence to unauthenticated caller.
    -- Phone verification/OTP recovery is intentionally disabled until SMS OTP infrastructure is configured.
    RETURN jsonb_build_object(
      'outcome', 'VERIFICATION_REQUIRED'
    );
  END IF;

  INSERT INTO public.customers (
    organization_id,
    first_name,
    last_name,
    phone_e164,
    phone_masked,
    phone_verified,
    privacy_consent_at,
    marketing_consent,
    status
  )
  VALUES (
    v_prog.organization_id,
    trim(p_first_name),
    NULLIF(trim(COALESCE(p_last_name, '')), ''),
    p_phone_e164,
    p_phone_masked,
    false,
    now(),
    COALESCE(p_marketing_consent, false),
    'ACTIVE'
  )
  RETURNING id INTO v_customer_id;

  INSERT INTO public.consent_records (
    organization_id, customer_id, consent_type, granted, policy_version, source, ip_hash, user_agent_hash
  )
  VALUES
    (v_prog.organization_id, v_customer_id, 'PRIVACY', true, 'v1', 'WEB_ENROLLMENT', p_ip_hash, p_ua_hash),
    (v_prog.organization_id, v_customer_id, 'MARKETING', COALESCE(p_marketing_consent, false), 'v1', 'WEB_ENROLLMENT', p_ip_hash, p_ua_hash);

  v_initial_stamps := CASE WHEN v_ver.welcome_stamp THEN 1 ELSE 0 END;

  INSERT INTO public.loyalty_accounts (
    organization_id,
    customer_id,
    program_id,
    program_version_id,
    current_stamps,
    lifetime_stamps,
    total_visits,
    last_visit_at
  )
  VALUES (
    v_prog.organization_id,
    v_customer_id,
    v_prog.id,
    v_ver.id,
    v_initial_stamps,
    v_initial_stamps,
    0,
    NULL
  )
  RETURNING id INTO v_account_id;

  INSERT INTO public.digital_cards (
    organization_id,
    loyalty_account_id,
    channel,
    access_token_digest,
    scan_token_digest,
    card_code,
    status
  )
  VALUES (
    v_prog.organization_id,
    v_account_id,
    'WEB',
    p_access_token_digest,
    p_scan_token_digest,
    p_card_code,
    'ACTIVE'
  )
  RETURNING id INTO v_card_id;

  v_event_id := gen_random_uuid();

  INSERT INTO public.loyalty_events (
    id,
    organization_id,
    loyalty_account_id,
    program_version_id,
    event_type,
    idempotency_key,
    request_payload,
    result_payload
  )
  VALUES (
    v_event_id,
    v_prog.organization_id,
    v_account_id,
    v_ver.id,
    'ENROLL',
    p_idempotency_key,
    jsonb_build_object('slug', v_jl.slug),
    jsonb_build_object('initial_stamps', v_initial_stamps, 'required_stamps', v_ver.required_stamps)
  );

  IF v_ver.welcome_stamp THEN
    INSERT INTO public.loyalty_ledger (
      organization_id,
      loyalty_account_id,
      event_id,
      entry_type,
      stamps_delta,
      balance_after,
      metadata
    )
    VALUES (
      v_prog.organization_id,
      v_account_id,
      v_event_id,
      'WELCOME_STAMP',
      1,
      1,
      jsonb_build_object('reason', 'welcome_stamp')
    );
  END IF;

  UPDATE public.join_links
  SET scan_count = scan_count + 1
  WHERE id = v_jl.id;

  RETURN jsonb_build_object(
    'outcome', 'ENROLLED',
    'customer_id', v_customer_id,
    'loyalty_account_id', v_account_id,
    'digital_card_id', v_card_id,
    'current_stamps', v_initial_stamps,
    'required_stamps', v_ver.required_stamps
  );
END;
$$;

-- Customer Card Read by SHA-256 Digest of Opaque Access Token (remains readable even after subscription expiration)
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
  SELECT * INTO v_card
  FROM public.digital_cards
  WHERE access_token_digest = p_access_token_digest
    AND status = 'ACTIVE'
    AND channel = 'WEB';

  IF NOT FOUND THEN
    RETURN NULL;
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
      'created_at', dc.created_at,
      'last_viewed_at', now()
    ),
    'customer', jsonb_build_object(
      'first_name', c.first_name,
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
      'required_stamps', pv.required_stamps,
      'stamps_per_visit', pv.stamps_per_visit,
      'minimum_purchase_amount', pv.minimum_purchase_amount,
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
    'subscription_operational', public.is_subscription_operational(o.id),
    'rewards', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'reward_title', r.reward_title,
          'reward_description', r.reward_description,
          'status', r.status,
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
    AND o.deleted_at IS NULL;

  RETURN v_payload;
END;
$$;

-- Staff QR Resolution (strictly validates tenant membership)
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
      'required_stamps', pv.required_stamps,
      'stamps_per_visit', pv.stamps_per_visit,
      'reward_title', pv.reward_title,
      'reward_description', pv.reward_description,
      'minimum_purchase_amount', pv.minimum_purchase_amount
    ),
    'available_rewards', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'reward_title', r.reward_title,
          'reward_description', r.reward_description,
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

-- Staff Bounded Customer Lookup (prevents unrestricted customer list dump)
CREATE OR REPLACE FUNCTION public.search_customers_for_staff(
  p_organization_id uuid,
  p_query text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q text := trim(COALESCE(p_query, ''));
  v_results jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  IF NOT public.is_org_member(p_organization_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  IF length(v_q) < 2 THEN
    RAISE EXCEPTION 'QUERY_TOO_SHORT' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb) INTO v_results
  FROM (
    SELECT jsonb_build_object(
      'customer_id', c.id,
      'first_name', c.first_name,
      'last_name', c.last_name,
      'phone_masked', c.phone_masked,
      'loyalty_account_id', la.id,
      'program_id', lp.id,
      'program_name', pv.program_name,
      'current_stamps', la.current_stamps,
      'required_stamps', pv.required_stamps,
      'available_rewards_count', (
        SELECT count(*)
        FROM public.rewards r
        WHERE r.loyalty_account_id = la.id
          AND r.organization_id = la.organization_id
          AND r.status = 'AVAILABLE'
          AND (r.expires_at IS NULL OR r.expires_at > now())
      )
    ) AS row_data
    FROM public.customers c
    JOIN public.loyalty_accounts la ON la.customer_id = c.id AND la.organization_id = c.organization_id
    JOIN public.loyalty_programs lp ON lp.id = la.program_id AND lp.organization_id = la.organization_id
    JOIN public.program_versions pv ON pv.id = la.program_version_id AND pv.organization_id = la.organization_id
    WHERE c.organization_id = p_organization_id
      AND c.status = 'ACTIVE'
      AND c.deleted_at IS NULL
      AND (
        c.first_name ILIKE '%' || v_q || '%'
        OR COALESCE(c.last_name, '') ILIKE '%' || v_q || '%'
        OR c.phone_e164 LIKE '%' || regexp_replace(v_q, '[^0-9+]', '', 'g') || '%'
      )
    ORDER BY la.last_visit_at DESC NULLS LAST, c.created_at DESC
    LIMIT 10
  ) sub;

  RETURN v_results;
END;
$$;

-- Staff Lookup Account by ID (when selected via bounded staff search)
CREATE OR REPLACE FUNCTION public.get_loyalty_account_for_staff(p_loyalty_account_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_account public.loyalty_accounts%ROWTYPE;
  v_scan_digest text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_account FROM public.loyalty_accounts WHERE id = p_loyalty_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_org_member(v_account.organization_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  SELECT scan_token_digest INTO v_scan_digest
  FROM public.digital_cards
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND status = 'ACTIVE'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_scan_digest IS NULL THEN
    RAISE EXCEPTION 'ACTIVE_CARD_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  RETURN public.resolve_loyalty_card_for_staff(v_scan_digest);
END;
$$;

-- Atomic, Idempotent Visit & Stamp Recording with Cycle Reset & Reward Issuance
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
  v_branch_id uuid;
  v_stamps_delta integer;
  v_new_stamps integer;
  v_event_id uuid;
  v_reward_id uuid;
  v_rewards_created jsonb := '[]'::jsonb;
  v_cycles_completed integer := 0;
  v_next_version_id uuid;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
  END IF;

  -- Lock account row first to serialize concurrent scans/retries on this loyalty account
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

  -- Idempotency check AFTER acquiring account lock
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

  v_event_id := gen_random_uuid();
  v_new_stamps := v_account.current_stamps + v_stamps_delta;

  -- Pre-calculate completed cycles & result payload so loyalty_events is 100% immutable
  -- Simulate loop first or insert event after preparing rewards metadata
  WHILE v_new_stamps >= v_ver.required_stamps LOOP
    v_cycles_completed := v_cycles_completed + 1;
    v_new_stamps := v_new_stamps - v_ver.required_stamps;
  END LOOP;

  v_next_version_id := CASE
    WHEN v_cycles_completed > 0 AND v_prog.active_version_id IS NOT NULL THEN v_prog.active_version_id
    ELSE v_account.program_version_id
  END;

  v_result := jsonb_build_object(
    'event_id', v_event_id,
    'loyalty_account_id', v_account.id,
    'stamps_added', v_stamps_delta,
    'previous_stamps', v_account.current_stamps,
    'current_stamps', v_new_stamps,
    'required_stamps', v_ver.required_stamps,
    'total_visits', v_account.total_visits + 1,
    'rewards_earned_count', v_cycles_completed,
    'idempotent_replay', false
  );

  INSERT INTO public.loyalty_events (
    id,
    organization_id,
    loyalty_account_id,
    program_version_id,
    branch_id,
    actor_user_id,
    event_type,
    idempotency_key,
    request_payload,
    result_payload
  )
  VALUES (
    v_event_id,
    v_account.organization_id,
    v_account.id,
    v_ver.id,
    v_branch_id,
    v_uid,
    'VISIT_STAMP',
    p_idempotency_key,
    jsonb_build_object('purchase_amount', p_purchase_amount, 'stamps_override', p_stamps_override),
    v_result
  );

  -- Record visit stamp addition in immutable ledger
  INSERT INTO public.loyalty_ledger (
    organization_id,
    loyalty_account_id,
    event_id,
    branch_id,
    actor_user_id,
    entry_type,
    stamps_delta,
    balance_after,
    metadata
  )
  VALUES (
    v_account.organization_id,
    v_account.id,
    v_event_id,
    v_branch_id,
    v_uid,
    'VISIT_STAMP',
    v_stamps_delta,
    v_account.current_stamps + v_stamps_delta,
    jsonb_build_object('purchase_amount', p_purchase_amount)
  );

  -- Issue rewards and reset stamp cycle cleanly
  IF v_cycles_completed > 0 THEN
    DECLARE
      v_running_bal integer := v_account.current_stamps + v_stamps_delta;
      v_i integer;
    BEGIN
      FOR v_i IN 1..v_cycles_completed LOOP
        v_running_bal := v_running_bal - v_ver.required_stamps;
        v_reward_id := gen_random_uuid();

        INSERT INTO public.rewards (
          id,
          organization_id,
          loyalty_account_id,
          customer_id,
          program_id,
          program_version_id,
          issued_by_event_id,
          reward_title,
          reward_description,
          status,
          earned_at,
          expires_at
        )
        VALUES (
          v_reward_id,
          v_account.organization_id,
          v_account.id,
          v_account.customer_id,
          v_account.program_id,
          v_ver.id,
          v_event_id,
          v_ver.reward_title,
          v_ver.reward_description,
          'AVAILABLE',
          now(),
          CASE
            WHEN v_ver.reward_expiration_days IS NOT NULL
              THEN now() + make_interval(days => v_ver.reward_expiration_days)
            ELSE NULL
          END
        );

        INSERT INTO public.loyalty_ledger (
          organization_id,
          loyalty_account_id,
          event_id,
          branch_id,
          actor_user_id,
          entry_type,
          stamps_delta,
          balance_after,
          metadata
        )
        VALUES
        (
          v_account.organization_id,
          v_account.id,
          v_event_id,
          v_branch_id,
          v_uid,
          'CYCLE_RESET',
          -v_ver.required_stamps,
          v_running_bal,
          jsonb_build_object('cycle_reward_id', v_reward_id)
        ),
        (
          v_account.organization_id,
          v_account.id,
          v_event_id,
          v_branch_id,
          v_uid,
          'REWARD_ISSUED',
          0,
          v_running_bal,
          jsonb_build_object('reward_id', v_reward_id, 'reward_title', v_ver.reward_title)
        );

        v_rewards_created := v_rewards_created || jsonb_build_array(
          jsonb_build_object('id', v_reward_id, 'reward_title', v_ver.reward_title)
        );
      END LOOP;
    END;
  END IF;

  UPDATE public.loyalty_accounts
  SET
    current_stamps = v_new_stamps,
    lifetime_stamps = lifetime_stamps + v_stamps_delta,
    total_visits = total_visits + 1,
    last_visit_at = now(),
    program_version_id = v_next_version_id
  WHERE id = v_account.id;

  RETURN v_result || jsonb_build_object('rewards_created', v_rewards_created);
END;
$$;

-- Atomic, Idempotent, Single-Use Reward Redemption
CREATE OR REPLACE FUNCTION public.redeem_loyalty_reward(
  p_reward_id uuid,
  p_branch_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_reward public.rewards%ROWTYPE;
  v_account public.loyalty_accounts%ROWTYPE;
  v_member public.organization_memberships%ROWTYPE;
  v_existing_event public.loyalty_events%ROWTYPE;
  v_branch_id uuid;
  v_event_id uuid;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = p_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REWARD_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_member
  FROM public.organization_memberships
  WHERE organization_id = v_reward.organization_id
    AND user_id = v_uid
    AND status = 'ACTIVE';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE id = v_reward.loyalty_account_id
    AND organization_id = v_reward.organization_id
  FOR UPDATE;

  SELECT * INTO v_existing_event
  FROM public.loyalty_events
  WHERE organization_id = v_reward.organization_id
    AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_event.result_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  IF v_reward.status = 'REDEEMED' THEN
    RAISE EXCEPTION 'REWARD_ALREADY_REDEEMED' USING ERRCODE = 'P0001';
  END IF;

  IF v_reward.status <> 'AVAILABLE' THEN
    RAISE EXCEPTION 'REWARD_NOT_AVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_reward.expires_at IS NOT NULL AND v_reward.expires_at <= now() THEN
    UPDATE public.rewards SET status = 'EXPIRED' WHERE id = v_reward.id;
    RAISE EXCEPTION 'REWARD_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT id INTO v_branch_id
    FROM public.branches
    WHERE id = p_branch_id AND organization_id = v_reward.organization_id AND is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVALID_BRANCH' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_branch_id := COALESCE(
      v_member.default_branch_id,
      (SELECT id FROM public.branches WHERE organization_id = v_reward.organization_id AND is_default = true LIMIT 1)
    );
  END IF;

  v_event_id := gen_random_uuid();
  v_result := jsonb_build_object(
    'event_id', v_event_id,
    'reward_id', v_reward.id,
    'loyalty_account_id', v_account.id,
    'reward_title', v_reward.reward_title,
    'status', 'REDEEMED',
    'current_stamps', v_account.current_stamps,
    'idempotent_replay', false
  );

  INSERT INTO public.loyalty_events (
    id,
    organization_id,
    loyalty_account_id,
    program_version_id,
    branch_id,
    actor_user_id,
    event_type,
    idempotency_key,
    request_payload,
    result_payload
  )
  VALUES (
    v_event_id,
    v_reward.organization_id,
    v_account.id,
    v_reward.program_version_id,
    v_branch_id,
    v_uid,
    'REWARD_REDEEMED',
    p_idempotency_key,
    jsonb_build_object('reward_id', v_reward.id),
    v_result
  );

  UPDATE public.rewards
  SET
    status = 'REDEEMED',
    redeemed_at = now(),
    redeemed_by_user_id = v_uid,
    redeemed_branch_id = v_branch_id,
    redeemed_by_event_id = v_event_id
  WHERE id = v_reward.id;

  -- Never deduct stamps again during redemption
  INSERT INTO public.loyalty_ledger (
    organization_id,
    loyalty_account_id,
    event_id,
    branch_id,
    actor_user_id,
    entry_type,
    stamps_delta,
    balance_after,
    metadata
  )
  VALUES (
    v_reward.organization_id,
    v_account.id,
    v_event_id,
    v_branch_id,
    v_uid,
    'REWARD_REDEEMED',
    0,
    v_account.current_stamps,
    jsonb_build_object('reward_id', v_reward.id, 'reward_title', v_reward.reward_title)
  );

  RETURN v_result;
END;
$$;

-- Re-issue a personal digital card link (authorized staff/owner at counter recovery)
CREATE OR REPLACE FUNCTION public.reissue_digital_card(
  p_loyalty_account_id uuid,
  p_access_token_digest text,
  p_scan_token_digest text,
  p_card_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_account public.loyalty_accounts%ROWTYPE;
  v_card_id uuid;
  v_role text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_account FROM public.loyalty_accounts WHERE id = p_loyalty_account_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT role INTO v_role
  FROM public.organization_memberships
  WHERE organization_id = v_account.organization_id
    AND user_id = v_uid
    AND status = 'ACTIVE';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  UPDATE public.digital_cards
  SET status = 'REVOKED'
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND channel = 'WEB'
    AND status = 'ACTIVE';

  INSERT INTO public.digital_cards (
    organization_id,
    loyalty_account_id,
    channel,
    access_token_digest,
    scan_token_digest,
    card_code,
    status
  )
  VALUES (
    v_account.organization_id,
    v_account.id,
    'WEB',
    p_access_token_digest,
    p_scan_token_digest,
    p_card_code,
    'ACTIVE'
  )
  RETURNING id INTO v_card_id;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_account.organization_id,
    v_uid,
    v_role,
    'DIGITAL_CARD_REISSUED',
    'digital_card',
    v_card_id,
    jsonb_build_object('loyalty_account_id', v_account.id)
  );

  RETURN jsonb_build_object('digital_card_id', v_card_id, 'card_code', p_card_code);
END;
$$;

-- Customer Anonymization (Owner only, preserves aggregate ledger without PII)
CREATE OR REPLACE FUNCTION public.anonymize_customer(p_customer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cust public.customers%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_cust FROM public.customers WHERE id = p_customer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_org_owner(v_cust.organization_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  UPDATE public.customers
  SET
    first_name = 'Anonymized',
    last_name = NULL,
    phone_e164 = 'ANON-' || v_cust.id::text,
    phone_masked = '****',
    phone_verified = false,
    marketing_consent = false,
    status = 'ANONYMIZED',
    anonymized_at = now()
  WHERE id = v_cust.id;

  UPDATE public.digital_cards
  SET status = 'REVOKED'
  WHERE organization_id = v_cust.organization_id
    AND loyalty_account_id IN (
      SELECT id FROM public.loyalty_accounts WHERE customer_id = v_cust.id AND organization_id = v_cust.organization_id
    );

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_cust.organization_id,
    v_uid,
    'OWNER',
    'CUSTOMER_ANONYMIZED',
    'customer',
    v_cust.id,
    '{}'::jsonb
  );

  RETURN jsonb_build_object('customer_id', v_cust.id, 'status', 'ANONYMIZED');
END;
$$;

-- Staff Invitation Acceptance
CREATE OR REPLACE FUNCTION public.accept_staff_invitation(p_token_digest text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user_email text;
  v_inv public.staff_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  SELECT lower(email) INTO v_user_email FROM public.profiles WHERE user_id = v_uid;

  SELECT * INTO v_inv
  FROM public.staff_invitations
  WHERE token_digest = p_token_digest
    AND status = 'PENDING'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_inv.expires_at <= now() THEN
    UPDATE public.staff_invitations SET status = 'EXPIRED' WHERE id = v_inv.id;
    RAISE EXCEPTION 'INVITATION_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  IF v_user_email IS NULL OR lower(v_inv.email) <> v_user_email THEN
    RAISE EXCEPTION 'INVITATION_EMAIL_MISMATCH' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.organization_memberships (organization_id, user_id, role, default_branch_id, status)
  VALUES (v_inv.organization_id, v_uid, 'STAFF', v_inv.branch_id, 'ACTIVE')
  ON CONFLICT (organization_id, user_id) DO UPDATE
    SET status = 'ACTIVE',
        default_branch_id = COALESCE(EXCLUDED.default_branch_id, organization_memberships.default_branch_id);

  UPDATE public.staff_invitations
  SET status = 'ACCEPTED',
      accepted_by = v_uid,
      accepted_at = now()
  WHERE id = v_inv.id;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_inv.organization_id,
    v_uid,
    'STAFF',
    'STAFF_INVITATION_ACCEPTED',
    'staff_invitation',
    v_inv.id,
    '{}'::jsonb
  );

  RETURN jsonb_build_object('organization_id', v_inv.organization_id, 'role', 'STAFF');
END;
$$;

-- =============================================================================
-- 6. AUDITED PLATFORM ADMIN RPCS
-- =============================================================================

CREATE OR REPLACE FUNCTION public.admin_get_platform_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_stats jsonb;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'total_organizations', (SELECT count(*) FROM public.organizations WHERE deleted_at IS NULL),
    'active_organizations', (SELECT count(*) FROM public.organizations WHERE status = 'ACTIVE' AND deleted_at IS NULL),
    'published_programs', (SELECT count(*) FROM public.loyalty_programs WHERE status = 'PUBLISHED' AND deleted_at IS NULL),
    'total_customers', (SELECT count(*) FROM public.customers WHERE status = 'ACTIVE' AND deleted_at IS NULL),
    'total_visits', (SELECT COALESCE(sum(total_visits), 0) FROM public.loyalty_accounts),
    'rewards_earned', (SELECT count(*) FROM public.rewards),
    'rewards_redeemed', (SELECT count(*) FROM public.rewards WHERE status = 'REDEEMED'),
    'trial_subscriptions', (SELECT count(*) FROM public.subscriptions WHERE status = 'TRIAL'),
    'active_subscriptions', (SELECT count(*) FROM public.subscriptions WHERE status = 'ACTIVE')
  ) INTO v_stats;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_type, metadata)
  VALUES (v_uid, 'PLATFORM_ADMIN', 'ADMIN_VIEWED_PLATFORM_STATS', 'platform', '{}'::jsonb);

  RETURN v_stats;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_subscription(
  p_organization_id uuid,
  p_status text,
  p_plan_code text DEFAULT 'growth_monthly',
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
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED') THEN
    RAISE EXCEPTION 'INVALID_SUBSCRIPTION_STATUS' USING ERRCODE = '22023';
  END IF;

  UPDATE public.subscriptions
  SET
    status = p_status,
    plan_code = COALESCE(NULLIF(trim(p_plan_code), ''), plan_code),
    current_period_starts_at = CASE WHEN p_status = 'ACTIVE' THEN now() ELSE current_period_starts_at END,
    current_period_ends_at = CASE
      WHEN p_status = 'ACTIVE' THEN now() + make_interval(days => GREATEST(COALESCE(p_period_days, 30), 1))
      WHEN p_status = 'EXPIRED' THEN now() - interval '1 second'
      ELSE current_period_ends_at
    END,
    trial_ends_at = CASE
      WHEN p_status = 'TRIAL' THEN now() + make_interval(days => GREATEST(COALESCE(p_period_days, 14), 1))
      ELSE trial_ends_at
    END,
    billing_provider = COALESCE(billing_provider, 'MANUAL'),
    updated_by = v_uid
  WHERE organization_id = p_organization_id
  RETURNING * INTO v_sub;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    p_organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_SUBSCRIPTION_UPDATED',
    'subscription',
    v_sub.id,
    jsonb_build_object('status', p_status, 'plan_code', v_sub.plan_code)
  );

  RETURN jsonb_build_object(
    'subscription_id', v_sub.id,
    'organization_id', v_sub.organization_id,
    'status', v_sub.status,
    'plan_code', v_sub.plan_code,
    'current_period_ends_at', v_sub.current_period_ends_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_organization_status(
  p_organization_id uuid,
  p_status text
)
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

  IF p_status NOT IN ('ACTIVE', 'SUSPENDED') THEN
    RAISE EXCEPTION 'INVALID_ORGANIZATION_STATUS' USING ERRCODE = '22023';
  END IF;

  UPDATE public.organizations
  SET status = p_status
  WHERE id = p_organization_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    p_organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_ORGANIZATION_STATUS_CHANGED',
    'organization',
    p_organization_id,
    jsonb_build_object('status', p_status)
  );

  RETURN jsonb_build_object('organization_id', p_organization_id, 'status', p_status);
END;
$$;
