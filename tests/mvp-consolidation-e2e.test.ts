import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

function sha256(val: string) {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

describe("Recall Final MVP Consolidation — E2E Scenarios A, B, D, E, G", () => {
  let db: PGlite;

  const ownerCafeId = "11111111-1111-4111-8111-111111111111";
  const staffCafeId = "22222222-2222-4222-8222-222222222222";
  const ownerRetailId = "33333333-3333-4333-8333-333333333333";
  const adminId = "44444444-4444-4444-8444-444444444444";

  const orgCafeId = "aaaa1111-1111-4111-8111-111111111111";
  const branchCafeId = "bbbb1111-1111-4111-8111-111111111111";
  const orgRetailId = "aaaa2222-2222-4222-8222-222222222222";
  const branchRetailId = "bbbb2222-2222-4222-8222-222222222222";

  async function setAuthUser(userId: string | null) {
    if (!userId) {
      await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);`);
      return;
    }
    await db.exec(
      `SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${userId}', false);`,
    );
  }

  beforeAll(async () => {
    db = new PGlite();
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
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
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
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await db.exec(sql);
    }

    await db.exec(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
      GRANT SELECT ON public.card_templates TO anon;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, anon;

      REVOKE INSERT, UPDATE, DELETE ON public.loyalty_accounts FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.digital_cards FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.visits FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.loyalty_events FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.loyalty_ledger FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.rewards FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.subscriptions FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM anon, authenticated;
      REVOKE INSERT, UPDATE, DELETE ON public.program_versions FROM anon, authenticated;
    `);

    await db.exec(`
      INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
        ('${ownerCafeId}', 'cafe-owner@recall.test', '{"full_name":"Cafe Owner"}'),
        ('${staffCafeId}', 'cafe-cashier@recall.test', '{"full_name":"Cafe Cashier"}'),
        ('${ownerRetailId}', 'retail-owner@recall.test', '{"full_name":"Retail Owner"}'),
        ('${adminId}', 'superadmin@recall.test', '{"full_name":"Founder"}');

      UPDATE public.profiles SET platform_role = 'PLATFORM_ADMIN' WHERE user_id = '${adminId}';

      INSERT INTO public.organizations (id, name, slug, category, phone_e164, preferred_language) VALUES
        ('${orgCafeId}', 'Mazaj Cafe', 'mazaj-cafe', 'coffee_shop', '+201000000101', 'ar'),
        ('${orgRetailId}', 'Cairo Wear', 'cairo-wear', 'retail_store', '+201000000202', 'ar');

      INSERT INTO public.branches (id, organization_id, name, is_default) VALUES
        ('${branchCafeId}', '${orgCafeId}', 'Main Branch', true),
        ('${branchRetailId}', '${orgRetailId}', 'Main Branch', true);

      INSERT INTO public.organization_memberships (organization_id, user_id, role, status) VALUES
        ('${orgCafeId}', '${ownerCafeId}', 'OWNER', 'ACTIVE'),
        ('${orgCafeId}', '${staffCafeId}', 'STAFF', 'ACTIVE'),
        ('${orgRetailId}', '${ownerRetailId}', 'OWNER', 'ACTIVE');

      INSERT INTO public.subscriptions (organization_id, plan_code, status, current_period_starts_at, current_period_ends_at) VALUES
        ('${orgCafeId}', 'starter', 'ACTIVE', now(), now() + interval '1 month'),
        ('${orgRetailId}', 'starter', 'ACTIVE', now(), now() + interval '1 month');
    `);
  });

  it("Scenario A: Café 5-visit stamp program -> reward earned -> redeemed -> duplicate redeem blocked", async () => {
    await setAuthUser(ownerCafeId);
    const tplRes = await db.query<{ id: string; default_design_config: unknown; default_offer_config: Record<string, unknown> }>(
      `SELECT id, default_design_config, default_offer_config FROM public.card_templates WHERE slug = 'minimal-coffee'`,
    );
    const tpl = tplRes.rows[0];
    const cafeOffer = {
      ...tpl.default_offer_config,
      programName: "نادي قهوة المزاج",
      offerTitle: "5 زيارات والقهوة السادسة مجاناً",
      rewardTitle: "قهوة مجانية",
      rewardDescription: "أي مشروب ساخن أو بارد مجاناً",
      programType: "VISITS",
      requiredVisits: 5,
      stampsPerVisit: 1,
    };

    const progRes = await db.query<{ id: string }>(
      `INSERT INTO public.loyalty_programs (organization_id, template_id, name, status, draft_design_config, draft_offer_config)
       VALUES ($1, $2, 'نادي قهوة المزاج', 'DRAFT', $3::jsonb, $4::jsonb)
       RETURNING id`,
      [orgCafeId, tpl.id, JSON.stringify(tpl.default_design_config), JSON.stringify(cafeOffer)],
    );
    const cafeProgramId = progRes.rows[0].id;

    const pub = await db.query<{ data: { public_slug: string } }>(
      `SELECT public.publish_loyalty_program($1, 'mazaj-cafe') AS data`,
      [cafeProgramId],
    );
    expect(pub.rows[0].data.public_slug).toBe("mazaj-cafe");

    // Customer enrolls
    await setAuthUser(null);
    const scanDigest = sha256("scan-cafe-cust-1");
    const accessDigest = sha256("access-cafe-cust-1");
    const enroll = await db.query<{ data: { loyalty_account_id: string } }>(
      `SELECT public.enroll_customer_with_card('mazaj-cafe', 'أحمد', 'علي', '+201011111111', '+2010****111', true, false, $1, $2, 'CARD-CAFE-1', 'enroll-cafe-1', NULL, NULL, $3, NULL, NULL) AS data`,
      [accessDigest, scanDigest, sha256("pin-1234")],
    );
    const cafeAccountId = enroll.rows[0].data.loyalty_account_id;

    // Cashier records 5 visits
    await setAuthUser(staffCafeId);
    let lastVisitRes: {
      current_stamps: number;
      rewards_earned_count: number;
      rewards_created: Array<{ id: string }>;
    } | null = null;
    for (let i = 1; i <= 5; i++) {
      const vRes = await db.query<{
        data: {
          current_stamps: number;
          rewards_earned_count: number;
          rewards_created: Array<{ id: string }>;
        };
      }>(
        `SELECT public.record_loyalty_visit($1, $2, $3, NULL, NULL) AS data`,
        [cafeAccountId, branchCafeId, `cafe-v-${i}`],
      );
      lastVisitRes = vRes.rows[0].data;
    }
    expect(lastVisitRes?.current_stamps).toBe(5);
    expect(lastVisitRes?.rewards_earned_count).toBe(1);
    const rewardId = lastVisitRes!.rewards_created[0].id;

    // Redeem reward
    const redeemRes = await db.query<{ data: { current_stamps: number; reward_title: string } }>(
      `SELECT public.redeem_loyalty_reward($1, $2, 'redeem-cafe-1') AS data`,
      [rewardId, branchCafeId],
    );
    expect(redeemRes.rows[0].data.current_stamps).toBe(0);
    expect(redeemRes.rows[0].data.reward_title).toBe("قهوة مجانية");

    // Duplicate redeem with different idempotency key must fail
    await expect(
      db.query(`SELECT public.redeem_loyalty_reward($1, $2, 'redeem-cafe-dup') AS data`, [
        rewardId,
        branchCafeId,
      ]),
    ).rejects.toThrow(/REWARD_NOT_AVAILABLE|REWARD_NOT_FOUND|REWARD_ALREADY_REDEEMED/);
  });

  it("Scenario B & G: Clothing Store Points Program (1 pt / 10 EGP, 100 pts = reward) + floor rounding + idempotency + type lock", async () => {
    await setAuthUser(ownerRetailId);
    const tplRes = await db.query<{ id: string; default_design_config: unknown; default_offer_config: Record<string, unknown> }>(
      `SELECT id, default_design_config, default_offer_config FROM public.card_templates WHERE slug = 'minimal-coffee'`,
    );
    const tpl = tplRes.rows[0];
    const pointsOffer = {
      ...tpl.default_offer_config,
      programName: "نادي نقاط كايرو وير",
      offerTitle: "اكسب نقطة لكل 10 جنيه",
      rewardTitle: "خصم 50 جنيه على الفاتورة القادمة",
      rewardDescription: "عند تجميع 100 نقطة",
      programType: "POINTS",
      pointsEarningMode: "PER_PURCHASE",
      pointsPerUnit: 1,
      egpPerPoint: 10,
      requiredVisits: 100,
      stampsPerVisit: 1,
    };

    const progRes = await db.query<{ id: string }>(
      `INSERT INTO public.loyalty_programs (organization_id, template_id, name, status, draft_design_config, draft_offer_config)
       VALUES ($1, $2, 'نادي نقاط كايرو وير', 'DRAFT', $3::jsonb, $4::jsonb)
       RETURNING id`,
      [orgRetailId, tpl.id, JSON.stringify(tpl.default_design_config), JSON.stringify(pointsOffer)],
    );
    const retailProgramId = progRes.rows[0].id;

    const pub = await db.query<{ data: { public_slug: string } }>(
      `SELECT public.publish_loyalty_program($1, 'cairo-wear') AS data`,
      [retailProgramId],
    );
    expect(pub.rows[0].data.public_slug).toBe("cairo-wear");

    // Enroll customer
    await setAuthUser(null);
    const scanDigest = sha256("scan-retail-cust-1");
    const accessDigest = sha256("access-retail-cust-1");
    const enroll = await db.query<{ data: { loyalty_account_id: string } }>(
      `SELECT public.enroll_customer_with_card('cairo-wear', 'سارة', 'محمود', '+201022222222', '+2010****222', true, false, $1, $2, 'CARD-RET-1', 'enroll-ret-1', NULL, NULL, $3, NULL, NULL) AS data`,
      [accessDigest, scanDigest, sha256("pin-5678")],
    );
    const retailAccountId = enroll.rows[0].data.loyalty_account_id;

    // Verify customer card RPC returns points metadata
    const cardPayload = await db.query<{
      data: { version: { program_type: string; egp_per_point: number; points_per_unit: number } };
    }>(`SELECT public.get_customer_card_by_access_digest($1) AS data`, [accessDigest]);
    expect(cardPayload.rows[0].data.version.program_type).toBe("POINTS");
    expect(cardPayload.rows[0].data.version.egp_per_point).toBe(10);
    expect(cardPayload.rows[0].data.version.points_per_unit).toBe(1);

    await setAuthUser(ownerRetailId);

    // G1: Missing purchase amount must fail
    await expect(
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'ret-missing-amt', NULL, NULL) AS data`, [
        retailAccountId,
        branchRetailId,
      ]),
    ).rejects.toThrow(/PURCHASE_AMOUNT_REQUIRED/);

    // G2: Purchase below threshold (5 EGP < 10 EGP) -> 0 points -> rejected
    await expect(
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'ret-below-5', 5, NULL) AS data`, [
        retailAccountId,
        branchRetailId,
      ]),
    ).rejects.toThrow(/PURCHASE_BELOW_POINT_THRESHOLD/);

    // Purchase 1: 500 EGP -> +50 points
    const p1 = await db.query<{ data: { stamps_added: number; current_stamps: number; program_type: string } }>(
      `SELECT public.record_loyalty_visit($1, $2, 'ret-p1-500', 500, NULL) AS data`,
      [retailAccountId, branchRetailId],
    );
    expect(p1.rows[0].data.program_type).toBe("POINTS");
    expect(p1.rows[0].data.stamps_added).toBe(50);
    expect(p1.rows[0].data.current_stamps).toBe(50);

    // Idempotent replay of p1 must NOT double-credit
    const p1Replay = await db.query<{ data: { idempotent_replay: boolean; current_stamps: number } }>(
      `SELECT public.record_loyalty_visit($1, $2, 'ret-p1-500', 500, NULL) AS data`,
      [retailAccountId, branchRetailId],
    );
    expect(p1Replay.rows[0].data.idempotent_replay).toBe(true);
    expect(p1Replay.rows[0].data.current_stamps).toBe(50);

    // G3: Floor rounding check: 99 EGP = 9 points -> balance 59
    const p2 = await db.query<{ data: { stamps_added: number; current_stamps: number } }>(
      `SELECT public.record_loyalty_visit($1, $2, 'ret-p2-99', 99, NULL) AS data`,
      [retailAccountId, branchRetailId],
    );
    expect(p2.rows[0].data.stamps_added).toBe(9);
    expect(p2.rows[0].data.current_stamps).toBe(59);

    // Purchase 3: 410 EGP = +41 points -> 100 points total -> 1 reward issued!
    const p3 = await db.query<{
      data: {
        stamps_added: number;
        current_stamps: number;
        rewards_earned_count: number;
        rewards_created: Array<{ id: string }>;
      };
    }>(`SELECT public.record_loyalty_visit($1, $2, 'ret-p3-410', 410, NULL) AS data`, [
      retailAccountId,
      branchRetailId,
    ]);
    expect(p3.rows[0].data.stamps_added).toBe(41);
    expect(p3.rows[0].data.current_stamps).toBe(100);
    expect(p3.rows[0].data.rewards_earned_count).toBe(1);

    // Redeem reward -> balance becomes 0
    const rewardId = p3.rows[0].data.rewards_created[0].id;
    const redeem = await db.query<{ data: { current_stamps: number } }>(
      `SELECT public.redeem_loyalty_reward($1, $2, 'ret-redeem-1') AS data`,
      [rewardId, branchRetailId],
    );
    expect(redeem.rows[0].data.current_stamps).toBe(0);

    // G4: Program type change POINTS -> VISITS blocked when customers exist
    await db.query(
      `UPDATE public.loyalty_programs
       SET draft_offer_config = draft_offer_config || '{"programType":"VISITS","requiredVisits":5}'::jsonb
       WHERE id = $1`,
      [retailProgramId],
    );
    await expect(
      db.query(`SELECT public.publish_loyalty_program($1, NULL) AS data`, [retailProgramId]),
    ).rejects.toThrow(/PROGRAM_TYPE_CHANGE_BLOCKED_WITH_CUSTOMERS/);
  });

  it("Scenario D & E: Multi-tenant isolation, Cashier denial, and Subscription expiration lock", async () => {
    // Retail owner cannot scan or view Cafe customers
    await setAuthUser(ownerRetailId);
    await expect(
      db.query(`SELECT public.resolve_loyalty_card_for_staff($1) AS data`, [
        sha256("scan-cafe-cust-1"),
      ]),
    ).rejects.toThrow(/FORBIDDEN_TENANT_ACCESS/);

    const crossCustomers = await db.query<{ id: string }>(
      `SELECT id FROM public.customers WHERE organization_id = $1`,
      [orgCafeId],
    );
    expect(crossCustomers.rows.length).toBe(0);

    // Cashier cannot approve subscriptions or access admin tables
    await setAuthUser(staffCafeId);
    const adminQueue = await db.query<{ id: string }>(`SELECT id FROM public.payment_requests`);
    expect(adminQueue.rows.length).toBe(0);

    // Scenario E: Expire Cafe subscription -> visits blocked while customer card remains readable
    await setAuthUser(null);
    await db.query(
      `UPDATE public.subscriptions
       SET status = 'EXPIRED', current_period_ends_at = now() - interval '1 day'
       WHERE organization_id = $1`,
      [orgCafeId],
    );

    const cardStillReadable = await db.query<{
      data: { subscription_operational: boolean; customer: { first_name: string } };
    }>(`SELECT public.get_customer_card_by_access_digest($1) AS data`, [
      sha256("access-cafe-cust-1"),
    ]);
    expect(cardStillReadable.rows[0].data.customer.first_name).toBe("أحمد");
    expect(cardStillReadable.rows[0].data.subscription_operational).toBe(false);

    await setAuthUser(staffCafeId);
    const cafeAcc = await db.query<{ id: string }>(
      `SELECT id FROM public.loyalty_accounts WHERE organization_id = $1 LIMIT 1`,
      [orgCafeId],
    );
    await expect(
      db.query(`SELECT public.record_loyalty_visit($1, $2, 'expired-visit-1', NULL, NULL) AS data`, [
        cafeAcc.rows[0].id,
        branchCafeId,
      ]),
    ).rejects.toThrow(/SUBSCRIPTION_INACTIVE/);
  });
});
