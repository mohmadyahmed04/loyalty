-- ============================================================================
-- Migration 0019: Stabilization Indexes, RLS InitPlan Fix & RPC Security Hardening
-- Non-destructive, additive, and fully reversible.
-- Does NOT drop any table, column, or historical record.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Fix Supabase Advisor `auth_rls_initplan` warnings (wrap auth.uid() in SELECT)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_self_or_admin ON public.profiles;
CREATE POLICY profiles_select_self_or_admin ON public.profiles
  FOR SELECT
  USING ((user_id = (SELECT auth.uid())) OR public.is_platform_admin());

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS memberships_select_self_or_owner ON public.organization_memberships;
CREATE POLICY memberships_select_self_or_owner ON public.organization_memberships
  FOR SELECT
  USING ((user_id = (SELECT auth.uid())) OR public.is_org_owner(organization_id));

-- ----------------------------------------------------------------------------
-- 2. Targeted Composite Indexes for Active High-Frequency Merchant & Customer Queries
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_loyalty_accounts_org_customer
  ON public.loyalty_accounts (organization_id, customer_id);

CREATE INDEX IF NOT EXISTS idx_loyalty_accounts_org_returning
  ON public.loyalty_accounts (organization_id, total_visits, last_visit_at DESC);

CREATE INDEX IF NOT EXISTS idx_visits_org_status_visited_at
  ON public.visits (organization_id, status, visited_at DESC);

CREATE INDEX IF NOT EXISTS idx_visits_org_account_visited_at
  ON public.visits (organization_id, loyalty_account_id, visited_at DESC);

CREATE INDEX IF NOT EXISTS idx_rewards_org_status_expires
  ON public.rewards (organization_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_rewards_org_customer_earned
  ON public.rewards (organization_id, customer_id, earned_at DESC);

CREATE INDEX IF NOT EXISTS idx_digital_cards_org_account_status
  ON public.digital_cards (organization_id, loyalty_account_id, status);

CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_org_account_created
  ON public.loyalty_ledger (organization_id, loyalty_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_subscriptions_org_plan
  ON public.subscriptions (organization_id, plan_id);

CREATE INDEX IF NOT EXISTS idx_payment_requests_org_created
  ON public.payment_requests (organization_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. Fix Mutable search_path on Trigger & Helper Functions
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  fn_sig text;
  target_fns text[] := ARRAY[
    'public.set_updated_at()',
    'public.validate_design_config(jsonb)',
    'public.validate_offer_config(jsonb)',
    'public.prevent_mutation()',
    'public.protect_profile_role()',
    'public.prevent_payment_tampering()'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY target_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', fn_sig);
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Lock Down SECURITY DEFINER RPC EXECUTE Privileges
--    - Revoke PUBLIC & anon on all admin, automation, staff, merchant, and internal
--      functions so they are never exposed to unauthenticated /rest/v1/rpc calls.
--    - Service role retains execute for server-side public API routes (/api/public/*).
--    - Authenticated retains execute ONLY for legitimate owner/staff/admin RPCs.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  fn_sig text;
  anon_revoked_fns text[] := ARRAY[
    'public.accept_staff_invitation(text)',
    'public.admin_approve_payment_request(uuid, text, text, text)',
    'public.admin_archive_plan(uuid)',
    'public.admin_get_conversion_funnel(integer)',
    'public.admin_get_dashboard_analytics()',
    'public.admin_get_platform_stats()',
    'public.admin_grant_complimentary_subscription(uuid, timestamptz, text, text)',
    'public.admin_publish_plan(uuid)',
    'public.admin_reissue_merchant_invitation(uuid, text)',
    'public.admin_reject_payment_request(uuid, text)',
    'public.admin_request_payment_correction(uuid, text)',
    'public.admin_review_legacy_merchant(uuid, text, text)',
    'public.admin_set_organization_status(uuid, text)',
    'public.admin_set_organization_status(uuid, text, text)',
    'public.admin_suspend_or_restore_subscription(uuid, text, text)',
    'public.admin_update_subscription(uuid, text, text, integer)',
    'public.anonymize_customer(uuid)',
    'public.automation_process_whatsapp_decision(text, text, text, text, text, timestamptz)',
    'public.check_and_increment_rate_limit(text, integer, integer)',
    'public.complete_merchant_invitation(text)',
    'public.consume_staff_recovery_code(uuid, text)',
    'public.create_loyalty_program_for_org(uuid, text, jsonb, jsonb)',
    'public.create_merchant_organization(text, text, text, text, text, text, text, text)',
    'public.create_staff_recovery_code(uuid, text)',
    'public.enroll_customer_with_card(text, text, text, text, text, boolean, boolean, text, text, text, text, text, text, text, text, text)',
    'public.get_customer_card_by_access_digest(text)',
    'public.get_loyalty_account_for_staff(uuid)',
    'public.get_merchant_application_by_access_digest(uuid, text)',
    'public.get_merchant_invitation_preview(text)',
    'public.issue_customer_access_token_for_recovery(uuid, uuid, text, text, text, text, text)',
    'public.issue_customer_session_for_access_digest(text, text, text, text)',
    'public.lookup_customer_recovery_record(text, text)',
    'public.publish_loyalty_program(uuid, text)',
    'public.record_loyalty_visit(uuid, uuid, text, numeric, integer)',
    'public.record_recovery_failure(uuid)',
    'public.redeem_loyalty_reward(uuid, uuid, text)',
    'public.reissue_digital_card(uuid, text, text, text)',
    'public.resolve_customer_session_for_program(text, text, uuid)',
    'public.resolve_loyalty_card_for_staff(text)',
    'public.rotate_customer_access_tokens(text, text, text, text, text)',
    'public.search_customers_for_staff(uuid, text)',
    'public.set_customer_recovery_credentials(text, text, text)',
    'public.set_program_status(uuid, text)',
    'public.submit_application_payment_evidence(uuid, text, text, text, date, text, text, text, text)',
    'public.submit_merchant_application(text, text, text, text, text, text, text, text, text, text)',
    'public.submit_merchant_renewal_payment(uuid, text, text, text, date, text, text)',
    'public.submit_payment_request(text, uuid, text, uuid, uuid, text, text, text, date, text, text, text, text, text)'
  ];
  service_only_fns text[] := ARRAY[
    'public.automation_process_whatsapp_decision(text, text, text, text, text, timestamptz)',
    'public.check_and_increment_rate_limit(text, integer, integer)',
    'public.consume_staff_recovery_code(uuid, text)',
    'public.enroll_customer_with_card(text, text, text, text, text, boolean, boolean, text, text, text, text, text, text, text, text, text)',
    'public.get_customer_card_by_access_digest(text)',
    'public.get_merchant_application_by_access_digest(uuid, text)',
    'public.get_merchant_invitation_preview(text)',
    'public.issue_customer_access_token_for_recovery(uuid, uuid, text, text, text, text, text)',
    'public.issue_customer_session_for_access_digest(text, text, text, text)',
    'public.lookup_customer_recovery_record(text, text)',
    'public.record_recovery_failure(uuid)',
    'public.resolve_customer_session_for_program(text, text, uuid)',
    'public.rotate_customer_access_tokens(text, text, text, text, text)',
    'public.set_customer_recovery_credentials(text, text, text)',
    'public.submit_application_payment_evidence(uuid, text, text, text, date, text, text, text, text)',
    'public.submit_merchant_application(text, text, text, text, text, text, text, text, text, text)',
    'public.submit_payment_request(text, uuid, text, uuid, uuid, text, text, text, date, text, text, text, text, text)',
    'public.handle_new_user()',
    'public.enforce_loyalty_program_plan_limits()',
    'public.prevent_profile_role_self_escalation()',
    'public.rls_auto_enable()'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY anon_revoked_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', fn_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', fn_sig);
    END IF;
  END LOOP;

  FOREACH fn_sig IN ARRAY service_only_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', fn_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn_sig);
    END IF;
  END LOOP;
END $$;
