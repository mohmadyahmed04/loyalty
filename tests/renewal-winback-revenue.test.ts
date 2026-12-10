import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import {
  computeRenewalTimeline,
  computeRevenueAndCohortAnalytics,
  getWinBackPlaybookForReason,
} from "../src/lib/retention/renewal-engine";

function sha256(val: string) {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

describe("Subscription Renewal, Churn & Win-Back Engine", () => {
  const nowMs = new Date("2026-12-10T12:00:00Z").getTime();
  const daysFromNow = (d: number) => new Date(nowMs + d * 86400_000).toISOString();

  it("classifies all 6 renewal timeline states accurately from expiration date", () => {
    expect(computeRenewalTimeline({ status: "ACTIVE", currentPeriodEndsAt: daysFromNow(6), nowMs }).state).toBe("7D_BEFORE");
    expect(computeRenewalTimeline({ status: "ACTIVE", currentPeriodEndsAt: daysFromNow(3), nowMs }).state).toBe("3D_BEFORE");
    expect(computeRenewalTimeline({ status: "ACTIVE", currentPeriodEndsAt: daysFromNow(0.5), nowMs }).state).toBe("1D_BEFORE");
    expect(computeRenewalTimeline({ status: "ACTIVE", currentPeriodEndsAt: daysFromNow(-0.2), nowMs }).state).toBe("EXPIRATION_DAY");
    expect(computeRenewalTimeline({ status: "EXPIRED", currentPeriodEndsAt: daysFromNow(-2), nowMs }).state).toBe("3D_AFTER");
    expect(computeRenewalTimeline({ status: "EXPIRED", currentPeriodEndsAt: daysFromNow(-7), nowMs }).state).toBe("7D_AFTER");
  });

  it("matches win-back playbooks without auto-granting discounts and computes cohort retention", () => {
    const pricePlaybook = getWinBackPlaybookForReason("PRICE");
    expect(pricePlaybook.key).toBe("ECONOMICS_AND_USAGE_REVIEW");
    expect(pricePlaybook.actionEn).toContain("without promising unsupported ROI");

    const rev = computeRevenueAndCohortAnalytics({
      nowMs,
      pendingRenewalOrgCount: 1,
      subscriptions: [
        { organizationId: "o1", status: "ACTIVE", isComplimentary: false, startsAt: daysFromNow(-65), currentPeriodEndsAt: daysFromNow(25), monthlyPriceEgp: 300 },
        { organizationId: "o2", status: "EXPIRED", isComplimentary: false, startsAt: daysFromNow(-40), currentPeriodEndsAt: daysFromNow(-10), monthlyPriceEgp: 300 },
        { organizationId: "o3", status: "ACTIVE", isComplimentary: true, startsAt: daysFromNow(-40), currentPeriodEndsAt: daysFromNow(20), monthlyPriceEgp: 300 },
      ],
      payments: [
        { id: "p1", organizationId: "o1", amount: 300, paidAt: daysFromNow(-65) },
        { id: "p2", organizationId: "o1", amount: 300, paidAt: daysFromNow(-35) },
        { id: "p3", organizationId: "o1", amount: 300, paidAt: daysFromNow(-5) },
        { id: "p4", organizationId: "o2", amount: 300, paidAt: daysFromNow(-40) },
      ],
      history: [
        { organizationId: "o1", eventType: "RENEWED", paymentId: "p2", createdAt: daysFromNow(-35) },
        { organizationId: "o1", eventType: "EARLY_RENEWAL_EXTENDED", paymentId: "p3", createdAt: daysFromNow(-5) },
      ],
    });

    expect(rev.activePaidSubscriptions).toBe(1);
    expect(rev.complimentarySubscriptions).toBe(1); // Separated from paid
    expect(rev.activePaidMrrEgp).toBe(300);
    expect(rev.churnedMrrEgp).toBe(300);
    expect(rev.actualCollectedRevenueEgp).toBe(1200);
    expect(rev.firstRenewalEligibleCount).toBe(2);
    expect(rev.firstRenewalConvertedCount).toBe(1);
    expect(rev.firstRenewalRatePct).toBe(50);
  });

  describe("PostgreSQL Migration 0015 + Renewal Approval, Duplicate Guard & RLS", () => {
    let db: PGlite;
    const ownerId = "11111111-1111-4111-8111-111111111111";
    const adminId = "44444444-4444-4444-8444-444444444444";
    const orgId = "aaaa1111-1111-4111-8111-111111111111";
    let subId = "";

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
      ]) {
        await db.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
      }

      await db.exec(`
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
        GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

        INSERT INTO auth.users (id, email) VALUES
          ('${ownerId}', 'owner@example.com'),
          ('${adminId}', 'admin@example.com');
        INSERT INTO public.profiles (user_id, email, full_name, platform_role) VALUES
          ('${ownerId}', 'owner@example.com', 'Owner', 'USER'),
          ('${adminId}', 'admin@example.com', 'Admin', 'PLATFORM_ADMIN')
        ON CONFLICT (user_id) DO UPDATE SET platform_role = EXCLUDED.platform_role;

        INSERT INTO public.organizations (id, name, slug, category, status) VALUES
          ('${orgId}', 'Renewal Cafe', 'renewal-cafe', 'coffee_shop', 'SUSPENDED');
        INSERT INTO public.organization_memberships (organization_id, user_id, role, status) VALUES
          ('${orgId}', '${ownerId}', 'OWNER', 'ACTIVE');
      `);

      const subRes = await db.query<{ id: string }>(
        `INSERT INTO public.subscriptions (organization_id, plan_code, status, current_period_starts_at, current_period_ends_at)
         VALUES ('${orgId}', 'starter', 'ACTIVE', now() - interval '25 days', now() + interval '5 days')
         RETURNING id`,
      );
      subId = subRes.rows[0].id;
    });

    it("prevents duplicate payment approval, preserves org suspension, and restricts winback_attempts to Admin", async () => {
      await setAuthUser(ownerId);
      const reqRes = await db.query<{ submit_payment_request: { payment_request_id: string } }>(
        `SELECT public.submit_payment_request(
          p_purpose => 'RENEWAL',
          p_organization_id => '${orgId}',
          p_user_id => '${ownerId}',
          p_plan_code => 'starter',
          p_sender_name => 'Ahmed',
          p_transaction_reference => 'INSTA-RENEW-999',
          p_transfer_date => current_date,
          p_evidence_storage_path => 'payment-evidence/test.png',
          p_evidence_mime_type => 'image/png',
          p_evidence_sha256 => '${sha256("ev1")}'
        )`,
      );
      const prId = reqRes.rows[0].submit_payment_request.payment_request_id;

      // Approve once as Platform Admin
      await setAuthUser(adminId);
      await db.query(
        `SELECT public.admin_approve_payment_request(p_payment_request_id => '${prId}', p_note => 'Verified renewal')`,
      );

      // Duplicate approval returns idempotent_replay: true without creating a second payment or extending again
      const dupRes = await db.query<{ admin_approve_payment_request: { idempotent_replay: boolean } }>(
        `SELECT public.admin_approve_payment_request(p_payment_request_id => '${prId}', p_note => 'Dup attempt')`,
      );
      expect(dupRes.rows[0].admin_approve_payment_request.idempotent_replay).toBe(true);
      const payCount = await db.query<{ cnt: string }>(
        `SELECT count(*)::text AS cnt FROM public.payments WHERE organization_id = '${orgId}'`,
      );
      expect(payCount.rows[0].cnt).toBe("1");

      // Organization suspension must NOT be cleared automatically by renewal approval
      const orgStatus = await db.query<{ status: string }>(
        `SELECT status FROM public.organizations WHERE id = '${orgId}'`,
      );
      expect(orgStatus.rows[0].status).toBe("SUSPENDED");

      // Owner can submit optional churn feedback, but cannot access winback_attempts
      await setAuthUser(ownerId);
      await db.exec(`
        INSERT INTO public.churn_records (organization_id, subscription_id, churn_type, reason_code, submitted_by_role)
        VALUES ('${orgId}', '${subId}', 'EXPIRED', 'SEASONAL_INACTIVITY', 'MERCHANT_OPTIONAL');
      `);
      expect((await db.query(`SELECT id FROM public.winback_attempts`)).rows).toHaveLength(0);
      await expect(
        db.exec(`
          INSERT INTO public.winback_attempts (churn_record_id, organization_id, admin_user_id, channel, playbook_key)
          SELECT id, '${orgId}', '${ownerId}', 'PHONE', 'TEST' FROM public.churn_records LIMIT 1;
        `),
      ).rejects.toThrow();
    });
  });
});
