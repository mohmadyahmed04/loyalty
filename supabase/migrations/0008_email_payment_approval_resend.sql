-- ============================================================================
-- Migration 0008: Email-Based Payment Approval via Resend (MVP)
-- Disables mandatory WhatsApp dependency while preserving existing WhatsApp
-- tables/code for future activation. Adds durable EMAIL_PAYMENT_APPROVAL jobs,
-- email delivery tracking on payment_requests, and verified_bank_transaction_id
-- enforcement on admin_approve_payment_request.
-- ============================================================================

-- 1. Email delivery telemetry columns on payment_requests
ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS email_delivery_status text NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS email_provider_message_id text,
  ADD COLUMN IF NOT EXISTS email_last_error text;

-- 2. Seed email_config in platform_settings (WhatsApp remains disabled for MVP)
INSERT INTO public.platform_settings (key, value)
VALUES (
  'email_config',
  jsonb_build_object(
    'enabled', true,
    'provider', 'resend',
    'admin_email', 'mohmadyahmed04@gmail.com'
  )
)
ON CONFLICT (key) DO NOTHING;

-- 3. Expand notification_jobs.job_type CHECK constraint to include EMAIL_PAYMENT_APPROVAL
DO $$
DECLARE
  v_cname text;
BEGIN
  FOR v_cname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'notification_jobs'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%job_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.notification_jobs DROP CONSTRAINT IF EXISTS %I', v_cname);
  END LOOP;

  ALTER TABLE public.notification_jobs ADD CONSTRAINT notification_jobs_job_type_v2_check
    CHECK (job_type IN (
      'EMAIL_PAYMENT_APPROVAL',
      'WHATSAPP_PAYMENT_APPROVAL',
      'MERCHANT_INVITE',
      'SUBSCRIPTION_REMINDER',
      'SUBSCRIPTION_EXPIRED'
    ));
END $$;

-- 4. Update submit_payment_request to enqueue EMAIL_PAYMENT_APPROVAL durable job
CREATE OR REPLACE FUNCTION public.submit_payment_request(
  p_purpose text,
  p_application_id uuid DEFAULT NULL,
  p_access_token_digest text DEFAULT NULL,
  p_organization_id uuid DEFAULT NULL,
  p_user_id uuid DEFAULT NULL,
  p_plan_code text DEFAULT 'starter',
  p_sender_name text DEFAULT '',
  p_transaction_reference text DEFAULT '',
  p_transfer_date date DEFAULT CURRENT_DATE,
  p_evidence_storage_path text DEFAULT '',
  p_evidence_mime_type text DEFAULT NULL,
  p_ip_hash text DEFAULT NULL,
  p_evidence_sha256 text DEFAULT NULL,
  p_transfer_time text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan public.plans%ROWTYPE;
  v_app public.merchant_applications%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_norm_ref text;
  v_req_id uuid;
  v_event_id uuid;
  v_job_id uuid;
  v_dup_evidence boolean := false;
  v_dup_ref_warn boolean := false;
  v_merchant_name text := '';
  v_business_name text := '';
BEGIN
  IF p_purpose NOT IN ('INITIAL_SUBSCRIPTION', 'RENEWAL', 'PLAN_CHANGE') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_PURPOSE' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_plan
  FROM public.plans
  WHERE code = lower(trim(COALESCE(p_plan_code, 'starter')))
    AND is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLAN_NOT_AVAILABLE' USING ERRCODE = 'P0002';
  END IF;

  v_norm_ref := upper(regexp_replace(trim(COALESCE(p_transaction_reference, '')), '[^A-Za-z0-9]+', '', 'g'));
  IF length(v_norm_ref) < 3 THEN
    RAISE EXCEPTION 'INVALID_TRANSACTION_REFERENCE' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE (payment_method = 'INSTAPAY' AND transaction_reference_normalized = v_norm_ref)
       OR verified_bank_transaction_id = v_norm_ref
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_TRANSACTION_REFERENCE' USING ERRCODE = '23505';
  END IF;

  IF p_evidence_sha256 IS NOT NULL AND length(trim(p_evidence_sha256)) >= 32 THEN
    v_dup_evidence := EXISTS (
      SELECT 1 FROM public.payment_requests WHERE evidence_sha256 = trim(p_evidence_sha256)
    );
  END IF;

  v_dup_ref_warn := EXISTS (
    SELECT 1 FROM public.payment_requests WHERE transaction_reference_normalized = v_norm_ref
  );

  IF p_purpose = 'INITIAL_SUBSCRIPTION' THEN
    SELECT * INTO v_app
    FROM public.merchant_applications
    WHERE id = p_application_id AND access_token_digest = p_access_token_digest
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'APPLICATION_UNAUTHORIZED_OR_NOT_FOUND' USING ERRCODE = '42501';
    END IF;

    IF v_app.status IN ('APPROVED', 'COMPLETED', 'CANCELLED') THEN
      RAISE EXCEPTION 'APPLICATION_NOT_ACCEPTING_PAYMENT' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_plan FROM public.plans WHERE id = v_app.plan_id;
    v_merchant_name := v_app.owner_name;
    v_business_name := v_app.business_name;

    INSERT INTO public.payment_requests (
      purpose,
      application_id,
      plan_id,
      plan_code,
      expected_amount,
      currency,
      payment_method,
      sender_name,
      transaction_reference,
      transaction_reference_normalized,
      transfer_date,
      transfer_time,
      evidence_storage_path,
      evidence_mime_type,
      evidence_sha256,
      duplicate_evidence_warning,
      duplicate_reference_warning,
      status,
      email_delivery_status,
      ip_hash
    )
    VALUES (
      'INITIAL_SUBSCRIPTION',
      v_app.id,
      v_plan.id,
      v_plan.code,
      v_plan.price_egp,
      v_plan.currency,
      'INSTAPAY',
      trim(p_sender_name),
      trim(p_transaction_reference),
      v_norm_ref,
      p_transfer_date,
      NULLIF(trim(COALESCE(p_transfer_time, '')), ''),
      p_evidence_storage_path,
      p_evidence_mime_type,
      NULLIF(trim(COALESCE(p_evidence_sha256, '')), ''),
      v_dup_evidence,
      v_dup_ref_warn,
      'PENDING_VERIFICATION',
      'PENDING',
      p_ip_hash
    )
    RETURNING id INTO v_req_id;

    UPDATE public.merchant_applications
    SET status = 'PAYMENT_SUBMITTED'
    WHERE id = v_app.id;

    INSERT INTO public.audit_logs (
      actor_role,
      action,
      target_type,
      target_id,
      metadata
    )
    VALUES (
      'APPLICANT',
      'PAYMENT_EVIDENCE_SUBMITTED',
      'payment_request',
      v_req_id,
      jsonb_build_object(
        'application_id', v_app.id,
        'purpose', p_purpose,
        'amount', v_plan.price_egp,
        'duplicate_evidence_warning', v_dup_evidence
      )
    );

    INSERT INTO public.webhook_events (event_type, idempotency_key, application_id, payload)
    VALUES (
      'payment.submitted',
      'payment.submitted:' || v_req_id::text,
      v_app.id,
      jsonb_build_object(
        'payment_request_id', v_req_id,
        'application_id', v_app.id,
        'purpose', p_purpose,
        'merchant_name', v_merchant_name,
        'business_name', v_business_name,
        'plan_code', v_plan.code,
        'amount', v_plan.price_egp,
        'currency', v_plan.currency,
        'transaction_reference', trim(p_transaction_reference),
        'transfer_date', p_transfer_date
      )
    )
    RETURNING id INTO v_event_id;
  ELSE
    IF p_user_id IS NULL OR p_organization_id IS NULL THEN
      RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.organization_memberships
      WHERE organization_id = p_organization_id
        AND user_id = p_user_id
        AND role = 'OWNER'
        AND status = 'ACTIVE'
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_org FROM public.organizations WHERE id = p_organization_id;
    SELECT * INTO v_sub
    FROM public.subscriptions
    WHERE organization_id = p_organization_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;

    v_merchant_name := trim(p_sender_name);
    v_business_name := COALESCE(v_org.name, 'Merchant');

    INSERT INTO public.payment_requests (
      purpose,
      organization_id,
      subscription_id,
      plan_id,
      plan_code,
      expected_amount,
      currency,
      payment_method,
      sender_name,
      transaction_reference,
      transaction_reference_normalized,
      transfer_date,
      transfer_time,
      evidence_storage_path,
      evidence_mime_type,
      evidence_sha256,
      duplicate_evidence_warning,
      duplicate_reference_warning,
      status,
      email_delivery_status,
      ip_hash,
      submitted_by_user_id
    )
    VALUES (
      p_purpose,
      p_organization_id,
      v_sub.id,
      v_plan.id,
      v_plan.code,
      v_plan.price_egp,
      v_plan.currency,
      'INSTAPAY',
      trim(p_sender_name),
      trim(p_transaction_reference),
      v_norm_ref,
      p_transfer_date,
      NULLIF(trim(COALESCE(p_transfer_time, '')), ''),
      p_evidence_storage_path,
      p_evidence_mime_type,
      NULLIF(trim(COALESCE(p_evidence_sha256, '')), ''),
      v_dup_evidence,
      v_dup_ref_warn,
      'PENDING_VERIFICATION',
      'PENDING',
      p_ip_hash,
      p_user_id
    )
    RETURNING id INTO v_req_id;

    INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
    VALUES (
      p_organization_id,
      p_user_id,
      'MERCHANT_OWNER',
      'RENEWAL_PAYMENT_EVIDENCE_SUBMITTED',
      'payment_request',
      v_req_id,
      jsonb_build_object(
        'purpose', p_purpose,
        'plan_code', v_plan.code,
        'amount', v_plan.price_egp,
        'duplicate_evidence_warning', v_dup_evidence
      )
    );

    INSERT INTO public.webhook_events (event_type, idempotency_key, organization_id, payload)
    VALUES (
      'payment.submitted',
      'payment.submitted:' || v_req_id::text,
      p_organization_id,
      jsonb_build_object(
        'payment_request_id', v_req_id,
        'organization_id', p_organization_id,
        'subscription_id', v_sub.id,
        'purpose', p_purpose,
        'merchant_name', v_merchant_name,
        'business_name', v_business_name,
        'plan_code', v_plan.code,
        'amount', v_plan.price_egp,
        'currency', v_plan.currency,
        'transaction_reference', trim(p_transaction_reference),
        'transfer_date', p_transfer_date
      )
    )
    RETURNING id INTO v_event_id;
  END IF;

  INSERT INTO public.notification_jobs (
    job_type,
    idempotency_key,
    payment_request_id,
    organization_id,
    application_id,
    payload
  )
  VALUES (
    'EMAIL_PAYMENT_APPROVAL',
    'email.approval:' || v_req_id::text,
    v_req_id,
    p_organization_id,
    p_application_id,
    jsonb_build_object(
      'payment_request_id', v_req_id,
      'purpose', p_purpose,
      'merchant_name', v_merchant_name,
      'business_name', v_business_name,
      'plan_code', v_plan.code,
      'amount', v_plan.price_egp,
      'currency', v_plan.currency,
      'transaction_reference', trim(p_transaction_reference),
      'transfer_date', p_transfer_date
    )
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_job_id;

  RETURN jsonb_build_object(
    'payment_request_id', v_req_id,
    'status', 'PENDING_VERIFICATION',
    'webhook_event_id', v_event_id,
    'notification_job_id', v_job_id,
    'duplicate_evidence_warning', v_dup_evidence,
    'duplicate_reference_warning', v_dup_ref_warn
  );
END;
$$;

-- 5. Update admin_approve_payment_request to record verified_bank_transaction_id & enforce uniqueness
DROP FUNCTION IF EXISTS public.admin_approve_payment_request(uuid, text, text);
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

  IF v_pr.purpose = 'INITIAL_SUBSCRIPTION' THEN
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
  ELSE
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
      current_period_starts_at = COALESCE(current_period_starts_at, v_new_start),
      current_period_ends_at = v_new_end,
      billing_provider = 'INSTAPAY',
      last_confirmed_payment_id = v_payment_id,
      expired_at = NULL,
      suspended_at = NULL,
      cancelled_at = NULL,
      renewal_reminder_7d_sent_at = NULL,
      renewal_reminder_3d_sent_at = NULL,
      migration_review_status = CASE
        WHEN migration_review_status = 'PENDING_REVIEW' THEN 'CONVERTED_TO_PAID'
        ELSE migration_review_status
      END,
      updated_by = v_uid
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET migration_review_status = CASE
      WHEN migration_review_status = 'PENDING_REVIEW' THEN 'REVIEWED'
      ELSE migration_review_status
    END
    WHERE id = v_pr.organization_id;

    INSERT INTO public.subscription_history (
      subscription_id,
      organization_id,
      plan_id,
      plan_code,
      event_type,
      payment_id,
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
      v_event_type,
      v_payment_id,
      v_prev_status,
      'ACTIVE',
      v_new_start,
      v_new_end,
      v_uid,
      NULLIF(trim(COALESCE(p_note, '')), '')
    );

    INSERT INTO public.notifications (organization_id, type, title, body, metadata)
    VALUES (
      v_pr.organization_id,
      'PAYMENT_APPROVED',
      'Subscription Activated / Renewed',
      'Your ' || v_plan.name || ' plan is active until ' || to_char(v_new_end AT TIME ZONE 'UTC', 'YYYY-MM-DD') || '.',
      jsonb_build_object('payment_id', v_payment_id, 'period_ends_at', v_new_end)
    );

    INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
    VALUES (
      v_pr.organization_id,
      v_uid,
      'PLATFORM_ADMIN',
      'ADMIN_APPROVED_RENEWAL_PAYMENT',
      'payment_request',
      v_pr.id,
      jsonb_build_object(
        'payment_id', v_payment_id,
        'period_ends_at', v_new_end,
        'verified_bank_transaction_id', v_verified_tx
      )
    );

    RETURN jsonb_build_object(
      'payment_request_id', v_pr.id,
      'payment_id', v_payment_id,
      'purpose', v_pr.purpose,
      'organization_id', v_pr.organization_id,
      'subscription_id', v_sub.id,
      'period_ends_at', v_new_end,
      'verified_bank_transaction_id', v_verified_tx,
      'idempotent_replay', false
    );
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_approve_payment_request(uuid, text, text, text) TO authenticated;
