-- Add missing RPC create_loyalty_program_for_org called by createProgramDraftAction & duplicateProgramDraftAction.
-- Enforces OWNER membership and relies on trg_enforce_loyalty_program_plan_limits for Starter plan limit (1 program).

CREATE OR REPLACE FUNCTION public.create_loyalty_program_for_org(
  p_template_id uuid DEFAULT NULL,
  p_name text DEFAULT 'Loyalty Card',
  p_draft_design_config jsonb DEFAULT '{}'::jsonb,
  p_draft_offer_config jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_prog_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  SELECT om.organization_id
  INTO v_org_id
  FROM public.organization_memberships om
  WHERE om.user_id = v_uid
    AND om.role = 'OWNER'
    AND om.status = 'ACTIVE'
  ORDER BY om.created_at ASC
  LIMIT 1;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN_OWNER_REQUIRED' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.loyalty_programs (
    organization_id,
    template_id,
    name,
    status,
    draft_design_config,
    draft_offer_config
  )
  VALUES (
    v_org_id,
    p_template_id,
    trim(COALESCE(NULLIF(p_name, ''), 'Loyalty Card')),
    'DRAFT',
    p_draft_design_config,
    p_draft_offer_config
  )
  RETURNING id INTO v_prog_id;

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
    v_org_id,
    v_uid,
    'OWNER',
    'PROGRAM_DRAFT_CREATED',
    'loyalty_program',
    v_prog_id,
    jsonb_build_object('name', trim(COALESCE(NULLIF(p_name, ''), 'Loyalty Card')))
  );

  RETURN jsonb_build_object(
    'program_id', v_prog_id,
    'organization_id', v_org_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_loyalty_program_for_org(uuid, text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_loyalty_program_for_org(uuid, text, jsonb, jsonb) TO authenticated;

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

  IF p_purpose = 'INITIAL_SUBSCRIPTION' AND p_organization_id IS NULL THEN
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
      p_user_id,
      'MERCHANT_OWNER',
      'PAYMENT_EVIDENCE_SUBMITTED',
      'payment_request',
      v_req_id,
      jsonb_build_object(
        'purpose', p_purpose,
        'plan_code', v_plan.code,
        'amount', v_plan.price_egp,
        'duplicate_evidence_warning', v_dup_evidence
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'payment_request_id', v_req_id,
    'status', 'PENDING_VERIFICATION',
    'duplicate_evidence_warning', v_dup_evidence,
    'duplicate_reference_warning', v_dup_ref_warn
  );
END;
$$;
