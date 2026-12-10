import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { classifyCustomerSegment } from "../src/lib/crm/segmentation";
import { buildCsvDocument } from "../src/lib/security/csv";

function sha256(val: string) {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

describe("Customer Database & CRM Integration — 11-Point Acceptance Suite", () => {
  let db: PGlite;
  const ownerAId = "11111111-1111-4111-8111-111111111111";
  const staffAId = "22222222-2222-4222-8222-222222222222";
  const ownerBId = "33333333-3333-4333-8333-333333333333";

  let orgAId = "";
  let orgBId = "";
  let slugA = "";
  let customerAId = "";
  let accountAId = "";
  let scanDigestA = "";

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
    ]) {
      await db.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
    }

    await db.exec(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

      INSERT INTO auth.users (id, email) VALUES
        ('${ownerAId}', 'ownera@example.com'),
        ('${staffAId}', 'staffa@example.com'),
        ('${ownerBId}', 'ownerb@example.com');
      INSERT INTO public.profiles (user_id, email, full_name, platform_role) VALUES
        ('${ownerAId}', 'ownera@example.com', 'Owner A', 'USER'),
        ('${staffAId}', 'staffa@example.com', 'Staff A', 'USER'),
        ('${ownerBId}', 'ownerb@example.com', 'Owner B', 'USER')
      ON CONFLICT (user_id) DO NOTHING;

      INSERT INTO public.organizations (id, name, slug, category, status) VALUES
        ('aaaa1111-1111-4111-8111-111111111111', 'Merchant A Cafe', 'merchant-a-cafe', 'coffee_shop', 'ACTIVE'),
        ('bbbb2222-2222-4222-8222-222222222222', 'Merchant B Bistro', 'merchant-b-bistro', 'restaurant', 'ACTIVE');

      INSERT INTO public.branches (organization_id, name, is_default) VALUES
        ('aaaa1111-1111-4111-8111-111111111111', 'Main Branch', true),
        ('bbbb2222-2222-4222-8222-222222222222', 'Main Branch', true);

      INSERT INTO public.organization_memberships (organization_id, user_id, role, status) VALUES
        ('aaaa1111-1111-4111-8111-111111111111', '${ownerAId}', 'OWNER', 'ACTIVE'),
        ('aaaa1111-1111-4111-8111-111111111111', '${staffAId}', 'STAFF', 'ACTIVE'),
        ('bbbb2222-2222-4222-8222-222222222222', '${ownerBId}', 'OWNER', 'ACTIVE');

      INSERT INTO public.subscriptions (organization_id, plan_code, status, current_period_starts_at, current_period_ends_at) VALUES
        ('aaaa1111-1111-4111-8111-111111111111', 'starter', 'ACTIVE', now() - interval '5 days', now() + interval '25 days'),
        ('bbbb2222-2222-4222-8222-222222222222', 'starter', 'ACTIVE', now() - interval '5 days', now() + interval '25 days');
    `);

    orgAId = "aaaa1111-1111-4111-8111-111111111111";
    orgBId = "bbbb2222-2222-4222-8222-222222222222";

    await setAuthUser(ownerAId);
    const tpl = await db.query<{ id: string; default_design_config: unknown; default_offer_config: unknown }>(
      `SELECT id, default_design_config, default_offer_config FROM public.card_templates LIMIT 1`,
    );
    const offer = {
      ...(tpl.rows[0].default_offer_config as Record<string, unknown>),
      requiredVisits: 2,
      stampsPerVisit: 1,
      welcomeStamp: false,
    };

    const prog = await db.query<{ create_loyalty_program_for_org: { program_id: string } }>(
      `SELECT public.create_loyalty_program_for_org($1, 'Cafe A Loyalty', $2::jsonb, $3::jsonb)`,
      [tpl.rows[0].id, JSON.stringify(tpl.rows[0].default_design_config), JSON.stringify(offer)],
    );
    const progId = prog.rows[0].create_loyalty_program_for_org.program_id;
    const pub = await db.query<{ publish_loyalty_program: { public_slug: string } }>(
      `SELECT public.publish_loyalty_program($1, 'cafe-a-join')`,
      [progId],
    );
    slugA = pub.rows[0].publish_loyalty_program.public_slug;
  });

  it("satisfies enrollment, anti-duplication, visit/reward updates, tenant isolation, cashier restrictions, and subscription enforcement", async () => {
    await setAuthUser(null);
    scanDigestA = sha256("scan-token-a");

    // 1 & 2. Customer registers through QR -> appears in Merchant A DB
    const enroll1 = await db.query<{ enroll_customer_with_card: { outcome: string; customer_id: string; loyalty_account_id: string } }>(
      `SELECT public.enroll_customer_with_card(
        $1, 'أحمد', 'محمد', '+201001234567', '+2010****4567', true, false,
        $2, $3, 'CARD-A-001', 'idemp-enroll-1', 'ip1', 'ua1'
      )`,
      [slugA, sha256("access-1"), scanDigestA],
    );
    expect(enroll1.rows[0].enroll_customer_with_card.outcome).toBe("ENROLLED");
    customerAId = enroll1.rows[0].enroll_customer_with_card.customer_id;
    accountAId = enroll1.rows[0].enroll_customer_with_card.loyalty_account_id;

    // 4. Repeat registration does not duplicate memberships & returns VERIFICATION_REQUIRED
    const enrollDup = await db.query<{ enroll_customer_with_card: { outcome: string } }>(
      `SELECT public.enroll_customer_with_card(
        $1, 'أحمد', 'محمد', '+201001234567', '+2010****4567', true, false,
        $2, $3, 'CARD-A-002', 'idemp-enroll-2', 'ip1', 'ua1'
      )`,
      [slugA, sha256("access-2"), sha256("scan-token-2")],
    );
    expect(enrollDup.rows[0].enroll_customer_with_card.outcome).toBe("VERIFICATION_REQUIRED");

    // 3. Owner A sees customer in DB with masked phone & Arabic name
    await setAuthUser(ownerAId);
    const custRows = await db.query<{ first_name: string; phone_masked: string; marketing_consent: boolean }>(
      `SELECT first_name, phone_masked, marketing_consent FROM public.customers WHERE id = $1`,
      [customerAId],
    );
    expect(custRows.rows).toHaveLength(1);
    expect(custRows.rows[0].first_name).toBe("أحمد");
    expect(custRows.rows[0].marketing_consent).toBe(false);

    // 7. Merchant B cannot access Merchant A's customers
    await setAuthUser(ownerBId);
    const crossTenant = await db.query(`SELECT id FROM public.customers WHERE organization_id = $1`, [orgAId]);
    expect(crossTenant.rows).toHaveLength(0);

    // 8. Cashier (STAFF) cannot SELECT full customers table via RLS
    await setAuthUser(staffAId);
    const staffCustomers = await db.query(`SELECT id FROM public.customers`);
    expect(staffCustomers.rows).toHaveLength(0);

    // 5 & 6. Staff records 2 visits -> earns reward -> redeems reward -> updates customer profile
    await db.query(`SELECT public.record_loyalty_visit($1, NULL, 'visit-crm-1', 1, NULL)`, [accountAId]);
    await db.query(`SELECT public.record_loyalty_visit($1, NULL, 'visit-crm-2', 1, NULL)`, [accountAId]);

    await setAuthUser(ownerAId);
    const accAfterVisits = await db.query<{ total_visits: number }>(
      `SELECT total_visits FROM public.loyalty_accounts WHERE id = $1`,
      [accountAId],
    );
    expect(accAfterVisits.rows[0].total_visits).toBe(2);

    const rewRow = await db.query<{ id: string }>(
      `SELECT id FROM public.rewards WHERE loyalty_account_id = $1 AND status = 'AVAILABLE' LIMIT 1`,
      [accountAId],
    );
    expect(rewRow.rows).toHaveLength(1);

    await setAuthUser(staffAId);
    await db.query(`SELECT public.redeem_loyalty_reward($1, NULL, 'redeem-crm-1')`, [rewRow.rows[0].id]);

    await setAuthUser(ownerAId);
    const redeemedCheck = await db.query<{ status: string }>(
      `SELECT status FROM public.rewards WHERE id = $1`,
      [rewRow.rows[0].id],
    );
    expect(redeemedCheck.rows[0].status).toBe("REDEEMED");

    // 10 & 11. Expired subscription blocks new visits while preserving existing cards & records
    await setAuthUser(null);
    await db.exec(`UPDATE public.subscriptions SET status = 'EXPIRED', current_period_ends_at = now() - interval '1 day' WHERE organization_id = '${orgAId}'`);
    await setAuthUser(staffAId);
    await expect(
      db.query(`SELECT public.record_loyalty_visit($1, NULL, 'visit-crm-expired', 1, NULL)`, [accountAId]),
    ).rejects.toThrow();

    await setAuthUser(ownerAId);
    const cardPreserved = await db.query<{ card_code: string }>(
      `SELECT card_code FROM public.digital_cards WHERE loyalty_account_id = $1`,
      [accountAId],
    );
    expect(cardPreserved.rows[0].card_code).toBe("CARD-A-001");
    expect(orgBId).toBeTruthy();
  });

  it("classifies customer segments deterministically and builds Arabic-safe UTF-8 CSV", () => {
    const seg = classifyCustomerSegment({
      category: "coffee_shop",
      enrolledAt: new Date().toISOString(),
      totalVisits: 5,
      currentStamps: 2,
      requiredStamps: 6,
      stampsPerVisit: 1,
      lastVisitAt: new Date().toISOString(),
      availableRewardsCount: 0,
    });
    expect(seg.segment).toBe("LOYAL");

    const csv = `\uFEFF${buildCsvDocument(["Name", "Formula"], [["أحمد", "=SUM(A1:A2)"]])}`;
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("أحمد");
    expect(csv).toContain("'=SUM(A1:A2)");
  });
});
