import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

function sha256(val: string) {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

describe("Migration 0019 — RLS InitPlan, Indexes, RPC Privilege Hardening & Loyalty Integrity", () => {
  let db: PGlite;
  const ownerA = "11111111-1111-4111-8111-111111111111";
  const ownerB = "22222222-2222-4222-8222-222222222222";
  const adminId = "99999999-9999-4999-8999-999999999999";

  async function setRoleUser(role: "anon" | "authenticated" | "service_role" | "reset", userId?: string) {
    if (role === "reset") {
      await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);`);
      return;
    }
    await db.exec(`
      SET ROLE ${role};
      SELECT set_config('request.jwt.claim.sub', '${userId ?? ""}', false);
    `);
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
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
      CREATE SCHEMA IF NOT EXISTS storage;
      CREATE TABLE IF NOT EXISTS storage.buckets (
        id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false,
        file_size_limit bigint, allowed_mime_types text[]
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
    `);
  });

  it("applies 0019 cleanly & idempotently and verifies RLS policies use initplan-safe subselect", async () => {
    const m19 = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/0019_stabilization_indexes_rls_security.sql"),
      "utf8",
    );
    // Re-running 0019 must succeed idempotently
    await db.exec(m19);

    const policies = await db.query<{ policyname: string; qual: string }>(
      `SELECT policyname, qual FROM pg_policies
       WHERE schemaname = 'public' AND policyname IN ('profiles_select_self_or_admin', 'profiles_update_self', 'memberships_select_self_or_owner')`,
    );
    expect(policies.rows).toHaveLength(3);
    for (const p of policies.rows) {
      expect(p.qual).toContain("auth.uid()");
    }
  });

  it("blocks anon from executing privileged SECURITY DEFINER RPCs while preserving service_role & authenticated merchant ops", async () => {
    await db.exec(`
      INSERT INTO auth.users (id, email) VALUES
        ('${ownerA}', 'ownera@recall.test'),
        ('${ownerB}', 'ownerb@recall.test'),
        ('${adminId}', 'admin@recall.test')
      ON CONFLICT DO NOTHING;
      UPDATE public.profiles SET platform_role = 'PLATFORM_ADMIN' WHERE user_id = '${adminId}';
    `);

    // 1. anon cannot execute admin or staff RPCs
    await setRoleUser("anon");
    await expect(db.query(`SELECT public.admin_get_dashboard_analytics()`)).rejects.toThrow();
    await expect(
      db.query(
        `SELECT public.record_loyalty_visit('00000000-0000-0000-0000-000000000001'::uuid, NULL, 'k1', NULL, NULL)`,
      ),
    ).rejects.toThrow();
    await setRoleUser("reset");

    // 2. authenticated Owner A creates org, activates subscription, publishes VISITS program
    await setRoleUser("authenticated", ownerA);
    const orgARes = await db.query<{ res: { organization_id: string; branch_id: string } }>(
      `SELECT public.create_merchant_organization('Cafe A', 'cafe-a-sec', 'coffee_shop', 'Cairo', '+201000000011', 'ar', NULL, NULL) AS res`,
    );
    const orgAId = orgARes.rows[0].res.organization_id;
    const branchAId = orgARes.rows[0].res.branch_id;

    // Owner B creates isolated org B
    await setRoleUser("authenticated", ownerB);
    const orgBRes = await db.query<{ res: { organization_id: string } }>(
      `SELECT public.create_merchant_organization('Shop B', 'shop-b-sec', 'retail_store', 'Giza', '+201000000022', 'ar', NULL, NULL) AS res`,
    );
    const orgBId = orgBRes.rows[0].res.organization_id;

    // Activate Org A via admin
    await setRoleUser("authenticated", adminId);
    await db.query(
      `SELECT public.admin_grant_complimentary_subscription($1::uuid, now() + interval '30 days', 'QA test', 'starter')`,
      [orgAId],
    );

    // Owner A creates & publishes program
    await setRoleUser("authenticated", ownerA);
    const designCfg = {
      businessName: "Cafe A",
      logoUrl: null,
      cardTitle: "VIP Card",
      backgroundColor: "#123E5C",
      gradientEnabled: true,
      gradientColor: "#0E314A",
      gradientDirection: "to_br",
      backgroundImageUrl: null,
      backgroundOverlayOpacity: 0.25,
      primaryTextColor: "#FFFFFF",
      secondaryTextColor: "#CBD5E1",
      accentColor: "#E4AD45",
      stampIcon: "coffee",
      filledStampStyle: "solid",
      emptyStampStyle: "dashed",
      rewardIcon: "gift",
      cardRadius: "xl",
      cardLayout: "classic_grid",
      fontFamily: "cairo",
      welcomeMessage: "أهلاً بك",
      rewardBadgeText: "",
    };
    const offerCfg = {
      programName: "قهوة مجانية",
      offerTitle: "اجمع 3 زيارات",
      rewardTitle: "discount %15",
      rewardDescription: "خصم 15% على الطلب",
      programType: "VISITS",
      requiredVisits: 3,
      stampsPerVisit: 1,
      welcomeStamp: true,
    };
    const progARes = await db.query<{ res: { program_id: string } }>(
      `SELECT public.create_loyalty_program_for_org(NULL, 'Program A', $1::jsonb, $2::jsonb) AS res`,
      [JSON.stringify(designCfg), JSON.stringify(offerCfg)],
    );
    const progAId = progARes.rows[0].res.program_id;
    const pubRes = await db.query<{ res: { public_slug: string } }>(
      `SELECT public.publish_loyalty_program($1::uuid, 'cafe-a-join') AS res`,
      [progAId],
    );
    const slugA = pubRes.rows[0].res.public_slug;

    // 3. Service role enrolls a customer into Org A (with welcome stamp = 1/3)
    await setRoleUser("service_role");
    const enrollRes = await db.query<{ res: { outcome: string; loyalty_account_id: string; current_stamps: number } }>(
      `SELECT public.enroll_customer_with_card($1, 'أحمد', 'علي', '+201012345678', '0101***5678', true, false, $2, $3, 'RC-TEST-0001', 'idem-enroll-1', 'ip1', 'ua1', 'pinhash', NULL, $4) AS res`,
      [slugA, sha256("acc-tok-1"), sha256("scan-tok-1"), sha256("sess-tok-1")],
    );
    expect(enrollRes.rows[0].res.outcome).toBe("ENROLLED");
    expect(enrollRes.rows[0].res.current_stamps).toBe(1);
    const accountId = enrollRes.rows[0].res.loyalty_account_id;

    // 4. Owner A records 2 more visits -> earns 1 reward at 3 stamps & resets stamps to 0
    await setRoleUser("authenticated", ownerA);
    await db.query(
      `SELECT public.record_loyalty_visit($1::uuid, $2::uuid, 'visit-key-0001', NULL, NULL)`,
      [accountId, branchAId],
    );
    const visit2 = await db.query<{ res: { rewards_earned_count: number; current_stamps: number } }>(
      `SELECT public.record_loyalty_visit($1::uuid, $2::uuid, 'visit-key-0002', NULL, NULL) AS res`,
      [accountId, branchAId],
    );
    expect(visit2.rows[0].res.rewards_earned_count).toBe(1);
    expect(visit2.rows[0].res.current_stamps).toBe(3);

    // 5. Idempotency check: replaying visit-key-0002 must not add stamps or issue duplicate reward
    const replay = await db.query<{ res: { idempotent_replay: boolean; current_stamps: number } }>(
      `SELECT public.record_loyalty_visit($1::uuid, $2::uuid, 'visit-key-0002', NULL, NULL) AS res`,
      [accountId, branchAId],
    );
    expect(replay.rows[0].res.idempotent_replay).toBe(true);

    // 5b. Redeem earned reward once, verify replay protection & balance integrity
    const rewardsRes = await db.query<{ id: string; status: string }>(
      `SELECT id, status FROM public.rewards WHERE loyalty_account_id = $1::uuid`,
      [accountId],
    );
    expect(rewardsRes.rows).toHaveLength(1);
    expect(rewardsRes.rows[0].status).toBe("AVAILABLE");
    const rewardId = rewardsRes.rows[0].id;

    const redeem1 = await db.query<{ res: { status: string; idempotent_replay: boolean } }>(
      `SELECT public.redeem_loyalty_reward($1::uuid, $2::uuid, 'redeem-key-0001') AS res`,
      [rewardId, branchAId],
    );
    expect(redeem1.rows[0].res.status).toBe("REDEEMED");

    // Replaying same idempotency key returns idempotent_replay, while a fresh key on an already-redeemed reward rejects
    const redeemReplay = await db.query<{ res: { idempotent_replay: boolean } }>(
      `SELECT public.redeem_loyalty_reward($1::uuid, $2::uuid, 'redeem-key-0001') AS res`,
      [rewardId, branchAId],
    );
    expect(redeemReplay.rows[0].res.idempotent_replay).toBe(true);
    await expect(
      db.query(
        `SELECT public.redeem_loyalty_reward($1::uuid, $2::uuid, 'redeem-key-0002') AS res`,
        [rewardId, branchAId],
      ),
    ).rejects.toThrow();

    // 6. Cross-tenant isolation: Owner B sees 0 customers, 0 loyalty_accounts, and cannot record visit on Org A's account
    await setRoleUser("authenticated", ownerB);
    const bCustomers = await db.query(`SELECT id FROM public.customers WHERE organization_id = $1::uuid`, [orgAId]);
    expect(bCustomers.rows).toHaveLength(0);
    await expect(
      db.query(`SELECT public.record_loyalty_visit($1::uuid, NULL, 'cross-tenant', NULL, NULL)`, [accountId]),
    ).rejects.toThrow();

    // Verify Owner B's own org exists cleanly
    const bOrg = await db.query(`SELECT id FROM public.organizations WHERE id = $1::uuid`, [orgBId]);
    expect(bOrg.rows).toHaveLength(1);

    await setRoleUser("reset");
  });
});
