-- =============================================================================
-- Migration 0006: RECALL SaaS — Payment Fraud Signals, Status Machine,
--                 WhatsApp HITL Approval Tokens, Durable Jobs & Replay Guard
-- Safe, idempotent upgrade preserving all existing merchant and customer data.
-- =============================================================================

-- 1. Update InstaPay default recipient to 01122380962 & add WhatsApp config
UPDATE public.platform_settings
SET value = jsonb_set(
  jsonb_set(
    value,
    '{wallet_phone}',
    '"01122380962"'::jsonb,
    true
  ),
  '{ipa}',
  CASE
    WHEN value->>'ipa' IS NULL OR value->>'ipa' LIKE 'Configure%' THEN '"01122380962"'::jsonb
    ELSE value->'ipa'
  END,
  true
)
WHERE key = 'instapay_config';

INSERT INTO public.platform_settings (key, value)
VALUES (
  'whatsapp_config',
  '{
    "enabled": false,
    "admin_whatsapp_id": "",
    "template_name": "recall_payment_approval"
  }'::jsonb
)
ON CONFLICT (key) DO NOTHING;

-- 2. Extend payment_requests with SHA-256 fraud signals, transfer time & strict status machine
ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS evidence_sha256 text,
  ADD COLUMN IF NOT EXISTS transfer_time text,
  ADD COLUMN IF NOT EXISTS duplicate_evidence_warning boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS duplicate_reference_warning boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verified_bank_transaction_id text,
  ADD COLUMN IF NOT EXISTS whatsapp_delivery_status text NOT NULL DEFAULT 'PENDING';

DO $$
DECLARE
  v_cname text;
BEGIN
  FOR v_cname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'payment_requests'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
      AND pg_get_constraintdef(c.oid) ILIKE '%SUBMITTED%'
  LOOP
    EXECUTE format('ALTER TABLE public.payment_requests DROP CONSTRAINT IF EXISTS %I', v_cname);
  END LOOP;

  ALTER TABLE public.payment_requests DROP CONSTRAINT IF EXISTS payment_requests_status_v2_check;
  ALTER TABLE public.payment_requests ADD CONSTRAINT payment_requests_status_v2_check
    CHECK (status IN (
      'PENDING_SUBMISSION',
      'PENDING_VERIFICATION',
      'SUBMITTED',
      'CORRECTION_REQUIRED',
      'APPROVED',
      'REJECTED',
      'CANCELLED'
    ));

  ALTER TABLE public.payment_requests DROP CONSTRAINT IF EXISTS payment_requests_whatsapp_delivery_check;
  ALTER TABLE public.payment_requests ADD CONSTRAINT payment_requests_whatsapp_delivery_check
    CHECK (whatsapp_delivery_status IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED'));
END $$;

ALTER TABLE public.payment_requests
  ALTER COLUMN status SET DEFAULT 'PENDING_VERIFICATION';

CREATE INDEX IF NOT EXISTS idx_payment_requests_evidence_sha256
  ON public.payment_requests (evidence_sha256)
  WHERE evidence_sha256 IS NOT NULL;

DROP INDEX IF EXISTS uq_payment_requests_active_tx_ref;
CREATE UNIQUE INDEX uq_payment_requests_active_tx_ref
  ON public.payment_requests (payment_method, transaction_reference_normalized)
  WHERE status = 'APPROVED';

-- 3. Extend payments with independently verified bank transaction uniqueness
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS verified_bank_transaction_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payments_verified_bank_tx_unique'
  ) THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT payments_verified_bank_tx_unique UNIQUE (verified_bank_transaction_id);
  END IF;
END $$;

-- 4. Expand webhook_events event_type constraint to support full Section 28 events
DO $$
DECLARE
  v_cname text;
BEGIN
  FOR v_cname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'webhook_events'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%event_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.webhook_events DROP CONSTRAINT IF EXISTS %I', v_cname);
  END LOOP;

  ALTER TABLE public.webhook_events ADD CONSTRAINT webhook_events_event_type_v2_check
    CHECK (event_type IN (
      'payment.submitted',
      'payment.approved',
      'payment.rejected',
      'payment.notification_failed',
      'merchant.invited',
      'merchant.activated',
      'subscription.activated',
      'subscription.expiring',
      'subscription.expired',
      'subscription.renewed'
    ));
END $$;

-- 5. WhatsApp HITL Single-Use Approval Tokens, Durable Jobs, Logs & Replay Protection
CREATE TABLE IF NOT EXISTS public.payment_approval_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id uuid NOT NULL REFERENCES public.payment_requests(id) ON DELETE CASCADE,
  token_digest text NOT NULL UNIQUE,
  action text NOT NULL CHECK (action IN ('APPROVE', 'REJECT', 'REVIEW_LATER')),
  admin_whatsapp_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_approval_tokens_req
  ON public.payment_approval_tokens (payment_request_id, action);

CREATE TABLE IF NOT EXISTS public.notification_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type text NOT NULL CHECK (job_type IN (
    'WHATSAPP_PAYMENT_APPROVAL',
    'MERCHANT_INVITE',
    'SUBSCRIPTION_REMINDER',
    'SUBSCRIPTION_EXPIRED'
  )),
  idempotency_key text NOT NULL UNIQUE,
  payment_request_id uuid REFERENCES public.payment_requests(id) ON DELETE CASCADE,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  application_id uuid REFERENCES public.merchant_applications(id) ON DELETE CASCADE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN (
    'PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'DEAD_LETTER'
  )),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  next_retry_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  locked_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_jobs_pending
  ON public.notification_jobs (status, next_retry_at)
  WHERE status IN ('PENDING', 'FAILED');

DROP TRIGGER IF EXISTS trg_notification_jobs_updated_at ON public.notification_jobs;
CREATE TRIGGER trg_notification_jobs_updated_at
  BEFORE UPDATE ON public.notification_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.notification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES public.notification_jobs(id) ON DELETE SET NULL,
  payment_request_id uuid REFERENCES public.payment_requests(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (channel IN ('WHATSAPP', 'IN_APP', 'EMAIL')),
  recipient_masked text NOT NULL,
  external_message_id text,
  status text NOT NULL CHECK (status IN ('SENT', 'FAILED', 'SKIPPED')),
  response_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_inbound_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id text NOT NULL UNIQUE,
  sender_whatsapp_id text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_status text NOT NULL DEFAULT 'RECEIVED' CHECK (processed_status IN (
    'RECEIVED', 'PROCESSED', 'IGNORED', 'REJECTED'
  )),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- RLS & Strict Privileges
ALTER TABLE public.payment_approval_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_inbound_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.payment_approval_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE public.notification_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_inbound_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notification_jobs_admin_select ON public.notification_jobs;
CREATE POLICY notification_jobs_admin_select ON public.notification_jobs
  FOR SELECT USING (public.is_platform_admin());

DROP POLICY IF EXISTS notification_logs_admin_select ON public.notification_logs;
CREATE POLICY notification_logs_admin_select ON public.notification_logs
  FOR SELECT USING (public.is_platform_admin());

DROP POLICY IF EXISTS whatsapp_inbound_events_admin_select ON public.whatsapp_inbound_events;
CREATE POLICY whatsapp_inbound_events_admin_select ON public.whatsapp_inbound_events
  FOR SELECT USING (public.is_platform_admin());

REVOKE ALL ON public.payment_approval_tokens FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.notification_jobs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.notification_logs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.whatsapp_inbound_events FROM anon, authenticated;

-- 6. Updated submit_payment_request with SHA-256 fraud flags & transactional notification job
DROP FUNCTION IF EXISTS public.submit_payment_request(text, uuid, text, uuid, uuid, text, text, text, date, text, text, text);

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
  v_app public.merchant_applications%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_norm_ref text;
  v_dup_evidence boolean := false;
  v_dup_ref_warn boolean := false;
  v_req_id uuid;
  v_event_id uuid;
  v_job_id uuid;
  v_merchant_name text;
  v_business_name text;
BEGIN
  IF p_purpose NOT IN ('INITIAL_SUBSCRIPTION', 'RENEWAL', 'PLAN_CHANGE') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_PURPOSE' USING ERRCODE = '22023';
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
      p_ip_hash
    )
    RETURNING id INTO v_req_id;

    UPDATE public.merchant_applications
    SET status = 'PAYMENT_SUBMITTED'
    WHERE id = v_app.id;

    INSERT INTO public.audit_logs (actor_role, action, target_type, target_id, metadata)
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

    SELECT * INTO v_plan
    FROM public.plans
    WHERE code = COALESCE(NULLIF(trim(p_plan_code), ''), v_sub.plan_code) AND is_active = true;

    IF NOT FOUND THEN
      SELECT * INTO v_plan FROM public.plans WHERE code = 'starter' LIMIT 1;
    END IF;

    v_merchant_name := trim(p_sender_name);
    v_business_name := v_org.name;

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
      p_ip_hash,
      p_user_id
    )
    RETURNING id INTO v_req_id;

    INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
    VALUES (
      p_organization_id,
      p_user_id,
      'OWNER',
      'RENEWAL_PAYMENT_SUBMITTED',
      'payment_request',
      v_req_id,
      jsonb_build_object('subscription_id', v_sub.id, 'purpose', p_purpose, 'amount', v_plan.price_egp)
    );

    INSERT INTO public.notifications (organization_id, subscription_id, user_id, type, title, body, metadata)
    VALUES (
      p_organization_id,
      v_sub.id,
      p_user_id,
      'PAYMENT_SUBMITTED',
      'Renewal payment received for review',
      'تم استلام طلب الدفع. جاري التأكد من وصول التحويل، وسيتم تفعيل التجديد بعد الموافقة.',
      jsonb_build_object('payment_request_id', v_req_id, 'amount', v_plan.price_egp)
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

  -- Enqueue durable notification job for Python WhatsApp approval service
  INSERT INTO public.notification_jobs (
    job_type,
    idempotency_key,
    payment_request_id,
    organization_id,
    application_id,
    payload
  )
  VALUES (
    'WHATSAPP_PAYMENT_APPROVAL',
    'wa.approval:' || v_req_id::text,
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

-- 7. Server-only WhatsApp HITL Decision Processor (called by authenticated Python FastAPI service via service_role)
CREATE OR REPLACE FUNCTION public.automation_process_whatsapp_decision(
  p_token_digest text,
  p_admin_whatsapp_id text,
  p_verified_bank_tx_id text DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_invitation_token_digest text DEFAULT NULL,
  p_invitation_expires_at timestamptz DEFAULT (now() + interval '7 days')
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tok public.payment_approval_tokens%ROWTYPE;
  v_req public.payment_requests%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_app public.merchant_applications%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_payment_id uuid;
  v_invitation_id uuid;
  v_verified_tx text;
  v_base_time timestamptz;
  v_new_ends_at timestamptz;
  v_prev_status text;
  v_hist_event text;
BEGIN
  SELECT * INTO v_tok
  FROM public.payment_approval_tokens
  WHERE token_digest = p_token_digest
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'APPROVAL_TOKEN_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_tok.admin_whatsapp_id <> trim(p_admin_whatsapp_id) THEN
    RAISE EXCEPTION 'APPROVAL_SENDER_UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF v_tok.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'APPROVAL_TOKEN_ALREADY_USED' USING ERRCODE = 'P0001';
  END IF;

  IF v_tok.expires_at <= now() THEN
    RAISE EXCEPTION 'APPROVAL_TOKEN_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_req
  FROM public.payment_requests
  WHERE id = v_tok.payment_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_REQUEST_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.status NOT IN ('PENDING_VERIFICATION', 'SUBMITTED', 'CORRECTION_REQUIRED') THEN
    RAISE EXCEPTION 'PAYMENT_REQUEST_NOT_PENDING' USING ERRCODE = 'P0001';
  END IF;

  -- Mark token consumed atomically inside transaction
  UPDATE public.payment_approval_tokens SET used_at = now() WHERE id = v_tok.id;

  IF v_tok.action = 'REVIEW_LATER' THEN
    INSERT INTO public.audit_logs (organization_id, actor_role, action, target_type, target_id, metadata)
    VALUES (
      v_req.organization_id,
      'PLATFORM_ADMIN',
      'WHATSAPP_PAYMENT_REVIEW_LATER',
      'payment_request',
      v_req.id,
      jsonb_build_object('admin_whatsapp_id', p_admin_whatsapp_id)
    );
    RETURN jsonb_build_object('payment_request_id', v_req.id, 'status', v_req.status, 'action', 'REVIEW_LATER');
  END IF;

  IF v_tok.action = 'REJECT' THEN
    UPDATE public.payment_requests
    SET status = 'REJECTED',
        verified_at = now(),
        rejection_reason = COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Rejected via WhatsApp review')
    WHERE id = v_req.id;

    IF v_req.application_id IS NOT NULL THEN
      UPDATE public.merchant_applications
      SET status = 'REJECTED',
          rejection_reason = COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Rejected via WhatsApp review')
      WHERE id = v_req.application_id;
    END IF;

    INSERT INTO public.webhook_events (event_type, idempotency_key, organization_id, application_id, payload)
    VALUES (
      'payment.rejected',
      'payment.rejected:' || v_req.id::text,
      v_req.organization_id,
      v_req.application_id,
      jsonb_build_object('payment_request_id', v_req.id, 'channel', 'WHATSAPP')
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    INSERT INTO public.audit_logs (organization_id, actor_role, action, target_type, target_id, metadata)
    VALUES (
      v_req.organization_id,
      'PLATFORM_ADMIN',
      'WHATSAPP_PAYMENT_REJECTED',
      'payment_request',
      v_req.id,
      jsonb_build_object('admin_whatsapp_id', p_admin_whatsapp_id)
    );

    RETURN jsonb_build_object('payment_request_id', v_req.id, 'status', 'REJECTED', 'action', 'REJECT');
  END IF;

  -- APPROVE
  SELECT * INTO v_plan FROM public.plans WHERE id = v_req.plan_id;
  v_verified_tx := upper(regexp_replace(
    trim(COALESCE(NULLIF(p_verified_bank_tx_id, ''), v_req.transaction_reference_normalized)),
    '[^A-Za-z0-9]+', '', 'g'
  ));

  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE (payment_method = v_req.payment_method AND transaction_reference_normalized = v_req.transaction_reference_normalized)
       OR verified_bank_transaction_id = v_verified_tx
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_TRANSACTION_REFERENCE' USING ERRCODE = '23505';
  END IF;

  v_payment_id := gen_random_uuid();
  -- Use first active platform admin user_id for verified_by foreign key when approved via WhatsApp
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
    verified_by,
    paid_at,
    metadata
  )
  VALUES (
    v_payment_id,
    v_req.id,
    v_req.application_id,
    v_req.organization_id,
    v_req.subscription_id,
    v_req.plan_id,
    v_req.plan_code,
    v_req.expected_amount,
    v_req.currency,
    v_req.payment_method,
    v_req.transaction_reference_normalized,
    v_verified_tx,
    v_req.transfer_date,
    (SELECT user_id FROM public.profiles WHERE platform_role = 'PLATFORM_ADMIN' ORDER BY created_at ASC LIMIT 1),
    now(),
    jsonb_build_object('purpose', v_req.purpose, 'approved_via', 'WHATSAPP', 'admin_whatsapp_id', p_admin_whatsapp_id)
  );

  UPDATE public.payment_requests
  SET status = 'APPROVED',
      verified_bank_transaction_id = v_verified_tx,
      verified_at = now()
  WHERE id = v_req.id;

  IF v_req.purpose = 'INITIAL_SUBSCRIPTION' THEN
    IF p_invitation_token_digest IS NULL OR length(trim(p_invitation_token_digest)) < 32 THEN
      RAISE EXCEPTION 'INVITATION_TOKEN_DIGEST_REQUIRED' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_app FROM public.merchant_applications WHERE id = v_req.application_id FOR UPDATE;
    UPDATE public.merchant_applications SET status = 'APPROVED' WHERE id = v_app.id;

    v_invitation_id := gen_random_uuid();
    INSERT INTO public.merchant_invitations (
      id, application_id, payment_id, plan_id, email, token_digest, status, invited_by, expires_at
    )
    VALUES (
      v_invitation_id,
      v_app.id,
      v_payment_id,
      v_plan.id,
      lower(trim(v_app.email)),
      p_invitation_token_digest,
      'PENDING',
      (SELECT user_id FROM public.profiles WHERE platform_role = 'PLATFORM_ADMIN' ORDER BY created_at ASC LIMIT 1),
      p_invitation_expires_at
    )
    ON CONFLICT (application_id) DO NOTHING;

    INSERT INTO public.webhook_events (event_type, idempotency_key, application_id, payload)
    VALUES (
      'payment.approved',
      'payment.approved:' || v_payment_id::text,
      v_app.id,
      jsonb_build_object('payment_id', v_payment_id, 'payment_request_id', v_req.id, 'channel', 'WHATSAPP')
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  ELSE
    SELECT * INTO v_sub
    FROM public.subscriptions
    WHERE id = v_req.subscription_id AND organization_id = v_req.organization_id
    FOR UPDATE;

    v_prev_status := v_sub.status;
    v_base_time := CASE
      WHEN v_sub.status = 'ACTIVE' AND v_sub.current_period_ends_at IS NOT NULL AND v_sub.current_period_ends_at > now()
        THEN v_sub.current_period_ends_at
      ELSE now()
    END;
    v_new_ends_at := v_base_time + make_interval(months => GREATEST(v_plan.billing_period_months, 1));
    v_hist_event := CASE WHEN v_base_time > now() THEN 'EARLY_RENEWAL_EXTENDED' ELSE 'RENEWED' END;

    UPDATE public.subscriptions
    SET
      plan_id = v_plan.id,
      plan_code = v_plan.code,
      status = 'ACTIVE',
      starts_at = COALESCE(starts_at, now()),
      current_period_starts_at = CASE
        WHEN v_sub.status = 'ACTIVE' AND v_sub.current_period_ends_at > now()
          THEN COALESCE(v_sub.current_period_starts_at, now())
        ELSE now()
      END,
      current_period_ends_at = v_new_ends_at,
      last_confirmed_payment_id = v_payment_id,
      expired_at = NULL,
      renewal_reminder_7d_for_period = NULL,
      renewal_reminder_3d_for_period = NULL,
      updated_by = NULL
    WHERE id = v_sub.id;

    INSERT INTO public.subscription_history (
      subscription_id, organization_id, plan_id, plan_code, payment_id,
      event_type, previous_status, new_status, period_starts_at, period_ends_at, note
    )
    VALUES (
      v_sub.id, v_sub.organization_id, v_plan.id, v_plan.code, v_payment_id,
      v_hist_event, v_prev_status, 'ACTIVE', now(), v_new_ends_at,
      'Renewed via WhatsApp payment approval'
    );
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_req.organization_id,
    'PLATFORM_ADMIN',
    'WHATSAPP_PAYMENT_APPROVED',
    'payment',
    v_payment_id,
    jsonb_build_object('payment_request_id', v_req.id, 'verified_bank_tx_id', v_verified_tx)
  );

  RETURN jsonb_build_object(
    'payment_request_id', v_req.id,
    'status', 'APPROVED',
    'action', 'APPROVE',
    'payment_id', v_payment_id,
    'invitation_id', v_invitation_id,
    'email', v_app.email
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_payment_request(text, uuid, text, uuid, uuid, text, text, text, date, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_payment_request(text, uuid, text, uuid, uuid, text, text, text, date, text, text, text, text, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.automation_process_whatsapp_decision(text, text, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.automation_process_whatsapp_decision(text, text, text, text, text, timestamptz) TO service_role;
