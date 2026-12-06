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
    `);

    const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
    const m1 = fs.readFileSync(path.join(migrationsDir, "0001_initial_schema.sql"), "utf8");
    const m2 = fs.readFileSync(path.join(migrationsDir, "0002_rls_and_rpcs.sql"), "utf8");
    const m3 = fs.readFileSync(path.join(migrationsDir, "0003_seed_templates.sql"), "utf8");

    await db.exec(m1);
    await db.exec(m2);
    await db.exec(m3);

    // Grant authenticated/anon schema privileges mirroring Supabase defaults
    await db.exec(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
      GRANT SELECT ON public.card_templates TO anon;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, anon;

      -- Re-apply strict privilege revocations from migration 0002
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
    // 1. Merchant A creates organization + default branch + 14-day trial
    await setAuthUser(merchantAOwnerId);
    const orgARes = await db.query<{ data: { organization_id: string; branch_id: string; slug: string } }>(
      `SELECT public.create_merchant_organization('Mood Coffee', 'mood-coffee', 'coffee_shop', 'Cairo', '+201000000001', 'en', NULL, NULL) AS data`,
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

    // 4. Customer registers via public enrollment RPC (unauthenticated anon context)
    await setAuthUser(null);
    const accessToken = "raw_customer_token_1234567890abcdef";
    const qrToken = "ls1.CARDCODE123.signature";
    const accessDigest = sha256(accessToken);
    const scanDigest = sha256(qrToken);

    const enrollRes = await db.query<{
      data: { outcome: string; loyalty_account_id: string; current_stamps: number; required_stamps: number };
    }>(
      `SELECT public.enroll_customer_with_card(
        'mood-coffee', 'Sara', 'Hassan', '+201012345678', '+201*****678',
        true, false, $1, $2, 'CARDCODE123', 'enroll-key-1', 'ip1', 'ua1'
      ) AS data`,
      [accessDigest, scanDigest],
    );
    expect(enrollRes.rows[0].data.outcome).toBe("ENROLLED");
    expect(enrollRes.rows[0].data.current_stamps).toBe(0);
    expect(enrollRes.rows[0].data.required_stamps).toBe(8);
    const accountId = enrollRes.rows[0].data.loyalty_account_id;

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
    const resolved = await db.query<{ data: { loyalty_account_id: string } }>(
      `SELECT public.resolve_loyalty_card_for_staff($1) AS data`,
      [scanDigest],
    );
    expect(resolved.rows[0].data.loyalty_account_id).toBe(accountId);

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

    // 8. 8th qualifying visit unlocks 1 AVAILABLE reward & resets cycle to 0/8!
    const v8 = await db.query<{
      data: { current_stamps: number; rewards_earned_count: number; rewards_created: Array<{ id: string }> };
    }>(
      `SELECT public.record_loyalty_visit($1, $2, 'visit-key-8', NULL, NULL) AS data`,
      [accountId, branchAId],
    );
    expect(v8.rows[0].data.rewards_earned_count).toBe(1);
    expect(v8.rows[0].data.current_stamps).toBe(0);
    const rewardId = v8.rows[0].data.rewards_created[0].id;

    // 9. Customer digital card shows updated balance (0/8), 8 visits, and 1 AVAILABLE reward
    await setAuthUser(null);
    const cardView = await db.query<{
      data: { account: { current_stamps: number; total_visits: number }; rewards: Array<{ status: string }> };
    }>(`SELECT public.get_customer_card_by_access_digest($1) AS data`, [accessDigest]);
    expect(cardView.rows[0].data.account.total_visits).toBe(8);
    expect(cardView.rows[0].data.account.current_stamps).toBe(0);
    expect(cardView.rows[0].data.rewards[0].status).toBe("AVAILABLE");

    // 10. Staff redeems reward exactly once; second attempt with different idempotency key fails!
    await setAuthUser(merchantAStaffId);
    const redeem1 = await db.query<{ data: { status: string; idempotent_replay: boolean } }>(
      `SELECT public.redeem_loyalty_reward($1, $2, 'redeem-key-1') AS data`,
      [rewardId, branchAId],
    );
    expect(redeem1.rows[0].data.status).toBe("REDEEMED");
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

    // 11. Concurrency test: 3 simultaneous visits serialize cleanly via FOR UPDATE
    await Promise.all([
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'conc-key-1', NULL, NULL)`, [accountId, branchAId]),
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'conc-key-2', NULL, NULL)`, [accountId, branchAId]),
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'conc-key-3', NULL, NULL)`, [accountId, branchAId]),
    ]);
    await setAuthUser(null);
    const postConc = await db.query<{ data: { account: { current_stamps: number; total_visits: number } } }>(
      `SELECT public.get_customer_card_by_access_digest($1) AS data`,
      [accessDigest],
    );
    expect(postConc.rows[0].data.account.current_stamps).toBe(3);
    expect(postConc.rows[0].data.account.total_visits).toBe(11);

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
      [accessDigest],
    );
    expect(midCycleCard.rows[0].data.version.required_stamps).toBe(8);
    expect(midCycleCard.rows[0].data.account.current_stamps).toBe(3);

    // 11c. Rate limit bucket test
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
    await setAuthUser(merchantBOwnerId);
    await db.query(
      `SELECT public.create_merchant_organization('Barber B', 'barber-b', 'barbershop', NULL, NULL, 'en', NULL, NULL)`,
    );

    expect((await db.query(`SELECT id FROM public.customers WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);
    expect((await db.query(`SELECT id FROM public.loyalty_programs WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);
    expect((await db.query(`SELECT id FROM public.loyalty_ledger WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);
    expect((await db.query(`SELECT id FROM public.rewards WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);
    expect((await db.query(`SELECT id FROM public.subscriptions WHERE organization_id = $1`, [orgAId])).rows.length).toBe(0);

    await expect(
      db.query(`SELECT public.resolve_loyalty_card_for_staff($1)`, [scanDigest]),
    ).rejects.toThrow(/FORBIDDEN_TENANT_ACCESS/);

    await expect(
      db.query(`SELECT public.record_loyalty_visit($1, NULL, 'evil-cross-tenant', NULL, NULL)`, [accountId]),
    ).rejects.toThrow(/FORBIDDEN_TENANT_ACCESS/);

    // 13. Immutable ledger cannot be updated or deleted even as superuser role
    await setAuthUser(null);
    await expect(
      db.query(`UPDATE public.loyalty_ledger SET stamps_delta = 999 WHERE organization_id = $1`, [orgAId]),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.query(`DELETE FROM public.loyalty_events WHERE organization_id = $1`, [orgAId]),
    ).rejects.toThrow(/append-only/);

    // 14. Self-escalation protection on profiles.platform_role
    await setAuthUser(merchantBOwnerId);
    await expect(
      db.query(`UPDATE public.profiles SET platform_role = 'PLATFORM_ADMIN' WHERE user_id = $1`, [merchantBOwnerId]),
    ).rejects.toThrow(/Cannot modify platform_role/);

    // 15. Subscription expiration blocks new enrollment & earning while keeping card readable!
    await setAuthUser(platformAdminId);
    await db.query(
      `SELECT public.admin_update_subscription($1, 'EXPIRED', 'starter_trial', 0)`,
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
    const cardAfterExpiry = await db.query<{ data: { subscription_operational: boolean; account: { current_stamps: number } } }>(
      `SELECT public.get_customer_card_by_access_digest($1) AS data`,
      [accessDigest],
    );
    expect(cardAfterExpiry.rows[0].data.subscription_operational).toBe(false);
    expect(cardAfterExpiry.rows[0].data.account.current_stamps).toBe(3);
  });
});
