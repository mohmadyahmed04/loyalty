-- Recall P0 Fix:
-- 1. Fix enroll_customer_with_card inserting invalid entry_type 'WELCOME_BONUS' into loyalty_ledger
--    (loyalty_ledger_entry_type_check only permits 'WELCOME_STAMP', 'VISIT_STAMP', 'CYCLE_RESET',
--     'REWARD_ISSUED', 'REWARD_REDEEMED', 'ADJUSTMENT').
-- 2. Respect program_type ('VISITS' vs 'POINTS'): only VISITS programs award welcome_stamp on signup.
-- 3. Add per-(organization_id, phone_e164) advisory lock + idempotency replay handling so concurrent
--    or retried submissions never fail with 23505 or create duplicate records.
-- 4. Include program_type and points metadata in get_public_join_program for accurate join page rendering.

CREATE OR REPLACE FUNCTION public.get_public_join_program(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
  v_key text := lower(trim(COALESCE(p_slug, '')));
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
      'program_type', pv.program_type,
      'points_earning_mode', pv.points_earning_mode,
      'points_per_unit', pv.points_per_unit,
      'egp_per_point', pv.egp_per_point,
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
  WHERE lp.deleted_at IS NULL
    AND o.deleted_at IS NULL
    AND (
      jl.slug = v_key
      OR (
        v_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND lp.id::text = v_key
      )
    )
  LIMIT 1;

  RETURN v_result;
END;
$$;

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
  v_key text := lower(trim(COALESCE(p_slug, '')));
  v_jl public.join_links%ROWTYPE;
  v_prog public.loyalty_programs%ROWTYPE;
  v_ver public.program_versions%ROWTYPE;
  v_existing_event public.loyalty_events%ROWTYPE;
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

  SELECT jl.* INTO v_jl
  FROM public.join_links jl
  WHERE jl.is_active = true
    AND (
      jl.slug = v_key
      OR (
        v_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND jl.program_id::text = v_key
      )
    )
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

  -- Serialize concurrent enrollments for the same merchant + phone number
  PERFORM pg_advisory_xact_lock(hashtext(v_prog.organization_id::text || ':' || COALESCE(p_phone_e164, '')));

  -- Idempotent replay check for retried submissions
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) >= 8 THEN
    SELECT * INTO v_existing_event
    FROM public.loyalty_events
    WHERE organization_id = v_prog.organization_id
      AND idempotency_key = p_idempotency_key
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'outcome', 'VERIFICATION_REQUIRED',
        'program_id', v_prog.id,
        'idempotent_replay', true,
        'message', 'An active membership already exists for this phone number. Use your recovery PIN or staff recovery code to open your card.'
      );
    END IF;
  END IF;

  SELECT * INTO v_ver
  FROM public.program_versions
  WHERE id = v_prog.active_version_id AND organization_id = v_prog.organization_id;

  SELECT id INTO v_existing_customer_id
  FROM public.customers
  WHERE organization_id = v_prog.organization_id
    AND phone_e164 = p_phone_e164
    AND status = 'ACTIVE'
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_existing_customer_id IS NOT NULL THEN
    SELECT id INTO v_account_id
    FROM public.loyalty_accounts
    WHERE organization_id = v_prog.organization_id
      AND customer_id = v_existing_customer_id
      AND program_id = v_prog.id;

    IF v_account_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'outcome', 'VERIFICATION_REQUIRED',
        'program_id', v_prog.id,
        'message', 'An active membership already exists for this phone number. Use your recovery PIN or staff recovery code to open your card.'
      );
    END IF;
  END IF;

  IF v_existing_customer_id IS NULL THEN
    INSERT INTO public.customers (
      organization_id, first_name, last_name, phone_e164, phone_masked,
      phone_verified, privacy_consent_at, marketing_consent
    )
    VALUES (
      v_prog.organization_id,
      trim(p_first_name),
      NULLIF(trim(COALESCE(p_last_name, '')), ''),
      p_phone_e164,
      p_phone_masked,
      false,
      now(),
      COALESCE(p_marketing_consent, false)
    )
    RETURNING id INTO v_customer_id;
  ELSE
    v_customer_id := v_existing_customer_id;
  END IF;

  INSERT INTO public.consent_records (organization_id, customer_id, consent_type, granted, ip_hash, user_agent_hash)
  VALUES
    (v_prog.organization_id, v_customer_id, 'PRIVACY', true, p_ip_hash, p_ua_hash),
    (v_prog.organization_id, v_customer_id, 'MARKETING', COALESCE(p_marketing_consent, false), p_ip_hash, p_ua_hash);

  -- Only VISITS programs award a welcome stamp on enrollment; POINTS programs start at 0
  v_initial_stamps := CASE
    WHEN COALESCE(v_ver.program_type, 'VISITS') = 'VISITS' AND v_ver.welcome_stamp THEN 1
    ELSE 0
  END;

  INSERT INTO public.loyalty_accounts (
    organization_id, customer_id, program_id, program_version_id,
    current_stamps, lifetime_stamps, total_visits
  )
  VALUES (
    v_prog.organization_id, v_customer_id, v_prog.id, v_ver.id,
    v_initial_stamps, v_initial_stamps, 0
  )
  RETURNING id INTO v_account_id;

  INSERT INTO public.digital_cards (
    organization_id, loyalty_account_id, channel, access_token_digest, scan_token_digest, card_code, token_version, status
  )
  VALUES (
    v_prog.organization_id, v_account_id, 'WEB', p_access_token_digest, p_scan_token_digest, p_card_code, 1, 'ACTIVE'
  )
  RETURNING id INTO v_card_id;

  INSERT INTO public.digital_card_access_tokens (
    organization_id, digital_card_id, loyalty_account_id, token_digest, label, status
  )
  VALUES (
    v_prog.organization_id, v_card_id, v_account_id, p_access_token_digest, 'primary', 'ACTIVE'
  );

  IF p_pin_hash IS NOT NULL OR p_recovery_code_digest IS NOT NULL THEN
    INSERT INTO public.customer_recovery_credentials (
      customer_id, organization_id, pin_hash, recovery_code_digest
    )
    VALUES (
      v_customer_id, v_prog.organization_id, p_pin_hash, p_recovery_code_digest
    )
    ON CONFLICT (customer_id) DO UPDATE
      SET pin_hash = COALESCE(EXCLUDED.pin_hash, customer_recovery_credentials.pin_hash),
          recovery_code_digest = COALESCE(EXCLUDED.recovery_code_digest, customer_recovery_credentials.recovery_code_digest),
          updated_at = now();
  END IF;

  IF p_session_token_digest IS NOT NULL THEN
    INSERT INTO public.customer_sessions (
      organization_id, customer_id, loyalty_account_id, digital_card_id,
      program_id, session_token_digest, token_version, ip_hash, user_agent_hash
    )
    VALUES (
      v_prog.organization_id, v_customer_id, v_account_id, v_card_id,
      v_prog.id, p_session_token_digest, 1, p_ip_hash, p_ua_hash
    )
    ON CONFLICT (session_token_digest) DO NOTHING;
  END IF;

  v_event_id := gen_random_uuid();
  INSERT INTO public.loyalty_events (
    id, organization_id, loyalty_account_id, program_version_id, event_type,
    idempotency_key, request_payload, result_payload
  )
  VALUES (
    v_event_id,
    v_prog.organization_id,
    v_account_id,
    v_ver.id,
    'ENROLL',
    p_idempotency_key,
    jsonb_build_object('slug', v_jl.slug),
    jsonb_build_object('loyalty_account_id', v_account_id, 'welcome_stamps', v_initial_stamps, 'card_code', p_card_code)
  );

  IF v_initial_stamps > 0 THEN
    INSERT INTO public.loyalty_ledger (
      organization_id, loyalty_account_id, event_id, entry_type, stamps_delta, balance_after, metadata
    )
    VALUES (
      v_prog.organization_id, v_account_id, v_event_id, 'WELCOME_STAMP', v_initial_stamps, v_initial_stamps,
      jsonb_build_object('source', 'enrollment')
    );
  END IF;

  UPDATE public.join_links SET scan_count = scan_count + 1 WHERE id = v_jl.id;

  RETURN jsonb_build_object(
    'outcome', 'ENROLLED',
    'organization_id', v_prog.organization_id,
    'program_id', v_prog.id,
    'program_type', COALESCE(v_ver.program_type, 'VISITS'),
    'customer_id', v_customer_id,
    'loyalty_account_id', v_account_id,
    'digital_card_id', v_card_id,
    'card_code', p_card_code,
    'current_stamps', v_initial_stamps,
    'required_stamps', v_ver.required_stamps
  );
END;
$$;
