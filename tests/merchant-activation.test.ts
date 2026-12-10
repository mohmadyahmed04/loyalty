import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import {
  BUSINESS_ACTIVATION_GUIDANCE,
  resolveGuidanceForCategory,
  type BusinessSubCategory,
} from "../src/lib/loyalty/activation-guidance";
import { computeActivationSummary } from "../src/lib/activation/milestones";

describe("Merchant Activation & First Value Engine", () => {
  it("provides tailored editable guidance for all 9 target business types", () => {
    const required: BusinessSubCategory[] = [
      "coffee_shop",
      "restaurant",
      "bakery",
      "barbershop",
      "beauty_salon",
      "car_wash",
      "clothing_store",
      "shoe_store",
      "perfume_store",
    ];
    for (const key of required) {
      const g = resolveGuidanceForCategory(key);
      expect(g.key).toBe(key);
      expect(g.recommendedStamps).toBeGreaterThanOrEqual(2);
      expect(g.expectedVisitCycleDays).toBeGreaterThan(0);
      expect(g.cashierScriptEn.length).toBeGreaterThan(10);
      expect(g.cashierScriptAr.length).toBeGreaterThan(10);
      expect(BUSINESS_ACTIVATION_GUIDANCE[key]).toBeDefined();
    }
  });

  it("computes progressive activation summary and next action from achieved milestones", () => {
    const unpaidDraft = computeActivationSummary({
      achieved: [
        { milestone_key: "ACCOUNT_CREATED", achieved_at: "2026-12-01T00:00:00Z", source: "BACKEND_VERIFIED" },
        { milestone_key: "BUSINESS_PROFILE_COMPLETED", achieved_at: "2026-12-01T00:01:00Z", source: "BACKEND_VERIFIED" },
        { milestone_key: "PROGRAM_DRAFT_SAVED", achieved_at: "2026-12-01T00:02:00Z", source: "BACKEND_VERIFIED" },
        { milestone_key: "REWARD_CONFIGURED", achieved_at: "2026-12-01T00:03:00Z", source: "BACKEND_VERIFIED" },
        { milestone_key: "CARD_PREVIEW_COMPLETED", achieved_at: "2026-12-01T00:04:00Z", source: "VERIFIED_UI_EVENT" },
      ],
      operational: false,
      firstProgramId: "prog-1",
      firstProgramSlug: null,
    });

    expect(unpaidDraft.completedCount).toBe(5);
    expect(unpaidDraft.isFullyActivated).toBe(false);
    expect(unpaidDraft.nextMilestone?.key).toBe("SUBSCRIPTION_ACTIVATED");
    expect(unpaidDraft.nextActionHref).toBe("/merchant/subscription");

    const liveActive = computeActivationSummary({
      achieved: [
        { milestone_key: "ACCOUNT_CREATED", achieved_at: "2026-12-01T00:00:00Z", source: "BACKEND_VERIFIED" },
        { milestone_key: "FIRST_VALID_VISIT_RECORDED", achieved_at: "2026-12-01T02:00:00Z", source: "BACKEND_VERIFIED" },
      ],
      operational: true,
      firstProgramId: "prog-1",
      firstProgramSlug: "cafe-one",
    });

    expect(liveActive.isFullyActivated).toBe(true);
  });

  describe("PostgreSQL Migration 0012: Milestone Sync, Tamper Guard & Test Exclusion", () => {
    let db: PGlite;
    const ownerId = "11111111-1111-4111-8111-111111111111";
    const adminId = "44444444-4444-4444-8444-444444444444";
    const prodOrgId = "aaaa1111-1111-4111-8111-111111111111";
    const testOrgId = "bbbb2222-2222-4222-8222-222222222222";

    async function setAuthUser(userId: string | null) {
      if (!userId) {
        await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);`);
        return;
      }
      await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${userId}', false);`);
    }

    beforeAll(async () => {
      db = new PGlite();
      await db.exec(`
        CREATE SCHEMA IF NOT EXISTS auth;
        CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text UNIQUE, raw_user_meta_data jsonb DEFAULT '{}'::jsonb);
        CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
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
        CREATE TABLE IF NOT EXISTS storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false, file_size_limit bigint, allowed_mime_types text[]);
      `);

      const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
      for (const file of [
        "0001_initial_schema.sql",
        "0002_rls_and_rpcs.sql",
        "0003_seed_templates.sql",
        "0004_persistent_cards_visits_recovery.sql",
        "0005_saas_billing_rbac_upgrade.sql",
        "0006_whatsapp_python_automation_and_fraud.sql",
        "0007_instapay_mobile_payment_config.sql",
        "0008_email_payment_approval_resend.sql",
        "0009_conversion_funnel_analytics.sql",
        "0010_manual_admin_subscription_control.sql",
        "0011_create_loyalty_program_for_org_rpc.sql",
        "0012_merchant_activation_engine.sql",
      ]) {
        await db.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
      }

      await db.exec(`
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
        GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
        -- Re-apply 0012 tamper revoke after blanket test grant
        REVOKE INSERT, UPDATE, DELETE ON public.merchant_onboarding_milestones FROM anon, authenticated;

        INSERT INTO auth.users (id, email) VALUES
          ('${ownerId}', 'owner@example.com'),
          ('${adminId}', 'admin@example.com');
        INSERT INTO public.profiles (user_id, email, full_name, platform_role) VALUES
          ('${ownerId}', 'owner@example.com', 'Owner', 'USER'),
          ('${adminId}', 'admin@example.com', 'Admin', 'PLATFORM_ADMIN')
        ON CONFLICT (user_id) DO UPDATE SET platform_role = EXCLUDED.platform_role;

        INSERT INTO public.organizations (id, name, slug, category, phone_e164, is_test_account) VALUES
          ('${prodOrgId}', 'Prod Cafe', 'prod-cafe', 'coffee_shop', '+201001112233', false),
          ('${testOrgId}', 'Test Demo Cafe', 'test-demo-cafe', 'coffee_shop', '+201009998877', true);

        INSERT INTO public.organization_memberships (organization_id, user_id, role, status) VALUES
          ('${prodOrgId}', '${ownerId}', 'OWNER', 'ACTIVE');
      `);
    });

    it("syncs milestones from backend records, blocks client tampering, and excludes test accounts", async () => {
      await setAuthUser(ownerId);

      // Direct insert into milestones must fail
      await expect(
        db.exec(`INSERT INTO public.merchant_onboarding_milestones (organization_id, milestone_key) VALUES ('${prodOrgId}', 'FIRST_REWARD_REDEEMED');`),
      ).rejects.toThrow();

      // Sync milestones for prodOrgId
      const syncRes = await db.query<{ sync_merchant_activation_milestones: { milestones: { milestone_key: string }[] } }>(
        `SELECT public.sync_merchant_activation_milestones('${prodOrgId}')`,
      );
      const keys = syncRes.rows[0].sync_merchant_activation_milestones.milestones.map((m) => m.milestone_key);
      expect(keys).toContain("ACCOUNT_CREATED");
      expect(keys).toContain("BUSINESS_PROFILE_COMPLETED");
      expect(keys).not.toContain("PROGRAM_PUBLISHED");

      // ENROLLMENT_QR_GENERATED before publish returns false
      const qrBefore = await db.query<{ record_merchant_activation_event: boolean }>(
        `SELECT public.record_merchant_activation_event('${prodOrgId}', 'ENROLLMENT_QR_GENERATED')`,
      );
      expect(qrBefore.rows[0].record_merchant_activation_event).toBe(false);

      // Admin funnel excludes testOrgId
      await setAuthUser(adminId);
      const funnelRes = await db.query<{ admin_get_activation_funnel: { total_production_merchants: number } }>(
        `SELECT public.admin_get_activation_funnel()`,
      );
      expect(funnelRes.rows[0].admin_get_activation_funnel.total_production_merchants).toBe(1);
    });
  });
});
