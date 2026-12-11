import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { normalizePhoneNumber } from "@/lib/security/phone";
import { customerEnrollmentSchema } from "@/lib/loyalty/schemas";

function sha256(val: string) {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

describe("P0 Customer Enrollment Fix — End-to-End Verification (Tests A–G)", () => {
  let db: PGlite;

  const ownerAId = "11111111-1111-4111-8111-111111111111";
  const ownerBId = "22222222-2222-4222-8222-222222222222";
  const ownerExpiredId = "33333333-3333-4333-8333-333333333333";
  const ownerSuspendedId = "44444444-4444-4444-8444-444444444444";

  const orgAId = "aaaa1111-1111-4111-8111-111111111111"; // VISITS with welcome_stamp=true
  const orgBId = "aaaa2222-2222-4222-8222-222222222222"; // POINTS program
  const orgExpiredId = "aaaa3333-3333-4333-8333-333333333333";
  const orgSuspendedId = "aaaa4444-4444-4444-8444-444444444444";
  const orgUnpublishedId = "aaaa5555-5555-4555-8555-555555555555";

  const branchAId = "bbbb1111-1111-4111-8111-111111111111";
  const branchBId = "bbbb2222-2222-4222-8222-222222222222";

  const progAId = "cccc1111-1111-4111-8111-111111111111";
  const progBId = "cccc2222-2222-4222-8222-222222222222";
  const progUnpublishedId = "cccc5555-5555-4555-8555-555555555555";

  async function setAuthUser(userId: string | null, role: "authenticated" | "anon" = "authenticated") {
    if (!userId) {
      await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);`);
      return;
    }
    await db.exec(
      `SET ROLE ${role}; SELECT set_config('request.jwt.claim.sub', '${userId}', false);`,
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
        ('${ownerAId}', 'artisan@recall.test', '{"full_name":"Artisan Owner"}'),
        ('${ownerBId}', 'points@recall.test', '{"full_name":"Points Owner"}'),
        ('${ownerExpiredId}', 'expired@recall.test', '{"full_name":"Expired Owner"}'),
        ('${ownerSuspendedId}', 'suspended@recall.test', '{"full_name":"Suspended Owner"}');

      INSERT INTO public.organizations (id, name, slug, category, preferred_language, status) VALUES
        ('${orgAId}', 'بن ارتيسان', 'shop-n198', 'coffee_shop', 'ar', 'ACTIVE'),
        ('${orgBId}', 'نقاط ستور', 'points-shop', 'retail_store', 'ar', 'ACTIVE'),
        ('${orgExpiredId}', 'منتهي كافيه', 'expired-shop', 'coffee_shop', 'ar', 'ACTIVE'),
        ('${orgSuspendedId}', 'موقوف كافيه', 'suspended-shop', 'coffee_shop', 'ar', 'ACTIVE'),
        ('${orgUnpublishedId}', 'مسودة كافيه', 'draft-shop', 'coffee_shop', 'ar', 'ACTIVE');

      INSERT INTO public.organization_memberships (organization_id, user_id, role, status) VALUES
        ('${orgAId}', '${ownerAId}', 'OWNER', 'ACTIVE'),
        ('${orgBId}', '${ownerBId}', 'OWNER', 'ACTIVE'),
        ('${orgExpiredId}', '${ownerExpiredId}', 'OWNER', 'ACTIVE'),
        ('${orgSuspendedId}', '${ownerSuspendedId}', 'OWNER', 'ACTIVE');

      INSERT INTO public.branches (id, organization_id, name, is_default, is_active) VALUES
        ('${branchAId}', '${orgAId}', 'Main Branch', true, true),
        ('${branchBId}', '${orgBId}', 'Main Branch', true, true);

      INSERT INTO public.subscriptions (organization_id, status, trial_starts_at, trial_ends_at, current_period_ends_at) VALUES
        ('${orgAId}', 'ACTIVE', now() - interval '10 days', now() + interval '20 days', now() + interval '20 days'),
        ('${orgBId}', 'ACTIVE', now() - interval '10 days', now() + interval '20 days', now() + interval '20 days'),
        ('${orgExpiredId}', 'ACTIVE', now() - interval '10 days', now() + interval '20 days', now() + interval '20 days'),
        ('${orgSuspendedId}', 'ACTIVE', now() - interval '10 days', now() + interval '20 days', now() + interval '20 days'),
        ('${orgUnpublishedId}', 'ACTIVE', now() - interval '10 days', now() + interval '20 days', now() + interval '20 days');
    `);

    const designA = JSON.stringify({
      businessName: "بن ارتيسان",
      logoUrl: null,
      cardTitle: "بطاقة الولاء",
      backgroundColor: "#0F172A",
      gradientEnabled: true,
      gradientColor: "#1E293B",
      gradientDirection: "to_br",
      backgroundImageUrl: null,
      backgroundOverlayOpacity: 0.25,
      primaryTextColor: "#FFFFFF",
      secondaryTextColor: "#CBD5E1",
      accentColor: "#6366F1",
      stampIcon: "coffee",
      filledStampStyle: "solid",
      emptyStampStyle: "dashed",
      rewardIcon: "gift",
      cardRadius: "xl",
      cardLayout: "classic_grid",
      fontFamily: "cairo",
      welcomeMessage: "",
      rewardBadgeText: "",
    });

    const offerVisitsWelcome = JSON.stringify({
      programName: "ارتيسان",
      offerTitle: "اشتر 8 واحصل على التاسع مجاناً",
      rewardTitle: "قهوة مجانية",
      rewardDescription: "أي مشروب ساخن مجاناً",
      requiredVisits: 9,
      stampsPerVisit: 1,
      welcomeStamp: true,
    });

    const offerPoints = JSON.stringify({
      programName: "نقاط ستور",
      offerTitle: "اكسب نقطة لكل 10 جنيه",
      rewardTitle: "خصم 50 جنيه",
      rewardDescription: "خصم فوري على الفاتورة",
      programType: "POINTS",
      pointsEarningMode: "PER_PURCHASE",
      pointsPerUnit: 1,
      egpPerPoint: 10,
      requiredVisits: 100,
      stampsPerVisit: 1,
      welcomeStamp: false,
    });

    // Program A: VISITS with welcome_stamp = true (exact production failing scenario!)
    await db.exec(`
      INSERT INTO public.loyalty_programs (id, organization_id, name, status, public_slug, draft_design_config, draft_offer_config)
      VALUES
        ('${progAId}', '${orgAId}', 'ارتيسان', 'PUBLISHED', 'shop-n198', '${designA}'::jsonb, '${offerVisitsWelcome}'::jsonb),
        ('${progBId}', '${orgBId}', 'نقاط ستور', 'PUBLISHED', 'points-shop', '${designA}'::jsonb, '${offerPoints}'::jsonb),
        ('${progUnpublishedId}', '${orgUnpublishedId}', 'مسودة', 'DRAFT', 'draft-shop', '${designA}'::jsonb, '${offerVisitsWelcome}'::jsonb);

      INSERT INTO public.program_versions (
        id, organization_id, program_id, version_number, design_config, offer_config,
        program_name, offer_title, reward_title, reward_description,
        required_stamps, stamps_per_visit, welcome_stamp, program_type,
        points_earning_mode, points_per_unit, egp_per_point, rules_hash
      ) VALUES
        ('dddd1111-1111-4111-8111-111111111111', '${orgAId}', '${progAId}', 1, '${designA}'::jsonb, '${offerVisitsWelcome}'::jsonb,
         'ارتيسان', 'اشتر 8 واحصل على التاسع مجاناً', 'قهوة مجانية', 'أي مشروب ساخن مجاناً',
         9, 1, true, 'VISITS', 'PER_PURCHASE', 1, 10, 'hash-a-1'),
        ('dddd2222-2222-4222-8222-222222222222', '${orgBId}', '${progBId}', 1, '${designA}'::jsonb, '${offerPoints}'::jsonb,
         'نقاط ستور', 'اكسب نقطة لكل 10 جنيه', 'خصم 50 جنيه', 'خصم فوري على الفاتورة',
         100, 1, false, 'POINTS', 'PER_PURCHASE', 1, 10, 'hash-b-1');

      UPDATE public.loyalty_programs SET active_version_id = 'dddd1111-1111-4111-8111-111111111111' WHERE id = '${progAId}';
      UPDATE public.loyalty_programs SET active_version_id = 'dddd2222-2222-4222-8222-222222222222' WHERE id = '${progBId}';

      INSERT INTO public.join_links (organization_id, program_id, slug, is_active) VALUES
        ('${orgAId}', '${progAId}', 'shop-n198', true),
        ('${orgBId}', '${progBId}', 'points-shop', true),
        ('${orgUnpublishedId}', '${progUnpublishedId}', 'draft-shop', true);
    `);

    // Add published program + join link for expired & suspended orgs to test subscription/org checks
    const progExpId = "cccc3333-3333-4333-8333-333333333333";
    const progSuspId = "cccc4444-4444-4444-8444-444444444444";
    await db.exec(`
      INSERT INTO public.loyalty_programs (id, organization_id, name, status, public_slug, draft_design_config, draft_offer_config)
      VALUES
        ('${progExpId}', '${orgExpiredId}', 'منتهي', 'PUBLISHED', 'expired-shop', '${designA}'::jsonb, '${offerVisitsWelcome}'::jsonb),
        ('${progSuspId}', '${orgSuspendedId}', 'موقوف', 'PUBLISHED', 'suspended-shop', '${designA}'::jsonb, '${offerVisitsWelcome}'::jsonb);

      INSERT INTO public.program_versions (
        id, organization_id, program_id, version_number, design_config, offer_config,
        program_name, offer_title, reward_title, reward_description,
        required_stamps, stamps_per_visit, welcome_stamp, program_type, rules_hash
      ) VALUES
        ('dddd3333-3333-4333-8333-333333333333', '${orgExpiredId}', '${progExpId}', 1, '${designA}'::jsonb, '${offerVisitsWelcome}'::jsonb,
         'منتهي', 'عرض', 'مكافأة', 'وصف المكافأة', 8, 1, false, 'VISITS', 'hash-exp-1'),
        ('dddd4444-4444-4444-8444-444444444444', '${orgSuspendedId}', '${progSuspId}', 1, '${designA}'::jsonb, '${offerVisitsWelcome}'::jsonb,
         'موقوف', 'عرض', 'مكافأة', 'وصف المكافأة', 8, 1, false, 'VISITS', 'hash-susp-1');

      UPDATE public.loyalty_programs SET active_version_id = 'dddd3333-3333-4333-8333-333333333333' WHERE id = '${progExpId}';
      UPDATE public.loyalty_programs SET active_version_id = 'dddd4444-4444-4444-8444-444444444444' WHERE id = '${progSuspId}';

      INSERT INTO public.join_links (organization_id, program_id, slug, is_active) VALUES
        ('${orgExpiredId}', '${progExpId}', 'expired-shop', true),
        ('${orgSuspendedId}', '${progSuspId}', 'suspended-shop', true);

      -- Now expire orgExpiredId's subscription and suspend orgSuspendedId
      UPDATE public.subscriptions
      SET trial_ends_at = now() - interval '10 days',
          current_period_ends_at = now() - interval '1 day'
      WHERE organization_id = '${orgExpiredId}';

      UPDATE public.organizations
      SET status = 'SUSPENDED'
      WHERE id = '${orgSuspendedId}';
    `);
  });

  it("validates Egyptian mobile formats (010/011/012/015, +20, 0020, Arabic numerals) and Arabic names", () => {
    const formats = [
      "01012345678",
      "01112345678",
      "01212345678",
      "01512345678",
      "+201012345678",
      "00201012345678",
      "٠١٠١٢٣٤٥٦٧٨",
      "010-1234-5678",
    ];
    for (const phone of formats) {
      const res = normalizePhoneNumber(phone, "EG");
      expect(res.valid).toBe(true);
      expect(res.e164).toMatch(/^\+201[0125]\d{8}$/);
    }
    expect(normalizePhoneNumber("01012345678", "EG").e164).toBe("+201012345678");
    expect(normalizePhoneNumber("+201012345678", "EG").e164).toBe("+201012345678");
    expect(normalizePhoneNumber("٠١٠١٢٣٤٥٦٧٨", "EG").e164).toBe("+201012345678");

    const parsed = customerEnrollmentSchema.safeParse({
      slug: "shop-n198",
      firstName: "عبد الرحمن",
      lastName: "أحمد محمد",
      phone: "٠١٠١٢٣٤٥٦٧٨",
      recoveryPin: "1234",
      privacyConsent: true,
    });
    expect(parsed.success).toBe(true);
  });

  it("Test A & D: enrolls new customer with welcome_stamp=true, creates WELCOME_STAMP ledger, and records visit", async () => {
    await setAuthUser(null);
    const accessDigest = sha256("access_token_a_1");
    const scanDigest = sha256("scan_token_a_1");

    const enrollRes = await db.query<{ res: Record<string, unknown> }>(
      `SELECT public.enroll_customer_with_card(
        'shop-n198', 'محمد', 'أحمد', '+201012345678', '+201****678',
        true, false, $1, $2, 'LS-AAAA-BBBB-CCCC-DDDD', 'enroll:key-a-1',
        'ip1', 'ua1', 'scrypt$salt$hash', NULL, $3
      ) AS res`,
      [accessDigest, scanDigest, sha256("sess_a_1")],
    );

    const out = enrollRes.rows[0].res;
    expect(out.outcome).toBe("ENROLLED");
    expect(out.current_stamps).toBe(1);
    expect(out.program_type).toBe("VISITS");

    const ledgerRes = await db.query<{ entry_type: string; stamps_delta: number; balance_after: number }>(
      `SELECT entry_type, stamps_delta, balance_after FROM public.loyalty_ledger WHERE loyalty_account_id = $1`,
      [out.loyalty_account_id],
    );
    expect(ledgerRes.rows).toHaveLength(1);
    expect(ledgerRes.rows[0].entry_type).toBe("WELCOME_STAMP");
    expect(ledgerRes.rows[0].stamps_delta).toBe(1);
    expect(ledgerRes.rows[0].balance_after).toBe(1);

    // Card lookup works
    const cardRes = await db.query<{ card: Record<string, unknown> }>(
      `SELECT public.get_customer_card_by_access_digest($1) AS card`,
      [accessDigest],
    );
    expect(cardRes.rows[0].card).not.toBeNull();

    // Test D: Staff records a visit
    await setAuthUser(ownerAId);
    const visitRes = await db.query<{ res: Record<string, unknown> }>(
      `SELECT public.record_loyalty_visit($1, $2, 'visit:a-1', NULL, NULL) AS res`,
      [out.loyalty_account_id, branchAId],
    );
    expect(visitRes.rows[0].res.current_stamps).toBe(2);
    expect(visitRes.rows[0].res.total_visits).toBe(1);
  });

  it("Test B & G: prevents duplicate memberships on repeat/idempotent submissions and returns VERIFICATION_REQUIRED", async () => {
    await setAuthUser(null);
    const dupRes = await db.query<{ res: Record<string, unknown> }>(
      `SELECT public.enroll_customer_with_card(
        'shop-n198', 'محمد', 'أحمد', '+201012345678', '+201****678',
        true, false, $1, $2, 'LS-DUP1-DUP2-DUP3-DUP4', 'enroll:key-a-2',
        'ip1', 'ua1', 'scrypt$salt$hash', NULL, $3
      ) AS res`,
      [sha256("access_dup"), sha256("scan_dup"), sha256("sess_dup")],
    );
    expect(dupRes.rows[0].res.outcome).toBe("VERIFICATION_REQUIRED");

    // Idempotent replay with same idempotency_key
    const replayRes = await db.query<{ res: Record<string, unknown> }>(
      `SELECT public.enroll_customer_with_card(
        'shop-n198', 'محمد', 'أحمد', '+201012345678', '+201****678',
        true, false, $1, $2, 'LS-REP1-REP2-REP3-REP4', 'enroll:key-a-1',
        'ip1', 'ua1', 'scrypt$salt$hash', NULL, $3
      ) AS res`,
      [sha256("access_rep"), sha256("scan_rep"), sha256("sess_rep")],
    );
    expect(replayRes.rows[0].res.outcome).toBe("VERIFICATION_REQUIRED");
    expect(replayRes.rows[0].res.idempotent_replay).toBe(true);

    const countRes = await db.query<{ cnt: string }>(
      `SELECT count(*)::text AS cnt FROM public.loyalty_accounts WHERE organization_id = $1`,
      [orgAId],
    );
    expect(Number(countRes.rows[0].cnt)).toBe(1);
  });

  it("Test C: enrolls customer in POINTS program starting at 0 and awards points on purchase", async () => {
    await setAuthUser(null);
    const joinRes = await db.query<{ res: { version: { program_type: string; points_earning_mode: string } } }>(
      `SELECT public.get_public_join_program('points-shop') AS res`,
    );
    expect(joinRes.rows[0].res.version.program_type).toBe("POINTS");
    expect(joinRes.rows[0].res.version.points_earning_mode).toBe("PER_PURCHASE");

    const enrollRes = await db.query<{ res: Record<string, unknown> }>(
      `SELECT public.enroll_customer_with_card(
        'points-shop', 'سارة', NULL, '+201112345678', '+201****678',
        true, true, $1, $2, 'LS-PTS1-PTS2-PTS3-PTS4', 'enroll:pts-1',
        'ip2', 'ua2', 'scrypt$salt$hash', NULL, $3
      ) AS res`,
      [sha256("access_pts_1"), sha256("scan_pts_1"), sha256("sess_pts_1")],
    );
    const out = enrollRes.rows[0].res;
    expect(out.outcome).toBe("ENROLLED");
    expect(out.program_type).toBe("POINTS");
    expect(out.current_stamps).toBe(0);

    await setAuthUser(ownerBId);
    const visitRes = await db.query<{ res: Record<string, unknown> }>(
      `SELECT public.record_loyalty_visit($1, $2, 'visit:pts-1', 250, NULL) AS res`,
      [out.loyalty_account_id, branchBId],
    );
    // 250 EGP / 10 egp_per_point * 1 = 25 points
    expect(visitRes.rows[0].res.stamps_added).toBe(25);
    expect(visitRes.rows[0].res.current_stamps).toBe(25);
  });

  it("Test E: rejects enrollment for expired subscription, suspended merchant, unpublished program, and invalid QR", async () => {
    await setAuthUser(null);
    await expect(
      db.query(
        `SELECT public.enroll_customer_with_card('expired-shop', 'علي', NULL, '+201212345678', '+201****678', true, false, $1, $2, 'LS-E1', 'enroll:e1')`,
        [sha256("a_exp"), sha256("s_exp")],
      ),
    ).rejects.toThrow(/SUBSCRIPTION_INACTIVE/);

    await expect(
      db.query(
        `SELECT public.enroll_customer_with_card('suspended-shop', 'علي', NULL, '+201212345678', '+201****678', true, false, $1, $2, 'LS-S1', 'enroll:s1')`,
        [sha256("a_susp"), sha256("s_susp")],
      ),
    ).rejects.toThrow(/SUBSCRIPTION_INACTIVE/);

    await expect(
      db.query(
        `SELECT public.enroll_customer_with_card('draft-shop', 'علي', NULL, '+201212345678', '+201****678', true, false, $1, $2, 'LS-D1', 'enroll:d1')`,
        [sha256("a_draft"), sha256("s_draft")],
      ),
    ).rejects.toThrow(/PROGRAM_UNAVAILABLE/);

    await expect(
      db.query(
        `SELECT public.enroll_customer_with_card('non-existent-qr', 'علي', NULL, '+201212345678', '+201****678', true, false, $1, $2, 'LS-X1', 'enroll:x1')`,
        [sha256("a_x"), sha256("s_x")],
      ),
    ).rejects.toThrow(/JOIN_LINK_NOT_FOUND/);
  });

  it("Test F: enforces multi-tenant isolation and blocks anonymous reads", async () => {
    await setAuthUser(ownerAId, "authenticated");
    const orgBCustomersFromA = await db.query(
      `SELECT id FROM public.customers WHERE organization_id = $1`,
      [orgBId],
    );
    expect(orgBCustomersFromA.rows).toHaveLength(0);

    await setAuthUser("00000000-0000-0000-0000-000000000000", "anon");
    await expect(db.query(`SELECT id FROM public.customers`)).rejects.toThrow();
    await expect(db.query(`SELECT id FROM public.loyalty_accounts`)).rejects.toThrow();
  });
});
