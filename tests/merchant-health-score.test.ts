import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { evaluateMerchantHealth } from "../src/lib/retention/health-score";

describe("Merchant Health Score & Early Churn Warning", () => {
  const nowMs = new Date("2026-12-10T12:00:00Z").getTime();
  const daysAgo = (d: number) => new Date(nowMs - d * 86400_000).toISOString();
  const daysAhead = (d: number) => new Date(nowMs + d * 86400_000).toISOString();

  it("classifies brand new merchants as INSUFFICIENT_DATA without penalizing repeat visits", () => {
    const res = evaluateMerchantHealth({
      organizationId: "org-new",
      organizationName: "New Cafe",
      category: "coffee_shop",
      accountCreatedAt: daysAgo(2),
      subscriptionStatus: "ACTIVE",
      subscriptionActivatedAt: daysAgo(2),
      subscriptionPeriodEndsAt: daysAhead(28),
      hasPendingRenewalRequest: false,
      isSeasonallyClosed: false,
      hasPublishedProgram: true,
      programPublishedAt: daysAgo(1),
      totalCustomers: 0,
      firstCustomerAt: null,
      visitsLast14Days: 0,
      visitsPrior14Days: 0,
      totalConfirmedVisits: 0,
      returningCustomersCount: 0,
      engagementEventsLast14Days: 1,
      latestFeedbackScore: null,
      hasOpenCriticalSupportIssue: false,
      openSupportIssuesCount: 0,
      nowMs,
    });

    expect(res.riskLevel).toBe("INSUFFICIENT_DATA");
    expect(res.isInsufficientData).toBe(true);
    expect(res.confidenceLevel).toBe("LOW");
    expect(res.breakdown.returningActivityScore).toBe(15); // Grace applied
    expect(res.breakdown.feedbackSupportScore).toBe(8); // Neutral, not 15/15
  });

  it("rewards healthy active merchants with positive feedback and triggers no warnings", () => {
    const res = evaluateMerchantHealth({
      organizationId: "org-healthy",
      organizationName: "Thriving Bistro",
      category: "restaurant",
      accountCreatedAt: daysAgo(45),
      subscriptionStatus: "ACTIVE",
      subscriptionActivatedAt: daysAgo(45),
      subscriptionPeriodEndsAt: daysAhead(15),
      hasPendingRenewalRequest: false,
      isSeasonallyClosed: false,
      hasPublishedProgram: true,
      programPublishedAt: daysAgo(44),
      totalCustomers: 40,
      firstCustomerAt: daysAgo(43),
      visitsLast14Days: 22,
      visitsPrior14Days: 18,
      totalConfirmedVisits: 65,
      returningCustomersCount: 12,
      engagementEventsLast14Days: 4,
      latestFeedbackScore: 9,
      hasOpenCriticalSupportIssue: false,
      openSupportIssuesCount: 0,
      nowMs,
    });

    expect(res.healthScore).toBe(100);
    expect(res.riskLevel).toBe("HEALTHY");
    expect(res.confidenceLevel).toBe("HIGH");
    expect(res.warnings).toHaveLength(0);
  });

  it("overrides score priority on critical support issue and detects expiring/interrupted warnings", () => {
    const res = evaluateMerchantHealth({
      organizationId: "org-risk",
      organizationName: "At Risk Barber",
      category: "barbershop",
      accountCreatedAt: daysAgo(30),
      subscriptionStatus: "ACTIVE",
      subscriptionActivatedAt: daysAgo(27),
      subscriptionPeriodEndsAt: daysAhead(3),
      hasPendingRenewalRequest: false,
      isSeasonallyClosed: false,
      hasPublishedProgram: true,
      programPublishedAt: daysAgo(26),
      totalCustomers: 10,
      firstCustomerAt: daysAgo(25),
      visitsLast14Days: 0,
      visitsPrior14Days: 6,
      totalConfirmedVisits: 6,
      returningCustomersCount: 0,
      engagementEventsLast14Days: 0,
      latestFeedbackScore: 4,
      hasOpenCriticalSupportIssue: true,
      openSupportIssuesCount: 1,
      nowMs,
    });

    expect(res.riskLevel).toBe("AT_RISK");
    expect(res.hasCriticalOverride).toBe(true);
    const rules = res.warnings.map((w) => w.rule);
    expect(rules).toContain("SCANNER_INTERRUPTION");
    expect(rules).toContain("NO_REPEAT_VISITS");
    expect(rules).toContain("CRITICAL_SUPPORT_ISSUE");
    expect(rules).toContain("NEGATIVE_FEEDBACK");
    expect(rules).toContain("SUBSCRIPTION_EXPIRING");
  });

  it("respects seasonal closures by suppressing SCANNER_INTERRUPTION", () => {
    const res = evaluateMerchantHealth({
      organizationId: "org-seasonal",
      organizationName: "Coastal Cafe",
      category: "coffee_shop",
      accountCreatedAt: daysAgo(60),
      subscriptionStatus: "ACTIVE",
      subscriptionActivatedAt: daysAgo(60),
      subscriptionPeriodEndsAt: daysAhead(20),
      hasPendingRenewalRequest: false,
      isSeasonallyClosed: true,
      hasPublishedProgram: true,
      programPublishedAt: daysAgo(58),
      totalCustomers: 20,
      firstCustomerAt: daysAgo(55),
      visitsLast14Days: 0,
      visitsPrior14Days: 10,
      totalConfirmedVisits: 30,
      returningCustomersCount: 5,
      engagementEventsLast14Days: 1,
      latestFeedbackScore: null,
      hasOpenCriticalSupportIssue: false,
      openSupportIssuesCount: 0,
      nowMs,
    });

    const rules = res.warnings.map((w) => w.rule);
    expect(rules).not.toContain("SCANNER_INTERRUPTION");
    expect(res.breakdown.operationalUsageScore).toBe(15);
  });

  describe("PostgreSQL Migration 0013: Admin-Only RLS & Duplicate CS Task Prevention", () => {
    let db: PGlite;
    const ownerId = "11111111-1111-4111-8111-111111111111";
    const staffId = "22222222-2222-4222-8222-222222222222";
    const adminId = "44444444-4444-4444-8444-444444444444";
    const orgId = "aaaa1111-1111-4111-8111-111111111111";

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
        "0013_merchant_health_and_warnings.sql",
      ]) {
        await db.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
      }

      await db.exec(`
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
        GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

        INSERT INTO auth.users (id, email) VALUES
          ('${ownerId}', 'owner@example.com'),
          ('${staffId}', 'staff@example.com'),
          ('${adminId}', 'admin@example.com');
        INSERT INTO public.profiles (user_id, email, full_name, platform_role) VALUES
          ('${ownerId}', 'owner@example.com', 'Owner', 'USER'),
          ('${staffId}', 'staff@example.com', 'Staff', 'USER'),
          ('${adminId}', 'admin@example.com', 'Admin', 'PLATFORM_ADMIN')
        ON CONFLICT (user_id) DO UPDATE SET platform_role = EXCLUDED.platform_role;

        INSERT INTO public.organizations (id, name, slug, category) VALUES
          ('${orgId}', 'Test Org', 'test-org', 'coffee_shop');
        INSERT INTO public.organization_memberships (organization_id, user_id, role, status) VALUES
          ('${orgId}', '${ownerId}', 'OWNER', 'ACTIVE'),
          ('${orgId}', '${staffId}', 'STAFF', 'ACTIVE');
      `);
    });

    it("restricts health snapshots and CS tasks to Platform Admin and blocks duplicate open tasks", async () => {
      await setAuthUser(adminId);
      await db.exec(`
        INSERT INTO public.merchant_health_snapshots (
          organization_id, health_score, risk_level, confidence_level,
          program_published_score, first_customer_score, operational_usage_score,
          returning_activity_score, engagement_score, feedback_support_score
        ) VALUES ('${orgId}', 45, 'AT_RISK', 'HIGH', 15, 15, 0, 0, 7, 8);

        INSERT INTO public.cs_tasks (
          organization_id, trigger_rule, priority, status, recommended_intervention
        ) VALUES ('${orgId}', 'SCANNER_INTERRUPTION', 'HIGH', 'OPEN', 'Follow up');
      `);

      // Duplicate OPEN task for same (organization_id, trigger_rule) must fail
      await expect(
        db.exec(`
          INSERT INTO public.cs_tasks (
            organization_id, trigger_rule, priority, status, recommended_intervention
          ) VALUES ('${orgId}', 'SCANNER_INTERRUPTION', 'HIGH', 'OPEN', 'Duplicate');
        `),
      ).rejects.toThrow();

      // Merchant OWNER sees 0 rows in merchant_health_snapshots & cs_tasks
      await setAuthUser(ownerId);
      const ownerHealth = await db.query(`SELECT id FROM public.merchant_health_snapshots`);
      const ownerTasks = await db.query(`SELECT id FROM public.cs_tasks`);
      expect(ownerHealth.rows).toHaveLength(0);
      expect(ownerTasks.rows).toHaveLength(0);

      // Cashier STAFF sees 0 rows
      await setAuthUser(staffId);
      const staffHealth = await db.query(`SELECT id FROM public.merchant_health_snapshots`);
      expect(staffHealth.rows).toHaveLength(0);
    });
  });
});
