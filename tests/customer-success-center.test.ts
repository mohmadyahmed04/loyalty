import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import {
  buildThirtyDayPlaybook,
  computeCsCapacityMetrics,
  deriveDefaultCsStage,
  EGYPTIAN_ARABIC_TEMPLATES,
} from "../src/lib/retention/cs-playbook";

describe("Customer Success Command Center", () => {
  it("adjusts 30-day playbook timing by business category and subscription expiration", () => {
    const cafePlaybook = buildThirtyDayPlaybook({
      category: "coffee_shop",
      activatedAtIso: "2026-12-01T10:00:00Z",
      periodEndsAtIso: "2026-12-31T10:00:00Z",
    });
    const barberPlaybook = buildThirtyDayPlaybook({
      category: "barbershop",
      activatedAtIso: "2026-12-01T10:00:00Z",
      periodEndsAtIso: "2026-12-31T10:00:00Z",
    });

    expect(cafePlaybook).toHaveLength(8);
    expect(cafePlaybook.find((s) => s.key === "DAY_14")?.timingLabelEn).toContain("Day 14");
    expect(barberPlaybook.find((s) => s.key === "DAY_14")?.timingLabelEn).toContain("Day 18");
    expect(cafePlaybook.find((s) => s.key === "EXPIRY_MINUS_3D")?.targetDateIso).toBe(
      "2026-12-28T10:00:00.000Z",
    );
  });

  it("keeps CS stage independent from subscription status and provides 6 Arabic templates", () => {
    expect(EGYPTIAN_ARABIC_TEMPLATES).toHaveLength(6);
    expect(
      deriveDefaultCsStage({
        subscriptionStatus: "ACTIVE",
        daysUntilExpiry: 2,
        hasPublishedProgram: true,
        totalCustomers: 10,
        totalConfirmedVisits: 20,
        returningCustomersCount: 5,
        riskLevel: "HEALTHY",
      }),
    ).toBe("RENEWAL_DUE");

    const cap = computeCsCapacityMetrics({
      activeMerchantsCount: 10,
      weeklySupportMinutesLogged: 120,
      openTasksCount: 4,
    });
    expect(cap.avgSupportMinutesPerMerchant).toBe(12);
    expect(cap.estimatedOpenTaskWorkloadMinutes).toBe(60);
    expect(cap.utilizationPct).toBe(100);
  });

  describe("PostgreSQL Migration 0014: CS Profile & Contact History RLS & Workflow", () => {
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
        "0014_customer_success_command_center.sql",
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
          ('${orgId}', 'CS Pilot Cafe', 'cs-pilot-cafe', 'coffee_shop');
        INSERT INTO public.organization_memberships (organization_id, user_id, role, status) VALUES
          ('${orgId}', '${ownerId}', 'OWNER', 'ACTIVE'),
          ('${orgId}', '${staffId}', 'STAFF', 'ACTIVE');
      `);
    });

    it("enforces Platform Admin ONLY access on CS profiles and contact history", async () => {
      await setAuthUser(adminId);
      await db.exec(`
        INSERT INTO public.merchant_cs_profiles (organization_id, cs_stage, assigned_owner_id, notes)
        VALUES ('${orgId}', 'ADOPTION', '${adminId}', 'Day 3 check-in scheduled');

        INSERT INTO public.merchant_contact_history (
          organization_id, admin_user_id, channel, direction, summary, outcome, duration_minutes, confirmed_sent
        ) VALUES (
          '${orgId}', '${adminId}', 'PHONE', 'OUTBOUND', 'Called owner to verify counter QR', 'REACHED', 12, true
        );
      `);

      const adminContacts = await db.query(`SELECT duration_minutes FROM public.merchant_contact_history`);
      expect(adminContacts.rows).toHaveLength(1);

      // Owner and Staff cannot read or write CS tables
      await setAuthUser(ownerId);
      expect((await db.query(`SELECT organization_id FROM public.merchant_cs_profiles`)).rows).toHaveLength(0);
      expect((await db.query(`SELECT id FROM public.merchant_contact_history`)).rows).toHaveLength(0);
      await expect(
        db.exec(`INSERT INTO public.merchant_cs_profiles (organization_id, cs_stage) VALUES ('${orgId}', 'HEALTHY')`),
      ).rejects.toThrow();

      await setAuthUser(staffId);
      expect((await db.query(`SELECT id FROM public.merchant_contact_history`)).rows).toHaveLength(0);
    });
  });
});
