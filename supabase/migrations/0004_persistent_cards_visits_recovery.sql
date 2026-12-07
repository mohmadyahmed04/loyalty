-- Loyalty Studio / RECALL — Persistent Customer Sessions, Recovery Credentials, Visits Table & Reward Lifecycle

-- =============================================================================
-- 1. SCHEMA ADDITIONS (PRESERVING ALL EXISTING DATA)
-- =============================================================================

ALTER TABLE public.digital_cards
  ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 1 CHECK (token_version >= 1);

ALTER TABLE public.program_versions
  ADD COLUMN IF NOT EXISTS visit_cooldown_minutes integer NOT NULL DEFAULT 0
  CHECK (visit_cooldown_minutes BETWEEN 0 AND 43200);

ALTER TABLE public.rewards
  ADD COLUMN IF NOT EXISTS stamps_cost integer NOT NULL DEFAULT 0
  CHECK (stamps_cost >= 0);

-- Multi-device private access tokens for a single permanent digital card (QR identifier stays stable)
CREATE TABLE IF NOT EXISTS public.digital_card_access_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  digital_card_id uuid NOT NULL,
  loyalty_account_id uuid NOT NULL,
  token_digest text NOT NULL UNIQUE,
  label text NOT NULL DEFAULT 'web-device',
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED')),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (digital_card_id, organization_id)
    REFERENCES public.digital_cards(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (loyalty_account_id, organization_id)
    REFERENCES public.loyalty_accounts(id, organization_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_digital_card_access_tokens_card
  ON public.digital_card_access_tokens (digital_card_id, status);

-- Backfill existing active/revoked digital cards without losing existing card links
INSERT INTO public.digital_card_access_tokens (
  organization_id, digital_card_id, loyalty_account_id, token_digest, label, status, last_used_at, created_at
)
SELECT
  dc.organization_id,
  dc.id,
  dc.loyalty_account_id,
  dc.access_token_digest,
  'primary',
  dc.status,
  dc.last_viewed_at,
  dc.created_at
FROM public.digital_cards dc
ON CONFLICT (token_digest) DO NOTHING;

-- Persistent HttpOnly browser sessions bound to customer membership & card token_version
CREATE TABLE IF NOT EXISTS public.customer_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  loyalty_account_id uuid NOT NULL,
  digital_card_id uuid NOT NULL,
  program_id uuid NOT NULL,
  session_token_digest text NOT NULL UNIQUE,
  token_version integer NOT NULL DEFAULT 1,
  ip_hash text,
  user_agent_hash text,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '180 days'),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, organization_id)
    REFERENCES public.customers(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (loyalty_account_id, organization_id)
    REFERENCES public.loyalty_accounts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (digital_card_id, organization_id)
    REFERENCES public.digital_cards(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (program_id, organization_id)
    REFERENCES public.loyalty_programs(id, organization_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_customer_sessions_card
  ON public.customer_sessions (digital_card_id, revoked_at, expires_at);

-- Hashed customer recovery PIN & backup recovery code (server-only)
CREATE TABLE IF NOT EXISTS public.customer_recovery_credentials (
  customer_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  pin_hash text,
  recovery_code_digest text UNIQUE,
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, organization_id)
    REFERENCES public.customers(id, organization_id) ON DELETE CASCADE
);

DROP TRIGGER IF EXISTS trg_customer_recovery_credentials_updated_at ON public.customer_recovery_credentials;
CREATE TRIGGER trg_customer_recovery_credentials_updated_at
  BEFORE UPDATE ON public.customer_recovery_credentials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Short-lived single-use recovery codes issued by verified merchant staff
CREATE TABLE IF NOT EXISTS public.customer_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  loyalty_account_id uuid NOT NULL,
  code_digest text NOT NULL UNIQUE,
  issued_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, organization_id)
    REFERENCES public.customers(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (loyalty_account_id, organization_id)
    REFERENCES public.loyalty_accounts(id, organization_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_customer_recovery_codes_customer
  ON public.customer_recovery_codes (customer_id, used_at, expires_at);

-- Dedicated immutable confirmed visits ledger
CREATE TABLE IF NOT EXISTS public.visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  loyalty_account_id uuid NOT NULL,
  digital_card_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  program_id uuid NOT NULL,
  program_version_id uuid NOT NULL,
  branch_id uuid,
  staff_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_id uuid NOT NULL UNIQUE,
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 8 AND 160),
  stamps_awarded integer NOT NULL CHECK (stamps_awarded >= 1),
  purchase_amount numeric(10, 2),
  status text NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'VOIDED')),
  visited_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, idempotency_key),
  FOREIGN KEY (loyalty_account_id, organization_id)
    REFERENCES public.loyalty_accounts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (digital_card_id, organization_id)
    REFERENCES public.digital_cards(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (customer_id, organization_id)
    REFERENCES public.customers(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (program_id, organization_id)
    REFERENCES public.loyalty_programs(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (program_version_id, organization_id)
    REFERENCES public.program_versions(id, organization_id),
  FOREIGN KEY (event_id, organization_id)
    REFERENCES public.loyalty_events(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (branch_id, organization_id)
    REFERENCES public.branches(id, organization_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_visits_org_time ON public.visits (organization_id, visited_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_account_time ON public.visits (loyalty_account_id, visited_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_customer_time ON public.visits (customer_id, visited_at DESC);

DROP TRIGGER IF EXISTS trg_visits_immutable ON public.visits;
CREATE TRIGGER trg_visits_immutable
  BEFORE UPDATE OR DELETE ON public.visits
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

-- Backfill any pre-existing confirmed VISIT_STAMP events into public.visits safely
INSERT INTO public.visits (
  organization_id,
  loyalty_account_id,
  digital_card_id,
  customer_id,
  program_id,
  program_version_id,
  branch_id,
  staff_user_id,
  event_id,
  idempotency_key,
  stamps_awarded,
  purchase_amount,
  status,
  visited_at,
  created_at
)
SELECT
  le.organization_id,
  le.loyalty_account_id,
  dc.id,
  la.customer_id,
  la.program_id,
  le.program_version_id,
  le.branch_id,
  le.actor_user_id,
  le.id,
  le.idempotency_key,
  GREATEST(COALESCE((le.result_payload->>'stamps_added')::integer, 1), 1),
  CASE
    WHEN jsonb_typeof(le.request_payload->'purchase_amount') = 'number'
      THEN (le.request_payload->>'purchase_amount')::numeric(10, 2)
    ELSE NULL
  END,
  'CONFIRMED',
  le.created_at,
  le.created_at
FROM public.loyalty_events le
JOIN public.loyalty_accounts la
  ON la.id = le.loyalty_account_id AND la.organization_id = le.organization_id
JOIN LATERAL (
  SELECT d.id
  FROM public.digital_cards d
  WHERE d.loyalty_account_id = la.id
    AND d.organization_id = la.organization_id
  ORDER BY (d.status = 'ACTIVE') DESC, d.created_at DESC
  LIMIT 1
) dc ON true
WHERE le.event_type = 'VISIT_STAMP'
ON CONFLICT DO NOTHING;

-- =============================================================================
-- 2. ROW LEVEL SECURITY & PRIVILEGE HARDENING FOR NEW TABLES
-- =============================================================================

ALTER TABLE public.digital_card_access_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_recovery_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.digital_card_access_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE public.customer_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.customer_recovery_credentials FORCE ROW LEVEL SECURITY;
ALTER TABLE public.customer_recovery_codes FORCE ROW LEVEL SECURITY;
ALTER TABLE public.visits FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS digital_card_access_tokens_select_owner ON public.digital_card_access_tokens;
CREATE POLICY digital_card_access_tokens_select_owner ON public.digital_card_access_tokens
  FOR SELECT USING (public.is_org_owner(organization_id));

DROP POLICY IF EXISTS visits_select_member ON public.visits;
CREATE POLICY visits_select_member ON public.visits
  FOR SELECT USING (public.is_org_member(organization_id));

REVOKE INSERT, UPDATE, DELETE ON public.digital_card_access_tokens FROM anon, authenticated;
REVOKE ALL ON public.customer_sessions FROM anon, authenticated;
REVOKE ALL ON public.customer_recovery_credentials FROM anon, authenticated;
REVOKE ALL ON public.customer_recovery_codes FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.visits FROM anon, authenticated;

-- =============================================================================
-- 3. UPDATED TRANSACTIONAL RPCS
-- =============================================================================

-- Publish program with optional visit_cooldown_minutes while preserving existing rules_hash when 0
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
      visit_cooldown_minutes,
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

-- Customer Self-Enrollment + Digital Card + Recovery Credentials + Persistent Session
DROP FUNCTION IF EXISTS public.enroll_customer_with_card(
  text, text, text, text, text, boolean, boolean, text, text, text, text, text, text
);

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
  p_ua_hash text DEFAULT NULL,
  p_pin_hash text DEFAULT NULL,
  p_recovery_code_digest text DEFAULT NULL,
  p_session_token_digest text DEFAULT NULL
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

  PERFORM pg_advisory_xact_lock(hashtext(v_prog.organization_id::text || ':' || p_phone_e164));

  SELECT id INTO v_existing_customer_id
  FROM public.customers
  WHERE organization_id = v_prog.organization_id
    AND phone_e164 = p_phone_e164
    AND status <> 'ANONYMIZED'
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_existing_customer_id IS NOT NULL THEN
    -- Never expose an existing card via unverified phone; direct caller to secure recovery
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

  IF p_pin_hash IS NOT NULL OR p_recovery_code_digest IS NOT NULL THEN
    INSERT INTO public.customer_recovery_credentials (
      customer_id, organization_id, pin_hash, recovery_code_digest
    )
    VALUES (
      v_customer_id, v_prog.organization_id, p_pin_hash, p_recovery_code_digest
    );
  END IF;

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
    token_version,
    status
  )
  VALUES (
    v_prog.organization_id,
    v_account_id,
    'WEB',
    p_access_token_digest,
    p_scan_token_digest,
    p_card_code,
    1,
    'ACTIVE'
  )
  RETURNING id INTO v_card_id;

  INSERT INTO public.digital_card_access_tokens (
    organization_id,
    digital_card_id,
    loyalty_account_id,
    token_digest,
    label,
    status
  )
  VALUES (
    v_prog.organization_id,
    v_card_id,
    v_account_id,
    p_access_token_digest,
    'enrollment',
    'ACTIVE'
  );

  IF p_session_token_digest IS NOT NULL THEN
    INSERT INTO public.customer_sessions (
      organization_id,
      customer_id,
      loyalty_account_id,
      digital_card_id,
      program_id,
      session_token_digest,
      token_version,
      ip_hash,
      user_agent_hash
    )
    VALUES (
      v_prog.organization_id,
      v_customer_id,
      v_account_id,
      v_card_id,
      v_prog.id,
      p_session_token_digest,
      1,
      p_ip_hash,
      p_ua_hash
    );
  END IF;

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
    'program_id', v_prog.id,
    'card_code', p_card_code,
    'token_version', 1,
    'current_stamps', v_initial_stamps,
    'required_stamps', v_ver.required_stamps
  );
END;
$$;

-- Customer Card Read by SHA-256 Digest (multi-device access tokens + visits + rewards + permanent IDs)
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

-- Staff QR Resolution (strictly validates tenant membership; adds card metadata & cooldown)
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

-- Atomic, Idempotent Visit Recording (separate visits table, cooldown check, preserves balance until reward redemption!)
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

  -- Enforce configurable visit frequency cooldown if set on program version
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
  v_visit_id := gen_random_uuid();
  v_new_stamps := v_account.current_stamps + v_stamps_delta;

  -- Mark reward(s) available when reaching required visits; keep current_stamps until reward redemption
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
    'stamps_added', v_stamps_delta,
    'previous_stamps', v_account.current_stamps,
    'current_stamps', v_new_stamps,
    'required_stamps', v_ver.required_stamps,
    'total_visits', v_account.total_visits + 1,
    'rewards_earned_count', v_rewards_to_issue,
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

  INSERT INTO public.visits (
    id,
    organization_id,
    loyalty_account_id,
    digital_card_id,
    customer_id,
    program_id,
    program_version_id,
    branch_id,
    staff_user_id,
    event_id,
    idempotency_key,
    stamps_awarded,
    purchase_amount,
    status,
    visited_at
  )
  VALUES (
    v_visit_id,
    v_account.organization_id,
    v_account.id,
    v_card_id,
    v_account.customer_id,
    v_account.program_id,
    v_ver.id,
    v_branch_id,
    v_uid,
    v_event_id,
    p_idempotency_key,
    v_stamps_delta,
    p_purchase_amount,
    'CONFIRMED',
    now()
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
  VALUES (
    v_account.organization_id,
    v_account.id,
    v_event_id,
    v_branch_id,
    v_uid,
    'VISIT_STAMP',
    v_stamps_delta,
    v_new_stamps,
    jsonb_build_object('visit_id', v_visit_id, 'purchase_amount', p_purchase_amount)
  );

  IF v_rewards_to_issue > 0 THEN
    FOR v_i IN 1..v_rewards_to_issue LOOP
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
        stamps_cost,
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
        v_ver.required_stamps,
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
      VALUES (
        v_account.organization_id,
        v_account.id,
        v_event_id,
        v_branch_id,
        v_uid,
        'REWARD_ISSUED',
        0,
        v_new_stamps,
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

-- Atomic, Idempotent Reward Redemption: deducts stamps_cost from current balance & preserves lifetime visits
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
  v_prog public.loyalty_programs%ROWTYPE;
  v_member public.organization_memberships%ROWTYPE;
  v_existing_event public.loyalty_events%ROWTYPE;
  v_card_id uuid;
  v_branch_id uuid;
  v_event_id uuid;
  v_deduct integer := 0;
  v_new_balance integer;
  v_next_version_id uuid;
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

  v_deduct := GREATEST(COALESCE(v_reward.stamps_cost, 0), 0);
  IF v_deduct > 0 AND v_account.current_stamps < v_deduct THEN
    RAISE EXCEPTION 'INSUFFICIENT_STAMPS_FOR_REWARD' USING ERRCODE = 'P0001';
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

  SELECT id INTO v_card_id
  FROM public.digital_cards
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND status = 'ACTIVE'
  ORDER BY created_at DESC
  LIMIT 1;

  SELECT * INTO v_prog
  FROM public.loyalty_programs
  WHERE id = v_account.program_id AND organization_id = v_account.organization_id;

  v_new_balance := v_account.current_stamps - v_deduct;
  v_next_version_id := CASE
    WHEN v_new_balance = 0 AND v_prog.active_version_id IS NOT NULL THEN v_prog.active_version_id
    ELSE v_account.program_version_id
  END;

  v_event_id := gen_random_uuid();
  v_result := jsonb_build_object(
    'event_id', v_event_id,
    'reward_id', v_reward.id,
    'loyalty_account_id', v_account.id,
    'digital_card_id', v_card_id,
    'reward_title', v_reward.reward_title,
    'status', 'REDEEMED',
    'stamps_deducted', v_deduct,
    'current_stamps', v_new_balance,
    'total_visits', v_account.total_visits,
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
    jsonb_build_object('reward_id', v_reward.id, 'stamps_deducted', v_deduct),
    v_result
  );

  UPDATE public.loyalty_accounts
  SET
    current_stamps = v_new_balance,
    program_version_id = v_next_version_id
  WHERE id = v_account.id;

  UPDATE public.rewards
  SET
    status = 'REDEEMED',
    redeemed_at = now(),
    redeemed_by_user_id = v_uid,
    redeemed_branch_id = v_branch_id,
    redeemed_by_event_id = v_event_id
  WHERE id = v_reward.id;

  -- Record redemption deduction while preserving total_visits, lifetime_stamps, and all visits rows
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
    -v_deduct,
    v_new_balance,
    jsonb_build_object('reward_id', v_reward.id, 'reward_title', v_reward.reward_title)
  );

  RETURN v_result;
END;
$$;

-- Re-issue/rotate private card access link (authorized staff/owner) while preserving permanent QR identifier
DROP FUNCTION IF EXISTS public.reissue_digital_card(uuid, text, text, text);

CREATE OR REPLACE FUNCTION public.reissue_digital_card(
  p_loyalty_account_id uuid,
  p_access_token_digest text,
  p_scan_token_digest text DEFAULT NULL,
  p_card_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_account public.loyalty_accounts%ROWTYPE;
  v_card public.digital_cards%ROWTYPE;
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

  SELECT * INTO v_card
  FROM public.digital_cards
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND channel = 'WEB'
    AND status = 'ACTIVE'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    -- Rotate private access links & revoke existing browser sessions while preserving permanent card_code & QR
    UPDATE public.digital_card_access_tokens
    SET status = 'REVOKED',
        revoked_at = now()
    WHERE digital_card_id = v_card.id
      AND organization_id = v_account.organization_id
      AND status = 'ACTIVE';

    UPDATE public.customer_sessions
    SET revoked_at = now()
    WHERE digital_card_id = v_card.id
      AND organization_id = v_account.organization_id
      AND revoked_at IS NULL;

    UPDATE public.digital_cards
    SET access_token_digest = p_access_token_digest,
        token_version = token_version + 1
    WHERE id = v_card.id
    RETURNING * INTO v_card;
  ELSE
    IF p_scan_token_digest IS NULL OR p_card_code IS NULL THEN
      RAISE EXCEPTION 'QR_CREDENTIALS_REQUIRED' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.digital_cards (
      organization_id,
      loyalty_account_id,
      channel,
      access_token_digest,
      scan_token_digest,
      card_code,
      token_version,
      status
    )
    VALUES (
      v_account.organization_id,
      v_account.id,
      'WEB',
      p_access_token_digest,
      p_scan_token_digest,
      p_card_code,
      1,
      'ACTIVE'
    )
    RETURNING * INTO v_card;
  END IF;

  INSERT INTO public.digital_card_access_tokens (
    organization_id,
    digital_card_id,
    loyalty_account_id,
    token_digest,
    label,
    status
  )
  VALUES (
    v_account.organization_id,
    v_card.id,
    v_account.id,
    p_access_token_digest,
    'staff-reissued',
    'ACTIVE'
  );

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_account.organization_id,
    v_uid,
    v_role,
    'DIGITAL_CARD_REISSUED',
    'digital_card',
    v_card.id,
    jsonb_build_object('loyalty_account_id', v_account.id, 'token_version', v_card.token_version)
  );

  RETURN jsonb_build_object(
    'digital_card_id', v_card.id,
    'card_code', v_card.card_code,
    'token_version', v_card.token_version
  );
END;
$$;

-- Staff-assisted one-time recovery code creation (counter recovery after verifying identity)
CREATE OR REPLACE FUNCTION public.create_staff_recovery_code(
  p_loyalty_account_id uuid,
  p_code_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_account public.loyalty_accounts%ROWTYPE;
  v_role text;
  v_code_id uuid;
  v_expires_at timestamptz := now() + interval '15 minutes';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_account FROM public.loyalty_accounts WHERE id = p_loyalty_account_id;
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

  -- Invalidate prior unused recovery codes for this customer
  UPDATE public.customer_recovery_codes
  SET used_at = now()
  WHERE customer_id = v_account.customer_id
    AND organization_id = v_account.organization_id
    AND used_at IS NULL;

  INSERT INTO public.customer_recovery_codes (
    organization_id,
    customer_id,
    loyalty_account_id,
    code_digest,
    issued_by_user_id,
    expires_at
  )
  VALUES (
    v_account.organization_id,
    v_account.customer_id,
    v_account.id,
    p_code_digest,
    v_uid,
    v_expires_at
  )
  RETURNING id INTO v_code_id;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_account.organization_id,
    v_uid,
    v_role,
    'STAFF_RECOVERY_CODE_ISSUED',
    'loyalty_account',
    v_account.id,
    jsonb_build_object('recovery_code_id', v_code_id)
  );

  RETURN jsonb_build_object('recovery_code_id', v_code_id, 'expires_at', v_expires_at);
END;
$$;

-- =============================================================================
-- 4. SERVER-ONLY SESSION & RECOVERY RPCS (REVOKED FROM ANON / AUTHENTICATED)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.issue_customer_session_for_access_digest(
  p_access_token_digest text,
  p_session_token_digest text,
  p_ip_hash text DEFAULT NULL,
  p_ua_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_card public.digital_cards%ROWTYPE;
  v_account public.loyalty_accounts%ROWTYPE;
  v_cust public.customers%ROWTYPE;
BEGIN
  SELECT dc.* INTO v_card
  FROM public.digital_card_access_tokens t
  JOIN public.digital_cards dc
    ON dc.id = t.digital_card_id AND dc.organization_id = t.organization_id
  WHERE t.token_digest = p_access_token_digest
    AND t.status = 'ACTIVE'
    AND dc.status = 'ACTIVE'
    AND dc.channel = 'WEB'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE id = v_card.loyalty_account_id AND organization_id = v_card.organization_id;

  SELECT * INTO v_cust
  FROM public.customers
  WHERE id = v_account.customer_id AND organization_id = v_account.organization_id;

  IF v_account.status <> 'ACTIVE' OR v_cust.status <> 'ACTIVE' OR v_cust.deleted_at IS NOT NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.customer_sessions (
    organization_id,
    customer_id,
    loyalty_account_id,
    digital_card_id,
    program_id,
    session_token_digest,
    token_version,
    ip_hash,
    user_agent_hash
  )
  VALUES (
    v_card.organization_id,
    v_account.customer_id,
    v_account.id,
    v_card.id,
    v_account.program_id,
    p_session_token_digest,
    v_card.token_version,
    p_ip_hash,
    p_ua_hash
  )
  ON CONFLICT (session_token_digest) DO UPDATE
    SET last_seen_at = now(),
        expires_at = now() + interval '180 days',
        revoked_at = NULL;

  RETURN jsonb_build_object(
    'program_id', v_account.program_id,
    'organization_id', v_card.organization_id,
    'digital_card_id', v_card.id,
    'loyalty_account_id', v_account.id,
    'token_version', v_card.token_version
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_customer_session_for_program(
  p_session_token_digest text,
  p_access_token_digest text,
  p_program_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sess public.customer_sessions%ROWTYPE;
  v_card public.digital_cards%ROWTYPE;
  v_account public.loyalty_accounts%ROWTYPE;
  v_cust public.customers%ROWTYPE;
  v_token_active boolean;
BEGIN
  SELECT * INTO v_sess
  FROM public.customer_sessions
  WHERE session_token_digest = p_session_token_digest
    AND program_id = p_program_id
    AND revoked_at IS NULL
    AND expires_at > now()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_card
  FROM public.digital_cards
  WHERE id = v_sess.digital_card_id
    AND organization_id = v_sess.organization_id
    AND status = 'ACTIVE'
    AND channel = 'WEB';

  IF NOT FOUND OR v_card.token_version <> v_sess.token_version THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.digital_card_access_tokens t
    WHERE t.digital_card_id = v_card.id
      AND t.organization_id = v_card.organization_id
      AND t.token_digest = p_access_token_digest
      AND t.status = 'ACTIVE'
  ) INTO v_token_active;

  IF NOT v_token_active THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE id = v_sess.loyalty_account_id AND organization_id = v_sess.organization_id;

  SELECT * INTO v_cust
  FROM public.customers
  WHERE id = v_sess.customer_id AND organization_id = v_sess.organization_id;

  IF v_account.status <> 'ACTIVE' OR v_cust.status <> 'ACTIVE' OR v_cust.deleted_at IS NOT NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.customer_sessions
  SET last_seen_at = now(),
      expires_at = now() + interval '180 days'
  WHERE id = v_sess.id;

  RETURN jsonb_build_object(
    'valid', true,
    'digital_card_id', v_card.id,
    'loyalty_account_id', v_account.id,
    'card_code', v_card.card_code,
    'token_version', v_card.token_version
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rotate_customer_access_tokens(
  p_current_access_token_digest text,
  p_new_access_token_digest text,
  p_new_session_token_digest text,
  p_ip_hash text DEFAULT NULL,
  p_ua_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_card public.digital_cards%ROWTYPE;
  v_account public.loyalty_accounts%ROWTYPE;
  v_cust public.customers%ROWTYPE;
BEGIN
  SELECT dc.* INTO v_card
  FROM public.digital_card_access_tokens t
  JOIN public.digital_cards dc
    ON dc.id = t.digital_card_id AND dc.organization_id = t.organization_id
  WHERE t.token_digest = p_current_access_token_digest
    AND t.status = 'ACTIVE'
    AND dc.status = 'ACTIVE'
    AND dc.channel = 'WEB'
  FOR UPDATE OF dc;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE id = v_card.loyalty_account_id AND organization_id = v_card.organization_id;

  SELECT * INTO v_cust
  FROM public.customers
  WHERE id = v_account.customer_id AND organization_id = v_account.organization_id;

  IF v_account.status <> 'ACTIVE' OR v_cust.status <> 'ACTIVE' OR v_cust.deleted_at IS NOT NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.digital_card_access_tokens
  SET status = 'REVOKED',
      revoked_at = now()
  WHERE digital_card_id = v_card.id
    AND organization_id = v_card.organization_id
    AND status = 'ACTIVE';

  UPDATE public.customer_sessions
  SET revoked_at = now()
  WHERE digital_card_id = v_card.id
    AND organization_id = v_card.organization_id
    AND revoked_at IS NULL;

  UPDATE public.digital_cards
  SET access_token_digest = p_new_access_token_digest,
      token_version = token_version + 1
  WHERE id = v_card.id
  RETURNING * INTO v_card;

  INSERT INTO public.digital_card_access_tokens (
    organization_id,
    digital_card_id,
    loyalty_account_id,
    token_digest,
    label,
    status
  )
  VALUES (
    v_card.organization_id,
    v_card.id,
    v_account.id,
    p_new_access_token_digest,
    'customer-rotated',
    'ACTIVE'
  );

  INSERT INTO public.customer_sessions (
    organization_id,
    customer_id,
    loyalty_account_id,
    digital_card_id,
    program_id,
    session_token_digest,
    token_version,
    ip_hash,
    user_agent_hash
  )
  VALUES (
    v_card.organization_id,
    v_account.customer_id,
    v_account.id,
    v_card.id,
    v_account.program_id,
    p_new_session_token_digest,
    v_card.token_version,
    p_ip_hash,
    p_ua_hash
  );

  INSERT INTO public.audit_logs (organization_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_card.organization_id,
    'CUSTOMER',
    'CUSTOMER_CARD_TOKEN_ROTATED',
    'digital_card',
    v_card.id,
    jsonb_build_object('loyalty_account_id', v_account.id, 'token_version', v_card.token_version)
  );

  RETURN jsonb_build_object(
    'program_id', v_account.program_id,
    'digital_card_id', v_card.id,
    'card_code', v_card.card_code,
    'token_version', v_card.token_version
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_customer_recovery_credentials(
  p_access_token_digest text,
  p_pin_hash text DEFAULT NULL,
  p_recovery_code_digest text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_card public.digital_cards%ROWTYPE;
  v_account public.loyalty_accounts%ROWTYPE;
  v_cust public.customers%ROWTYPE;
BEGIN
  SELECT dc.* INTO v_card
  FROM public.digital_card_access_tokens t
  JOIN public.digital_cards dc
    ON dc.id = t.digital_card_id AND dc.organization_id = t.organization_id
  WHERE t.token_digest = p_access_token_digest
    AND t.status = 'ACTIVE'
    AND dc.status = 'ACTIVE'
    AND dc.channel = 'WEB'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE id = v_card.loyalty_account_id AND organization_id = v_card.organization_id;

  SELECT * INTO v_cust
  FROM public.customers
  WHERE id = v_account.customer_id AND organization_id = v_account.organization_id;

  IF v_account.status <> 'ACTIVE' OR v_cust.status <> 'ACTIVE' OR v_cust.deleted_at IS NOT NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.customer_recovery_credentials (
    customer_id,
    organization_id,
    pin_hash,
    recovery_code_digest,
    failed_attempts,
    locked_until
  )
  VALUES (
    v_cust.id,
    v_cust.organization_id,
    p_pin_hash,
    p_recovery_code_digest,
    0,
    NULL
  )
  ON CONFLICT (customer_id) DO UPDATE
    SET pin_hash = COALESCE(EXCLUDED.pin_hash, customer_recovery_credentials.pin_hash),
        recovery_code_digest = COALESCE(EXCLUDED.recovery_code_digest, customer_recovery_credentials.recovery_code_digest),
        failed_attempts = 0,
        locked_until = NULL,
        updated_at = now();

  RETURN jsonb_build_object(
    'updated', true,
    'has_pin', (
      SELECT pin_hash IS NOT NULL
      FROM public.customer_recovery_credentials
      WHERE customer_id = v_cust.id
    ),
    'has_backup_code', (
      SELECT recovery_code_digest IS NOT NULL
      FROM public.customer_recovery_credentials
      WHERE customer_id = v_cust.id
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.lookup_customer_recovery_record(
  p_slug text,
  p_phone_e164 text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jl public.join_links%ROWTYPE;
  v_prog public.loyalty_programs%ROWTYPE;
  v_cust public.customers%ROWTYPE;
  v_account public.loyalty_accounts%ROWTYPE;
  v_card public.digital_cards%ROWTYPE;
  v_cred public.customer_recovery_credentials%ROWTYPE;
BEGIN
  SELECT * INTO v_jl
  FROM public.join_links
  WHERE slug = lower(trim(p_slug)) AND is_active = true;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_prog
  FROM public.loyalty_programs
  WHERE id = v_jl.program_id
    AND organization_id = v_jl.organization_id
    AND status IN ('PUBLISHED', 'PAUSED')
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cust
  FROM public.customers
  WHERE organization_id = v_prog.organization_id
    AND phone_e164 = p_phone_e164
    AND status = 'ACTIVE'
    AND deleted_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE organization_id = v_prog.organization_id
    AND customer_id = v_cust.id
    AND program_id = v_prog.id
    AND status = 'ACTIVE'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_card
  FROM public.digital_cards
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND channel = 'WEB'
    AND status = 'ACTIVE'
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cred
  FROM public.customer_recovery_credentials
  WHERE customer_id = v_cust.id AND organization_id = v_cust.organization_id;

  RETURN jsonb_build_object(
    'customer_id', v_cust.id,
    'organization_id', v_prog.organization_id,
    'program_id', v_prog.id,
    'loyalty_account_id', v_account.id,
    'digital_card_id', v_card.id,
    'card_code', v_card.card_code,
    'token_version', v_card.token_version,
    'pin_hash', v_cred.pin_hash,
    'recovery_code_digest', v_cred.recovery_code_digest,
    'failed_attempts', COALESCE(v_cred.failed_attempts, 0),
    'locked_until', v_cred.locked_until
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_recovery_failure(p_customer_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org_id uuid;
  v_attempts integer;
BEGIN
  SELECT organization_id INTO v_org_id FROM public.customers WHERE id = p_customer_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.customer_recovery_credentials (customer_id, organization_id, failed_attempts)
  VALUES (p_customer_id, v_org_id, 1)
  ON CONFLICT (customer_id) DO UPDATE
    SET failed_attempts = customer_recovery_credentials.failed_attempts + 1,
        locked_until = CASE
          WHEN customer_recovery_credentials.failed_attempts + 1 >= 5
            THEN now() + interval '15 minutes'
          ELSE customer_recovery_credentials.locked_until
        END,
        updated_at = now()
  RETURNING failed_attempts INTO v_attempts;
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_staff_recovery_code(
  p_customer_id uuid,
  p_code_digest text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  UPDATE public.customer_recovery_codes
  SET used_at = now()
  WHERE customer_id = p_customer_id
    AND code_digest = p_code_digest
    AND used_at IS NULL
    AND expires_at > now()
  RETURNING id INTO v_id;

  RETURN v_id IS NOT NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_customer_access_token_for_recovery(
  p_customer_id uuid,
  p_program_id uuid,
  p_new_access_token_digest text,
  p_new_session_token_digest text,
  p_recovery_method text,
  p_ip_hash text DEFAULT NULL,
  p_ua_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_account public.loyalty_accounts%ROWTYPE;
  v_card public.digital_cards%ROWTYPE;
  v_cust public.customers%ROWTYPE;
BEGIN
  SELECT * INTO v_cust
  FROM public.customers
  WHERE id = p_customer_id AND status = 'ACTIVE' AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE customer_id = v_cust.id
    AND organization_id = v_cust.organization_id
    AND program_id = p_program_id
    AND status = 'ACTIVE';

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_card
  FROM public.digital_cards
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND channel = 'WEB'
    AND status = 'ACTIVE'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Reset failed recovery counter on successful verification
  UPDATE public.customer_recovery_credentials
  SET failed_attempts = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE customer_id = v_cust.id;

  -- Issue a fresh device access token while preserving permanent QR & existing active device tokens
  INSERT INTO public.digital_card_access_tokens (
    organization_id,
    digital_card_id,
    loyalty_account_id,
    token_digest,
    label,
    status
  )
  VALUES (
    v_card.organization_id,
    v_card.id,
    v_account.id,
    p_new_access_token_digest,
    COALESCE(NULLIF(trim(p_recovery_method), ''), 'recovery'),
    'ACTIVE'
  );

  INSERT INTO public.customer_sessions (
    organization_id,
    customer_id,
    loyalty_account_id,
    digital_card_id,
    program_id,
    session_token_digest,
    token_version,
    ip_hash,
    user_agent_hash
  )
  VALUES (
    v_card.organization_id,
    v_cust.id,
    v_account.id,
    v_card.id,
    v_account.program_id,
    p_new_session_token_digest,
    v_card.token_version,
    p_ip_hash,
    p_ua_hash
  );

  INSERT INTO public.audit_logs (organization_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_card.organization_id,
    'CUSTOMER',
    'CUSTOMER_CARD_RECOVERED',
    'digital_card',
    v_card.id,
    jsonb_build_object('loyalty_account_id', v_account.id, 'method', p_recovery_method)
  );

  RETURN jsonb_build_object(
    'program_id', v_account.program_id,
    'digital_card_id', v_card.id,
    'loyalty_account_id', v_account.id,
    'card_code', v_card.card_code,
    'token_version', v_card.token_version
  );
END;
$$;

-- Restrict server-only recovery & session RPCs exclusively to service_role
REVOKE EXECUTE ON FUNCTION public.issue_customer_session_for_access_digest(text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.resolve_customer_session_for_program(text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rotate_customer_access_tokens(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_customer_recovery_credentials(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.lookup_customer_recovery_record(text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_recovery_failure(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.consume_staff_recovery_code(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.issue_customer_access_token_for_recovery(uuid, uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.issue_customer_session_for_access_digest(text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.resolve_customer_session_for_program(text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.rotate_customer_access_tokens(text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_customer_recovery_credentials(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.lookup_customer_recovery_record(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_recovery_failure(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_staff_recovery_code(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.issue_customer_access_token_for_recovery(uuid, uuid, text, text, text, text, text) TO service_role;
