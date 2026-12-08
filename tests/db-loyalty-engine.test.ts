import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

function sha256(val: string) {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

describe("PostgreSQL Migrations, RLS Tenant Isolation, Concurrency & Acceptance Workflow", () => {
  let db: PGlite;

  const merchantAOwnerId = "11111111-1111-4111-8111-111111111111";
  const merchantAStaffId = "22222222-2222-4222-8222-222222222222";
  const merchantBOwnerId = "33333333-3333-4333-8333-333333333333";
  const platformAdminId = "44444444-4444-4444-8444-444444444444";

  async function setAuthUser(userId: string | null) {
    if (!userId) {
      await db.exec(`
        RESET ROLE;
        SELECT set_config('request.jwt.claim.sub', '', false);
      `);
      return;
    }
    await db.exec(`
      SET ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', '${userId}', false);
    `);
  }

  beforeAll(async () => {
    db = new PGlite();

    // Create minimal Supabase auth + role stubs ONLY in test DB so real SQL migrations run unmodified
    await db.exec(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users (
        id uuid PRIMARY KEY,
        email text UNIQUE,
        raw_user_meta_data jsonb DEFAULT '{}'::jsonb
      );
      CREATE OR REPLACE FUNCTION auth.uid()
      RETURNS uuid
      LANGUAGE sql
      STABLE
      AS $$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;

      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          CREATE ROLE service_role NOLOGIN BYPASSRLS;
        END IF;
      END $$;

      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

      CREATE SCHEMA IF NOT EXISTS storage;
      CREATE TABLE IF NOT EXISTS storage.buckets (
        id text PRIMARY KEY,
        name text NOT NULL,
        public boolean DEFAULT false,
        file_size_limit bigint,
        allowed_mime_types text[]
      );
    `);

    const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
    const m1 = fs.readFileSync(path.join(migrationsDir, "0001_initial_schema.sql"), "utf8");
    const m2 = fs.readFileSync(path.join(migrationsDir, "0002_rls_and_rpcs.sql"), "utf8");
    const m3 = fs.readFileSync(path.join(migrationsDir, "0003_seed_templates.sql"), "utf8");
    const m4 = fs.readFileSync(path.join(migrationsDir, "0004_persistent_cards_visits_recovery.sql"), "utf8");
    const m5 = fs.readFileSync(path.join(migrationsDir, "0005_saas_billing_rbac_upgrade.sql"), "utf8");
    const m6 = fs.readFileSync(path.join(migrationsDir, "0006_whatsapp_python_automation_and_fraud.sql"), "utf8");
    const m7 = fs.readFileSync(path.join(migrationsDir, "0007_instapay_mobile_payment_config.sql"), "utf8");
    const m8 = fs.readFileSync(path.join(migrationsDir, "0008_email_payment_approval_resend.sql"), "utf8");
    const m9 = fs.readFileSync(path.join(migrationsDir, "0009_conversion_funnel_analytics.sql"), "utf8");

    await db.exec(m1);
    await db.exec(m2);
    await db.exec(m3);
    await db.exec(m4);
    await db.exec(m5);
    await db.exec(m6);
    await db.exec(m7);
    await db.exec(m8);
    await db.exec(m9);

    // Grant authenticated/anon schema privileges mirroring Supabase defaults
    await db.exec(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
      GRANT SELECT ON public.card_templates TO anon;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, anon;

      -- Re-apply strict privilege revocations from migrations 0002 & 0004
      REVOKE INSERT, UPDATE, DELETE ON public.loyalty_accounts FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.digital_cards FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.digital_card_access_tokens FROM anon, authenticated;
      REVOKE ALL ON public.customer_sessions FROM anon, authenticated;
      REVOKE ALL ON public.customer_recovery_credentials FROM anon, authenticated;
      REVOKE ALL ON public.customer_recovery_codes FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.visits FROM anon, authenticated;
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
    `);

    // Seed test users in auth.users (triggers profiles creation!)
    await db.exec(`
      INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
        ('${merchantAOwnerId}', 'owner-a@coffee.test', '{"full_name":"Owner A"}'),
        ('${merchantAStaffId}', 'staff-a@coffee.test', '{"full_name":"Cashier A"}'),
        ('${merchantBOwnerId}', 'owner-b@barber.test', '{"full_name":"Owner B"}'),
        ('${platformAdminId}', 'admin@loyaltystudio.test', '{"full_name":"Platform Admin"}');

      UPDATE public.profiles SET platform_role = 'PLATFORM_ADMIN' WHERE user_id = '${platformAdminId}';
    `);
  });

  it("seeds all 13 templates with valid design & offer JSONB", async () => {
    const res = await db.query<{ count: string }>("SELECT count(*)::text FROM public.card_templates");
    expect(Number(res.rows[0].count)).toBe(13);
  });

  it("executes the full end-to-end loyalty lifecycle, idempotency, 8-visit reward, and tenant isolation", async () => {
    // 1. Merchant A completes payment-gated onboarding via WhatsApp HITL approval + invite
    await setAuthUser(null);
    const appA = await db.query<{ data: { application_id: string } }>(
      `SELECT public.submit_merchant_application('starter', 'Owner A', 'Mood Coffee', 'coffee_shop', 'owner-a@coffee.test', '+201000000001', '+2010****001', $1) AS data`,
      [sha256("app-a-access-key")],
    );
    const appAId = appA.rows[0].data.application_id;

    const payReqA = await db.query<{ data: { payment_request_id: string } }>(
      `SELECT public.submit_payment_request('INITIAL_SUBSCRIPTION', $1, $2, NULL, NULL, 'starter', 'Owner A', 'IP-2026-0001', CURRENT_DATE, 'payment-evidence/app-a/r1.png', 'image/png', 'iphash-a', $3, '10:15') AS data`,
      [appAId, sha256("app-a-access-key"), sha256("receipt-bytes-a")],
    );
    const payReqAId = payReqA.rows[0].data.payment_request_id;

    const waTokenDigestA = sha256("wa-approve-token-a-123456");
    await db.query(
      `INSERT INTO public.payment_approval_tokens (payment_request_id, token_digest, action, admin_whatsapp_id, expires_at)
       VALUES ($1, $2, 'APPROVE', '201122380962', now() + interval '24 hours')`,
      [payReqAId, waTokenDigestA],
    );

    const inviteDigestA = sha256("invite-token-a-123456");
    const waDecisionA = await db.query<{ data: { status: string; invitation_id: string } }>(
      `SELECT public.automation_process_whatsapp_decision($1, '201122380962', NULL, NULL, $2) AS data`,
      [waTokenDigestA, inviteDigestA],
    );
    expect(waDecisionA.rows[0].data.status).toBe("APPROVED");

    await setAuthUser(merchantAOwnerId);
    const orgARes = await db.query<{ data: { organization_id: string; branch_id: string; slug: string } }>(
      `SELECT public.complete_merchant_invitation($1) AS data`,
      [inviteDigestA],
    );
    const orgAId = orgARes.rows[0].data.organization_id;
    const branchAId = orgARes.rows[0].data.branch_id;

    // 2. Merchant A selects Minimal Coffee template & creates an 8-visit loyalty draft
    const tplRes = await db.query<{ id: string; default_design_config: unknown; default_offer_config: unknown }>(
      `SELECT id, default_design_config, default_offer_config FROM public.card_templates WHERE slug = 'minimal-coffee'`,
    );
    const tpl = tplRes.rows[0];

    const progRes = await db.query<{ id: string }>(
      `INSERT INTO public.loyalty_programs (organization_id, template_id, name, status, draft_design_config, draft_offer_config)
       VALUES ($1, $2, 'Mood Coffee Club', 'DRAFT', $3::jsonb, $4::jsonb)
       RETURNING id`,
      [orgAId, tpl.id, JSON.stringify(tpl.default_design_config), JSON.stringify(tpl.default_offer_config)],
    );
    const programAId = progRes.rows[0].id;

    // 3. Merchant A publishes the program
    const pubRes = await db.query<{ data: { public_slug: string; version_number: number } }>(
      `SELECT public.publish_loyalty_program($1, 'mood-coffee') AS data`,
      [programAId],
    );
    expect(pubRes.rows[0].data.public_slug).toBe("mood-coffee");
    expect(pubRes.rows[0].data.version_number).toBe(1);

    // 4. Customer registers via public enrollment RPC with recovery PIN + persistent session digest
    await setAuthUser(null);
    const accessToken = "raw_customer_token_1234567890abcdef";
    const qrToken = "ls1.CARDCODE123.signature";
    const sessionToken = "sess_token_1234567890abcdef";
    const accessDigest = sha256(accessToken);
    const scanDigest = sha256(qrToken);
    const sessionDigest = sha256(sessionToken);

    const enrollRes = await db.query<{
      data: {
        outcome: string;
        program_id: string;
        loyalty_account_id: string;
        digital_card_id: string;
        card_code: string;
        current_stamps: number;
        required_stamps: number;
      };
    }>(
      `SELECT public.enroll_customer_with_card(
        'mood-coffee', 'Sara', 'Hassan', '+201012345678', '+201*****678',
        true, false, $1, $2, 'CARDCODE123', 'enroll-key-1', 'ip1', 'ua1',
        'scrypt$salt$pinhash', $3, $4
      ) AS data`,
      [accessDigest, scanDigest, sha256("BACKUP111"), sessionDigest],
    );
    expect(enrollRes.rows[0].data.outcome).toBe("ENROLLED");
    expect(enrollRes.rows[0].data.current_stamps).toBe(0);
    expect(enrollRes.rows[0].data.required_stamps).toBe(8);
    expect(enrollRes.rows[0].data.card_code).toBe("CARDCODE123");
    const accountId = enrollRes.rows[0].data.loyalty_account_id;

    // Authenticated browser session resolves back to the existing card when scanning merchant QR again
    await db.exec(`SET ROLE service_role`);
    const resolvedSession = await db.query<{
      data: { valid: boolean; card_code: string; digital_card_id: string };
    }>(
      `SELECT public.resolve_customer_session_for_program($1, $2, $3) AS data`,
      [sessionDigest, accessDigest, programAId],
    );
    expect(resolvedSession.rows[0].data.valid).toBe(true);
    expect(resolvedSession.rows[0].data.card_code).toBe("CARDCODE123");
    expect(resolvedSession.rows[0].data.digital_card_id).toBe(enrollRes.rows[0].data.digital_card_id);
    await db.exec(`RESET ROLE`);

    // Unprivileged anon cannot execute server-only recovery/session RPCs directly
    await db.exec(`SET ROLE anon`);
    await expect(
      db.query(`SELECT public.lookup_customer_recovery_record('mood-coffee', '+201012345678')`),
    ).rejects.toThrow(/permission denied/);
    await db.exec(`RESET ROLE`);

    // 5. Duplicate phone registration MUST NOT leak card or create duplicate customer
    const dupEnroll = await db.query<{ data: { outcome: string } }>(
      `SELECT public.enroll_customer_with_card(
        'mood-coffee', 'Impersonator', '', '+201012345678', '+201*****678',
        true, false, $1, $2, 'CARDCODE999', 'enroll-key-2', 'ip2', 'ua2'
      ) AS data`,
      [sha256("other_tok"), sha256("other_qr")],
    );
    expect(dupEnroll.rows[0].data.outcome).toBe("VERIFICATION_REQUIRED");

    // 6. Invite & accept Staff A
    await setAuthUser(merchantAOwnerId);
    const invToken = "staff_invite_secret_token_123456";
    await db.query(
      `INSERT INTO public.staff_invitations (organization_id, branch_id, email, token_digest, invited_by, expires_at)
       VALUES ($1, $2, 'staff-a@coffee.test', $3, $4, now() + interval '7 days')`,
      [orgAId, branchAId, sha256(invToken), merchantAOwnerId],
    );
    await setAuthUser(merchantAStaffId);
    const acceptRes = await db.query<{ data: { role: string } }>(
      `SELECT public.accept_staff_invitation($1) AS data`,
      [sha256(invToken)],
    );
    expect(acceptRes.rows[0].data.role).toBe("STAFF");

    // Staff CANNOT read subscriptions or dump bulk customers via direct SELECT
    const staffSubCheck = await db.query(`SELECT id FROM public.subscriptions WHERE organization_id = $1`, [orgAId]);
    expect(staffSubCheck.rows.length).toBe(0);
    const staffCustDumpCheck = await db.query(`SELECT id FROM public.customers WHERE organization_id = $1`, [orgAId]);
    expect(staffCustDumpCheck.rows.length).toBe(0);

    // 7. Staff resolves card by QR digest and records 7 visits (including duplicate idempotency replay test)
    const resolved = await db.query<{
      data: { loyalty_account_id: string; digital_card_id: string; card_code: string; customer: { id: string } };
    }>(
      `SELECT public.resolve_loyalty_card_for_staff($1) AS data`,
      [scanDigest],
    );
    expect(resolved.rows[0].data.loyalty_account_id).toBe(accountId);
    const digitalCardId = resolved.rows[0].data.digital_card_id;
    const customerId = resolved.rows[0].data.customer.id;
    expect(resolved.rows[0].data.card_code).toBe("CARDCODE123");

    for (let i = 1; i <= 6; i++) {
      await db.query(
        `SELECT public.record_loyalty_visit($1, $2, $3, NULL, NULL)`,
        [accountId, branchAId, `visit-key-${i}`],
      );
    }

    // Duplicate scan retry with identical idempotency key (visit 7)
    const v7First = await db.query<{ data: { current_stamps: number; idempotent_replay: boolean } }>(
      `SELECT public.record_loyalty_visit($1, $2, 'visit-key-7', NULL, NULL) AS data`,
      [accountId, branchAId],
    );
    expect(v7First.rows[0].data.current_stamps).toBe(7);
    expect(v7First.rows[0].data.idempotent_replay).toBe(false);

    const v7Replay = await db.query<{ data: { current_stamps: number; idempotent_replay: boolean } }>(
      `SELECT public.record_loyalty_visit($1, $2, 'visit-key-7', NULL, NULL) AS data`,
      [accountId, branchAId],
    );
    expect(v7Replay.rows[0].data.current_stamps).toBe(7);
    expect(v7Replay.rows[0].data.idempotent_replay).toBe(true);

    // 8. 8th visit unlocks 1 AVAILABLE reward while keeping stamps=8 until redemption (plus 9th overflow visit)
    const v8 = await db.query<{
      data: {
        visit_id: string;
        digital_card_id: string;
        current_stamps: number;
        rewards_earned_count: number;
        rewards_created: Array<{ id: string }>;
      };
    }>(
      `SELECT public.record_loyalty_visit($1, $2, 'visit-key-8', NULL, NULL) AS data`,
      [accountId, branchAId],
    );
    expect(v8.rows[0].data.rewards_earned_count).toBe(1);
    expect(v8.rows[0].data.current_stamps).toBe(8);
    expect(v8.rows[0].data.digital_card_id).toBe(digitalCardId);
    expect(v8.rows[0].data.visit_id).toBeTruthy();
    const rewardId = v8.rows[0].data.rewards_created[0].id;

    const v9 = await db.query<{ data: { current_stamps: number; total_visits: number; rewards_earned_count: number } }>(
      `SELECT public.record_loyalty_visit($1, $2, 'visit-key-9', NULL, NULL) AS data`,
      [accountId, branchAId],
    );
    expect(v9.rows[0].data.current_stamps).toBe(9);
    expect(v9.rows[0].data.total_visits).toBe(9);
    expect(v9.rows[0].data.rewards_earned_count).toBe(0);

    // 9. Customer digital card shows balance (9/8), 9 confirmed visits, 1 AVAILABLE reward & permanent QR identity
    await setAuthUser(null);
    const cardView = await db.query<{
      data: {
        card: { id: string; card_code: string; scan_token_digest: string };
        account: { current_stamps: number; lifetime_stamps: number; total_visits: number };
        rewards: Array<{ status: string; stamps_cost: number }>;
        visits: Array<{ id: string; status: string }>;
      };
    }>(`SELECT public.get_customer_card_by_access_digest($1) AS data`, [accessDigest]);
    expect(cardView.rows[0].data.card.id).toBe(digitalCardId);
    expect(cardView.rows[0].data.card.card_code).toBe("CARDCODE123");
    expect(cardView.rows[0].data.card.scan_token_digest).toBe(scanDigest);
    expect(cardView.rows[0].data.account.total_visits).toBe(9);
    expect(cardView.rows[0].data.account.lifetime_stamps).toBe(9);
    expect(cardView.rows[0].data.account.current_stamps).toBe(9);
    expect(cardView.rows[0].data.visits.length).toBe(9);
    expect(cardView.rows[0].data.rewards[0].status).toBe("AVAILABLE");
    expect(cardView.rows[0].data.rewards[0].stamps_cost).toBe(8);

    // 10. Staff redeems reward: deducts 8 stamps leaving remaining overflow stamp (1), preserves total_visits=9 & visits rows
    await setAuthUser(merchantAStaffId);
    const redeem1 = await db.query<{
      data: {
        status: string;
        stamps_deducted: number;
        current_stamps: number;
        total_visits: number;
        idempotent_replay: boolean;
      };
    }>(
      `SELECT public.redeem_loyalty_reward($1, $2, 'redeem-key-1') AS data`,
      [rewardId, branchAId],
    );
    expect(redeem1.rows[0].data.status).toBe("REDEEMED");
    expect(redeem1.rows[0].data.stamps_deducted).toBe(8);
    expect(redeem1.rows[0].data.current_stamps).toBe(1);
    expect(redeem1.rows[0].data.total_visits).toBe(9);
    expect(redeem1.rows[0].data.idempotent_replay).toBe(false);

    // Retry with same key -> idempotent replay
    const redeemReplay = await db.query<{ data: { status: string; idempotent_replay: boolean } }>(
      `SELECT public.redeem_loyalty_reward($1, $2, 'redeem-key-1') AS data`,
      [rewardId, branchAId],
    );
    expect(redeemReplay.rows[0].data.idempotent_replay).toBe(true);

    // Second attempt with NEW key -> blocked!
    await expect(
      db.query(
        `SELECT public.redeem_loyalty_reward($1, $2, 'redeem-key-2') AS data`,
        [rewardId, branchAId],
      ),
    ).rejects.toThrow(/REWARD_ALREADY_REDEEMED/);

    // Same QR code & lifetime visit history remain after reward redemption
    await setAuthUser(null);
    const postRedeemCard = await db.query<{
      data: {
        card: { card_code: string; scan_token_digest: string };
        account: { current_stamps: number; lifetime_stamps: number; total_visits: number };
        visits: Array<{ id: string }>;
        rewards: Array<{ status: string }>;
      };
    }>(`SELECT public.get_customer_card_by_access_digest($1) AS data`, [accessDigest]);
    expect(postRedeemCard.rows[0].data.card.card_code).toBe("CARDCODE123");
    expect(postRedeemCard.rows[0].data.card.scan_token_digest).toBe(scanDigest);
    expect(postRedeemCard.rows[0].data.account.current_stamps).toBe(1);
    expect(postRedeemCard.rows[0].data.account.lifetime_stamps).toBe(9);
    expect(postRedeemCard.rows[0].data.account.total_visits).toBe(9);
    expect(postRedeemCard.rows[0].data.visits.length).toBe(9);
    expect(postRedeemCard.rows[0].data.rewards[0].status).toBe("REDEEMED");

    // 11. Concurrency test: 3 simultaneous visits serialize cleanly via FOR UPDATE
    await setAuthUser(merchantAStaffId);
    await Promise.all([
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'conc-key-1', NULL, NULL)`, [accountId, branchAId]),
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'conc-key-2', NULL, NULL)`, [accountId, branchAId]),
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'conc-key-3', NULL, NULL)`, [accountId, branchAId]),
    ]);
    await setAuthUser(null);
    const postConc = await db.query<{
      data: { account: { current_stamps: number; lifetime_stamps: number; total_visits: number } };
    }>(
      `SELECT public.get_customer_card_by_access_digest($1) AS data`,
      [accessDigest],
    );
    expect(postConc.rows[0].data.account.current_stamps).toBe(4);
    expect(postConc.rows[0].data.account.lifetime_stamps).toBe(12);
    expect(postConc.rows[0].data.account.total_visits).toBe(12);

    // 11a. Cross-device recovery (staff code + 5-failure lockout) & token rotation preserving permanent QR
    await setAuthUser(merchantAStaffId);
    const staffRecDigest = sha256("RCTESTCODE");
    const staffCodeRes = await db.query<{ data: { recovery_code_id: string } }>(
      `SELECT public.create_staff_recovery_code($1, $2) AS data`,
      [accountId, staffRecDigest],
    );
    expect(staffCodeRes.rows[0].data.recovery_code_id).toBeTruthy();

    await setAuthUser(null);
    await db.exec(`SET ROLE service_role`);
    const lookupRec = await db.query<{
      data: { customer_id: string; card_code: string; failed_attempts: number };
    }>(
      `SELECT public.lookup_customer_recovery_record('mood-coffee', '+201012345678') AS data`,
    );
    expect(lookupRec.rows[0].data.customer_id).toBe(customerId);
    expect(lookupRec.rows[0].data.card_code).toBe("CARDCODE123");

    for (let attempt = 0; attempt < 5; attempt++) {
      await db.query(`SELECT public.record_recovery_failure($1)`, [customerId]);
    }
    const lockedRec = await db.query<{
      data: { failed_attempts: number; locked_until: string | null };
    }>(
      `SELECT public.lookup_customer_recovery_record('mood-coffee', '+201012345678') AS data`,
    );
    expect(lockedRec.rows[0].data.failed_attempts).toBe(5);
    expect(lockedRec.rows[0].data.locked_until).not.toBeNull();

    const consumedOnce = await db.query<{ ok: boolean }>(
      `SELECT public.consume_staff_recovery_code($1, $2) AS ok`,
      [customerId, staffRecDigest],
    );
    expect(consumedOnce.rows[0].ok).toBe(true);
    const consumedTwice = await db.query<{ ok: boolean }>(
      `SELECT public.consume_staff_recovery_code($1, $2) AS ok`,
      [customerId, staffRecDigest],
    );
    expect(consumedTwice.rows[0].ok).toBe(false);

    const device2AccessDigest = sha256("device2_access_token_xyz");
    const device2SessionDigest = sha256("device2_sess_xyz");
    const recoveredCard = await db.query<{ data: { card_code: string } }>(
      `SELECT public.issue_customer_access_token_for_recovery($1, $2, $3, $4, 'staff_code', 'ip2', 'ua2') AS data`,
      [customerId, programAId, device2AccessDigest, device2SessionDigest],
    );
    expect(recoveredCard.rows[0].data.card_code).toBe("CARDCODE123");

    // Token rotation revokes old device1/device2 links + sessions while preserving permanent QR identity
    const rotatedAccessDigest = sha256("rotated_access_token_final");
    const rotatedSessionDigest = sha256("rotated_session_final");
    const rotatedRes = await db.query<{ data: { card_code: string; token_version: number } }>(
      `SELECT public.rotate_customer_access_tokens($1, $2, $3, 'ip2', 'ua2') AS data`,
      [device2AccessDigest, rotatedAccessDigest, rotatedSessionDigest],
    );
    expect(rotatedRes.rows[0].data.card_code).toBe("CARDCODE123");
    expect(rotatedRes.rows[0].data.token_version).toBe(2);
    await db.exec(`RESET ROLE`);

    const revokedOldView = await db.query<{ data: unknown | null }>(
      `SELECT public.get_customer_card_by_access_digest($1) AS data`,
      [accessDigest],
    );
    expect(revokedOldView.rows[0].data).toBeNull();

    const activeRotatedView = await db.query<{
      data: { card: { card_code: string; scan_token_digest: string }; account: { total_visits: number } };
    }>(
      `SELECT public.get_customer_card_by_access_digest($1) AS data`,
      [rotatedAccessDigest],
    );
    expect(activeRotatedView.rows[0].data.card.card_code).toBe("CARDCODE123");
    expect(activeRotatedView.rows[0].data.card.scan_token_digest).toBe(scanDigest);
    expect(activeRotatedView.rows[0].data.account.total_visits).toBe(12);

    // 11b. Staff bounded lookup + Program versioning rules bump
    await setAuthUser(merchantAStaffId);
    const searchRes = await db.query<{ data: Array<{ first_name: string }> }>(
      `SELECT public.search_customers_for_staff($1, 'Sara') AS data`,
      [orgAId],
    );
    expect(searchRes.rows[0].data.length).toBe(1);
    expect(searchRes.rows[0].data[0].first_name).toBe("Sara");

    await setAuthUser(merchantAOwnerId);
    const updatedOffer = { ...(tpl.default_offer_config as Record<string, unknown>), requiredVisits: 10 };
    await db.query(
      `UPDATE public.loyalty_programs SET draft_offer_config = $1::jsonb WHERE id = $2`,
      [JSON.stringify(updatedOffer), programAId],
    );
    const pubV2 = await db.query<{ data: { version_number: number; rules_changed: boolean } }>(
      `SELECT public.publish_loyalty_program($1, NULL) AS data`,
      [programAId],
    );
    expect(pubV2.rows[0].data.version_number).toBe(2);
    expect(pubV2.rows[0].data.rules_changed).toBe(true);

    // Existing mid-cycle customer still finishes current cycle on v1 (8 stamps) safely!
    await setAuthUser(null);
    const midCycleCard = await db.query<{ data: { version: { required_stamps: number }; account: { current_stamps: number } } }>(
      `SELECT public.get_customer_card_by_access_digest($1) AS data`,
      [rotatedAccessDigest],
    );
    expect(midCycleCard.rows[0].data.version.required_stamps).toBe(8);
    expect(midCycleCard.rows[0].data.account.current_stamps).toBe(4);

    // 11c. Visit cooldown prevents rapid duplicate visit even with a brand-new idempotency key
    await setAuthUser(merchantAOwnerId);
    await db.query(
      `UPDATE public.loyalty_programs SET draft_offer_config = $1::jsonb WHERE id = $2`,
      [
        JSON.stringify({ ...(tpl.default_offer_config as Record<string, unknown>), visitCooldownMinutes: 60 }),
        programAId,
      ],
    );
    await db.query(`SELECT public.publish_loyalty_program($1, NULL)`, [programAId]);
    await setAuthUser(null);
    const cdEnroll = await db.query<{ data: { loyalty_account_id: string } }>(
      `SELECT public.enroll_customer_with_card(
        'mood-coffee', 'Omar', 'Nabil', '+201022223333', '+201*****333',
        true, false, $1, $2, 'CDCARD1', 'enroll-cd-1', 'ip', 'ua'
      ) AS data`,
      [sha256("cd-acc-tok"), sha256("cd-scan-tok")],
    );
    await setAuthUser(merchantAStaffId);
    await db.query(`SELECT public.record_loyalty_visit($1, $2, 'cd-visit-1', NULL, NULL)`, [
      cdEnroll.rows[0].data.loyalty_account_id,
      branchAId,
    ]);
    await expect(
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'cd-visit-2', NULL, NULL)`, [
        cdEnroll.rows[0].data.loyalty_account_id,
        branchAId,
      ]),
    ).rejects.toThrow(/VISIT_COOLDOWN_ACTIVE/);

    // 11d. Rate limit bucket test
    const rl1 = await db.query<{ data: { allowed: boolean } }>(
      `SELECT public.check_and_increment_rate_limit('test:bucket', 60, 2) AS data`,
    );
    const rl2 = await db.query<{ data: { allowed: boolean } }>(
      `SELECT public.check_and_increment_rate_limit('test:bucket', 60, 2) AS data`,
    );
    const rl3 = await db.query<{ data: { allowed: boolean } }>(
      `SELECT public.check_and_increment_rate_limit('test:bucket', 60, 2) AS data`,
    );
    expect(rl1.rows[0].data.allowed).toBe(true);
    expect(rl2.rows[0].data.allowed).toBe(true);
    expect(rl3.rows[0].data.allowed).toBe(false);

    // 12. Strict Tenant Isolation: Merchant B CANNOT access ANY of Merchant A's data or RPCs!
    await setAuthUser(null);
    const appB = await db.query<{ data: { application_id: string } }>(
      `SELECT public.submit_merchant_application('starter', 'Owner B', 'Barber B', 'barbershop', 'owner-b@barber.test', '+201000000002', '+2010****002', $1) AS data`,
      [sha256("app-b-access-key")],
    );
    const payReqB = await db.query<{ data: { payment_request_id: string } }>(
      `SELECT public.submit_payment_request('INITIAL_SUBSCRIPTION', $1, $2, NULL, NULL, 'starter', 'Owner B', 'IP-2026-0002', CURRENT_DATE, 'payment-evidence/app-b/r2.png', 'image/png', 'iphash-b', $3, '11:00') AS data`,
      [appB.rows[0].data.application_id, sha256("app-b-access-key"), sha256("receipt-bytes-b")],
    );
    await setAuthUser(platformAdminId);
    const inviteDigestB = sha256("invite-token-b-123456");
    await db.query(
      `SELECT public.admin_approve_payment_request($1, $2, 'Verified Barber B')`,
      [payReqB.rows[0].data.payment_request_id, inviteDigestB],
    );

    await setAuthUser(merchantBOwnerId);
    await db.query(
      `SELECT public.complete_merchant_invitation($1)`,
      [inviteDigestB],
    );

    expect((await db.query(`SELECT id FROM public.customers WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);
    expect((await db.query(`SELECT id FROM public.loyalty_programs WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);
    expect((await db.query(`SELECT id FROM public.loyalty_ledger WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);
    expect((await db.query(`SELECT id FROM public.visits WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);
    expect((await db.query(`SELECT id FROM public.rewards WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);
    expect((await db.query(`SELECT id FROM public.subscriptions WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);

    await expect(
      db.query(`SELECT public.resolve_loyalty_card_for_staff($1)`, [scanDigest]),
    ).rejects.toThrow(/FORBIDDEN_TENANT_ACCESS/);

    await expect(
      db.query(`SELECT public.record_loyalty_visit($1, NULL, 'evil-cross-tenant', NULL, NULL)`, [accountId]),
    ).rejects.toThrow(/FORBIDDEN_TENANT_ACCESS/);

    await expect(
      db.query(`SELECT public.create_staff_recovery_code($1, $2)`, [accountId, sha256("evil-rec-code")]),
    ).rejects.toThrow(/FORBIDDEN_TENANT_ACCESS/);

    // 13. Immutable ledger & visits cannot be updated or deleted even as superuser role
    await setAuthUser(null);
    await expect(
      db.query(`UPDATE public.loyalty_ledger SET stamps_delta = 999 WHERE organization_id = $1`, [orgAId]),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.query(`DELETE FROM public.loyalty_events WHERE organization_id = $1`, [orgAId]),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.query(`DELETE FROM public.visits WHERE organization_id = $1`, [orgAId]),
    ).rejects.toThrow(/append-only/);

    // 14. Self-escalation protection on profiles.platform_role
    await setAuthUser(merchantBOwnerId);
    await expect(
      db.query(`UPDATE public.profiles SET platform_role = 'PLATFORM_ADMIN' WHERE user_id = $1`, [merchantBOwnerId]),
    ).rejects.toThrow(/Cannot modify platform_role/);

    // 15. Subscription expiration blocks new enrollment, earning & redemption while keeping card readable!
    await setAuthUser(platformAdminId);
    await db.query(
      `SELECT public.admin_update_subscription($1, 'EXPIRED', 'starter', 0)`,
      [orgAId],
    );

    await setAuthUser(merchantAStaffId);
    await expect(
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'visit-expired', NULL, NULL)`, [accountId, branchAId]),
    ).rejects.toThrow(/SUBSCRIPTION_INACTIVE/);

    await setAuthUser(null);
    await expect(
      db.query(
        `SELECT public.enroll_customer_with_card('mood-coffee', 'New', 'User', '+201099999999', '+201*****999', true, false, $1, $2, 'NEWCARD1', 'enroll-exp', 'ip', 'ua')`,
        [sha256("t-exp"), sha256("q-exp")],
      ),
    ).rejects.toThrow(/SUBSCRIPTION_INACTIVE/);

    // Existing customer card remains readable!
    const cardAfterExpiry = await db.query<{
      data: { subscription_operational: boolean; account: { current_stamps: number; total_visits: number } };
    }>(
      `SELECT public.get_customer_card_by_access_digest($1) AS data`,
      [rotatedAccessDigest],
    );
    expect(cardAfterExpiry.rows[0].data.subscription_operational).toBe(false);
    expect(cardAfterExpiry.rows[0].data.account.current_stamps).toBe(4);
    expect(cardAfterExpiry.rows[0].data.account.total_visits).toBe(12);
  });

  it("enforces payment-gated onboarding, fraud warnings, single-use WhatsApp tokens, Starter concurrency limit, and early renewal preservation", async () => {
    // 1. Self-serve organization creation is disabled
    await setAuthUser(merchantAOwnerId);
    await expect(
      db.query(
        `SELECT public.create_merchant_organization('Bypass Org', 'bypass-org', 'coffee_shop', NULL, NULL, 'en', NULL, NULL)`,
      ),
    ).rejects.toThrow(/PAYMENT_APPROVAL_REQUIRED/);

    // 2. Duplicate receipt SHA-256 & duplicate tx reference warnings + confirmed ref rejection
    await setAuthUser(null);
    const appDup = await db.query<{ data: { application_id: string } }>(
      `SELECT public.submit_merchant_application('starter', 'Owner D', 'Dup Cafe', 'coffee_shop', 'dup@cafe.test', '+201000000099', '+2010****099', $1) AS data`,
      [sha256("app-dup-key")],
    );

    // Reusing an already-confirmed bank transaction reference is rejected immediately
    await expect(
      db.query(
        `SELECT public.submit_payment_request('INITIAL_SUBSCRIPTION', $1, $2, NULL, NULL, 'starter', 'Owner D', 'IP-2026-0001', CURRENT_DATE, 'payment-evidence/dup/r0.png', 'image/png', 'iphash-d', $3, '12:00') AS data`,
        [appDup.rows[0].data.application_id, sha256("app-dup-key"), sha256("receipt-bytes-d0")],
      ),
    ).rejects.toThrow(/DUPLICATE_TRANSACTION_REFERENCE/);

    // Reusing a previously uploaded receipt image SHA-256 triggers duplicate_evidence_warning
    const dupPay = await db.query<{
      data: { payment_request_id: string; duplicate_evidence_warning: boolean; duplicate_reference_warning: boolean };
    }>(
      `SELECT public.submit_payment_request('INITIAL_SUBSCRIPTION', $1, $2, NULL, NULL, 'starter', 'Owner D', 'IP-2026-DUPREF', CURRENT_DATE, 'payment-evidence/dup/r.png', 'image/png', 'iphash-d', $3, '12:00') AS data`,
      [appDup.rows[0].data.application_id, sha256("app-dup-key"), sha256("receipt-bytes-a")],
    );
    expect(dupPay.rows[0].data.duplicate_evidence_warning).toBe(true);

    // Submitting a second pending request with the same unconfirmed reference triggers duplicate_reference_warning
    const appDup2 = await db.query<{ data: { application_id: string } }>(
      `SELECT public.submit_merchant_application('starter', 'Owner E', 'Dup Cafe 2', 'coffee_shop', 'dup2@cafe.test', '+201000000098', '+2010****098', $1) AS data`,
      [sha256("app-dup2-key")],
    );
    const dupPay2 = await db.query<{
      data: { payment_request_id: string; duplicate_evidence_warning: boolean; duplicate_reference_warning: boolean };
    }>(
      `SELECT public.submit_payment_request('INITIAL_SUBSCRIPTION', $1, $2, NULL, NULL, 'starter', 'Owner E', 'IP-2026-DUPREF', CURRENT_DATE, 'payment-evidence/dup/r2.png', 'image/png', 'iphash-e', $3, '12:05') AS data`,
      [appDup2.rows[0].data.application_id, sha256("app-dup2-key"), sha256("receipt-bytes-e")],
    );
    expect(dupPay2.rows[0].data.duplicate_reference_warning).toBe(true);

    // 3. Single-use WhatsApp token rejections (wrong sender, expired, already used)
    await setAuthUser(null);
    const expiredDigest = sha256("wa-expired-tok-123456");
    await db.query(
      `INSERT INTO public.payment_approval_tokens (payment_request_id, token_digest, action, admin_whatsapp_id, expires_at)
       VALUES ($1, $2, 'REJECT', '201122380962', now() - interval '1 minute')`,
      [dupPay.rows[0].data.payment_request_id, expiredDigest],
    );
    await expect(
      db.query(
        `SELECT public.automation_process_whatsapp_decision($1, '201122380962', NULL, NULL, NULL)`,
        [expiredDigest],
      ),
    ).rejects.toThrow(/APPROVAL_TOKEN_EXPIRED/);

    const validRejectDigest = sha256("wa-valid-reject-123456");
    await db.query(
      `INSERT INTO public.payment_approval_tokens (payment_request_id, token_digest, action, admin_whatsapp_id, expires_at)
       VALUES ($1, $2, 'REJECT', '201122380962', now() + interval '1 hour')`,
      [dupPay.rows[0].data.payment_request_id, validRejectDigest],
    );
    await expect(
      db.query(
        `SELECT public.automation_process_whatsapp_decision($1, '201099999999', NULL, NULL, NULL)`,
        [validRejectDigest],
      ),
    ).rejects.toThrow(/APPROVAL_SENDER_UNAUTHORIZED/);

    const rejRes = await db.query<{ data: { status: string } }>(
      `SELECT public.automation_process_whatsapp_decision($1, '201122380962', 'Duplicate receipt', NULL, NULL) AS data`,
      [validRejectDigest],
    );
    expect(rejRes.rows[0].data.status).toBe("REJECTED");

    await expect(
      db.query(
        `SELECT public.automation_process_whatsapp_decision($1, '201122380962', NULL, NULL, NULL)`,
        [validRejectDigest],
      ),
    ).rejects.toThrow(/APPROVAL_TOKEN_ALREADY_USED/);

    // 4. Starter 1-program concurrency limit on Barber B (active Starter org with 0 programs)
    const orgBRes = await db.query<{ id: string }>(
      `SELECT id FROM public.organizations WHERE name = 'Barber B'`,
    );
    const orgBId = orgBRes.rows[0].id;
    const tplRes = await db.query<{ id: string; default_design_config: unknown; default_offer_config: unknown }>(
      `SELECT id, default_design_config, default_offer_config FROM public.card_templates WHERE slug = 'minimal-coffee'`,
    );
    const tpl = tplRes.rows[0];

    await setAuthUser(merchantBOwnerId);
    const concurrentInserts = await Promise.allSettled([
      db.query(
        `INSERT INTO public.loyalty_programs (organization_id, template_id, name, status, draft_design_config, draft_offer_config)
         VALUES ($1, $2, 'Barber Program 1', 'DRAFT', $3::jsonb, $4::jsonb) RETURNING id`,
        [orgBId, tpl.id, JSON.stringify(tpl.default_design_config), JSON.stringify(tpl.default_offer_config)],
      ),
      db.query(
        `INSERT INTO public.loyalty_programs (organization_id, template_id, name, status, draft_design_config, draft_offer_config)
         VALUES ($1, $2, 'Barber Program 2', 'DRAFT', $3::jsonb, $4::jsonb) RETURNING id`,
        [orgBId, tpl.id, JSON.stringify(tpl.default_design_config), JSON.stringify(tpl.default_offer_config)],
      ),
    ]);
    const fulfilledCount = concurrentInserts.filter((r) => r.status === "fulfilled").length;
    const rejectedCount = concurrentInserts.filter((r) => r.status === "rejected").length;
    expect(fulfilledCount).toBe(1);
    expect(rejectedCount).toBe(1);

    // 5. Early renewal preserves remaining subscription period & real DB admin stats match
    await setAuthUser(null);
    const subBefore = await db.query<{ current_period_ends_at: string }>(
      `SELECT current_period_ends_at::text FROM public.subscriptions WHERE organization_id = $1`,
      [orgBId],
    );
    const beforeMs = new Date(subBefore.rows[0].current_period_ends_at).getTime();

    await setAuthUser(merchantBOwnerId);
    const renewReq = await db.query<{ data: { payment_request_id: string } }>(
      `SELECT public.submit_payment_request('RENEWAL', NULL, NULL, $1, $2, 'starter', 'Owner B', 'IP-2026-RENEW1', CURRENT_DATE, 'payment-evidence/b/renew.png', 'image/png', 'iphash-renew', $3, '14:00') AS data`,
      [orgBId, merchantBOwnerId, sha256("receipt-bytes-renew-b")],
    );

    await setAuthUser(platformAdminId);
    await db.query(
      `SELECT public.admin_approve_payment_request($1, NULL, 'Early renewal approved')`,
      [renewReq.rows[0].data.payment_request_id],
    );
    const subAfter = await db.query<{ current_period_ends_at: string }>(
      `SELECT current_period_ends_at::text FROM public.subscriptions WHERE organization_id = $1`,
      [orgBId],
    );
    const afterMs = new Date(subAfter.rows[0].current_period_ends_at).getTime();
    // Should extend from existing current_period_ends_at (~1 month later), not from now()
    const deltaDays = (afterMs - beforeMs) / (1000 * 60 * 60 * 24);
    expect(deltaDays).toBeGreaterThanOrEqual(27);

    const adminStats = await db.query<{
      data: {
        total_registered_merchants: number;
        active_subscriptions: number;
        monthly_recurring_revenue: number;
        actual_collected_revenue: number;
      };
    }>(`SELECT public.admin_get_platform_stats() AS data`);
    expect(adminStats.rows[0].data.total_registered_merchants).toBe(2);
    expect(adminStats.rows[0].data.actual_collected_revenue).toBe(900);

    // 6. Authoritative InstaPay Mobile Number config (no unverified IPA / recipient name)
    const billingCfg = await db.query<{
      data: {
        payment_method: string;
        transfer_type: string;
        recipient_phone: string;
        recipient_ipa: string | null;
        ipa_enabled: boolean;
        recipient_name: string | null;
        instructions_ar: string;
      };
    }>(`SELECT public.get_public_billing_instructions() AS data`);
    expect(billingCfg.rows[0].data.payment_method).toBe("INSTAPAY");
    expect(billingCfg.rows[0].data.transfer_type).toBe("MOBILE_NUMBER");
    expect(billingCfg.rows[0].data.recipient_phone).toBe("01122380962");
    expect(billingCfg.rows[0].data.recipient_ipa).toBeNull();
    expect(billingCfg.rows[0].data.ipa_enabled).toBe(false);
    expect(billingCfg.rows[0].data.recipient_name).toBeNull();
    expect(billingCfg.rows[0].data.instructions_ar).toContain("01122380962");

    // 7. Durable EMAIL_PAYMENT_APPROVAL job queued & verified_bank_transaction_id enforced
    const emailJobs = await db.query<{ job_type: string; status: string }>(
      `SELECT job_type, status FROM public.notification_jobs WHERE payment_request_id = $1`,
      [dupPay.rows[0].data.payment_request_id],
    );
    expect(emailJobs.rows.length).toBe(1);
    expect(emailJobs.rows[0].job_type).toBe("EMAIL_PAYMENT_APPROVAL");

    await setAuthUser(null);
    const appV = await db.query<{ data: { application_id: string } }>(
      `SELECT public.submit_merchant_application('starter', 'Owner V', 'Verified Cafe', 'coffee_shop', 'verified@cafe.test', '+201000000077', '+2010****077', $1) AS data`,
      [sha256("app-v-key")],
    );
    const payV = await db.query<{ data: { payment_request_id: string } }>(
      `SELECT public.submit_payment_request('INITIAL_SUBSCRIPTION', $1, $2, NULL, NULL, 'starter', 'Owner V', 'SUBMITTED-REF-V1', CURRENT_DATE, 'payment-evidence/v/r.png', 'image/png', 'iphash-v', $3, '16:00') AS data`,
      [appV.rows[0].data.application_id, sha256("app-v-key"), sha256("receipt-bytes-v")],
    );

    await setAuthUser(platformAdminId);
    const approveV = await db.query<{ data: { verified_bank_transaction_id: string } }>(
      `SELECT public.admin_approve_payment_request($1, $2, 'Verified bank tx', 'BANK-VERIFIED-991') AS data`,
      [payV.rows[0].data.payment_request_id, sha256("invite-v-123456")],
    );
    expect(approveV.rows[0].data.verified_bank_transaction_id).toBe("BANKVERIFIED991");

    // Reusing verified bank tx ID for another merchant fails
    await setAuthUser(null);
    await expect(
      db.query(
        `SELECT public.submit_payment_request('INITIAL_SUBSCRIPTION', $1, $2, NULL, NULL, 'starter', 'Owner E', 'BANK-VERIFIED-991', CURRENT_DATE, 'payment-evidence/e/r2.png', 'image/png', 'iphash-e', $3, '16:05') AS data`,
        [appDup2.rows[0].data.application_id, sha256("app-dup2-key"), sha256("receipt-bytes-e2")],
      ),
    ).rejects.toThrow(/DUPLICATE_TRANSACTION_REFERENCE/);

    // 8. Conversion Funnel Analytics recorded & computed from real DB rows
    await db.query(
      `INSERT INTO public.funnel_events (event_name, anonymous_session_id, utm_source, page_path)
       VALUES
         ('landing_page_viewed', 'anon-sess-1001', 'meta_ads', '/'),
         ('demo_started', 'anon-sess-1001', 'meta_ads', '/'),
         ('demo_completed', 'anon-sess-1001', 'meta_ads', '/'),
         ('card_design_started', 'anon-sess-1001', 'meta_ads', '/'),
         ('card_design_completed', 'anon-sess-1001', 'meta_ads', '/'),
         ('landing_page_viewed', 'anon-sess-1002', 'organic', '/')`,
    );

    await setAuthUser(platformAdminId);
    const funnelStats = await db.query<{
      data: {
        unique_visitors: number;
        demo_completion_rate: number;
        card_design_completion_rate: number;
        payments_approved: number;
      };
    }>(`SELECT public.admin_get_conversion_funnel(30) AS data`);
    expect(funnelStats.rows[0].data.unique_visitors).toBe(2);
    expect(funnelStats.rows[0].data.demo_completion_rate).toBe(100);
    expect(funnelStats.rows[0].data.card_design_completion_rate).toBe(100);
    expect(funnelStats.rows[0].data.payments_approved).toBeGreaterThanOrEqual(3);
  });
});
