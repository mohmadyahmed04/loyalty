import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { resolvePlanFeatureFlags } from "../src/lib/auth/entitlement-utils";

describe("Pricing, Entitlements & Monetization QA Suite", () => {
  it("enforces centralized feature entitlements across Unpaid, Starter, Growth, and Partner", () => {
    const unpaid = resolvePlanFeatureFlags({ operational: false, planCode: "starter" });
    expect(unpaid.customer_database).toBe(true); // Read-only preserved
    expect(unpaid.csv_export).toBe(false);
    expect(unpaid.recall_advisor).toBe(false);

    const starter = resolvePlanFeatureFlags({ operational: true, planCode: "starter" });
    expect(starter.customer_database).toBe(true);
    expect(starter.csv_export).toBe(true);
    expect(starter.basic_analytics).toBe(true);
    expect(starter.recall_advisor).toBe(false);
    expect(starter.recall_insights).toBe(false);

    const growth = resolvePlanFeatureFlags({ operational: true, planCode: "growth" });
    expect(growth.recall_advisor).toBe(true);
    expect(growth.recall_insights).toBe(true);
    expect(growth.partner_coaching).toBe(false);

    const partner = resolvePlanFeatureFlags({ operational: true, planCode: "partner" });
    expect(partner.recall_advisor).toBe(true);
    expect(partner.recall_insights).toBe(true);
    expect(partner.partner_coaching).toBe(true);
  });

  describe("PostgreSQL Migration 0016: Draft Plans, Immutable Versions, & Entitlement Security", () => {
    let db: PGlite;
    const ownerId = "11111111-1111-4111-8111-111111111111";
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
        "0015_renewal_churn_winback_engine.sql",
        "0016_dynamic_pricing_and_entitlements.sql",
      ]) {
        await db.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
      }

      await db.exec(`
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
        GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
        REVOKE INSERT, UPDATE, DELETE ON public.plan_versions FROM anon, authenticated;
        REVOKE INSERT, UPDATE, DELETE ON public.subscription_change_requests FROM anon, authenticated;

        INSERT INTO auth.users (id, email) VALUES
          ('${ownerId}', 'owner@example.com'),
          ('${adminId}', 'admin@example.com');
        INSERT INTO public.profiles (user_id, email, full_name, platform_role) VALUES
          ('${ownerId}', 'owner@example.com', 'Owner', 'USER'),
          ('${adminId}', 'admin@example.com', 'Admin', 'PLATFORM_ADMIN')
        ON CONFLICT (user_id) DO UPDATE SET platform_role = EXCLUDED.platform_role;

        INSERT INTO public.organizations (id, name, slug, category) VALUES
          ('${orgId}', 'Pricing Test Cafe', 'pricing-test-cafe', 'coffee_shop');
        INSERT INTO public.organization_memberships (organization_id, user_id, role, status) VALUES
          ('${orgId}', '${ownerId}', 'OWNER', 'ACTIVE');
        INSERT INTO public.subscriptions (organization_id, plan_id, plan_code, status, agreed_price_egp)
        SELECT '${orgId}', id, 'starter', 'ACTIVE', 300.00 FROM public.plans WHERE code = 'starter';
      `);
    });

    it("keeps Growth and Partner in DRAFT, protects plan_versions immutability, and blocks merchant tampering", async () => {
      const publicPlans = await db.query<{ code: string; price_egp: string; status: string }>(
        `SELECT code, price_egp::text, status FROM public.plans WHERE is_public = true AND is_active = true`,
      );
      expect(publicPlans.rows.map((r) => r.code)).toEqual(["starter"]);
      expect(publicPlans.rows[0].price_egp).toBe("300.00");

      const draftPlans = await db.query<{ code: string; status: string }>(
        `SELECT code, status FROM public.plans WHERE status = 'DRAFT' ORDER BY sort_order`,
      );
      expect(draftPlans.rows.map((r) => r.code)).toEqual(["growth", "partner"]);

      // plan_versions is immutable; fetch growthId as admin
      await setAuthUser(adminId);
      const growthRow = await db.query<{ id: string }>(`SELECT id FROM public.plans WHERE code = 'growth'`);
      expect(growthRow.rows).toHaveLength(1);
      await expect(
        db.exec(`UPDATE public.plan_versions SET price_egp = 999`),
      ).rejects.toThrow();

      // Merchant cannot see DRAFT plans, publish/archive plans, or modify own subscription price
      await setAuthUser(ownerId);
      const ownerDrafts = await db.query<{ id: string }>(`SELECT id FROM public.plans WHERE code = 'growth'`);
      expect(ownerDrafts.rows).toHaveLength(0);
      await expect(
        db.query(`SELECT public.admin_publish_plan('${growthRow.rows[0].id}')`),
      ).rejects.toThrow();
      // RLS blocks merchant from updating own subscription price (0 rows affected, price stays 300.00)
      const updateRes = await db.query(
        `UPDATE public.subscriptions SET agreed_price_egp = 1 WHERE organization_id = '${orgId}'`,
      );
      expect(updateRes.affectedRows ?? 0).toBe(0);
      const subCheck = await db.query<{ agreed_price_egp: string }>(
        `SELECT agreed_price_egp::text FROM public.subscriptions WHERE organization_id = '${orgId}'`,
      );
      expect(subCheck.rows[0].agreed_price_egp).toBe("300.00");
    });
  });
});
