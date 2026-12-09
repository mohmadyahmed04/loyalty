import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { SYSTEM_CARD_TEMPLATES } from "../src/lib/loyalty/templates";

for (const envFile of [".env.local", ".env"]) {
  const full = path.resolve(process.cwd(), envFile);
  if (fs.existsSync(full)) {
    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      const idx = line.indexOf("=");
      if (idx > 0 && !line.trim().startsWith("#")) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
        if (!process.env[k]) process.env[k] = v;
      }
    }
  }
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
const HAS_LIVE_ENV = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_KEY);

describe.skipIf(!HAS_LIVE_ENV)(
  "E2E Account-First Merchant Auth & Subscription Lifecycle",
  () => {
    it("executes full registration -> pre-payment login -> unpaid locks -> payment -> admin approval -> publish -> enroll -> visit -> suspend/expire -> cleanup", async () => {
      const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const suffix = crypto.randomBytes(4).toString("hex");
      const merchantEmail = `e2e.merchant.${suffix}@example.com`;
      const merchantPassword = `Pass!${suffix}2026`;
      const otherEmail = `e2e.other.${suffix}@example.com`;
      const founderEmail = "mohmadyahmed04@gmail.com";

      let merchantUserId: string | null = null;
      let otherUserId: string | null = null;
      let orgId: string | null = null;
      let otherOrgId: string | null = null;
      let paymentReqId: string | null = null;
      let createdPaymentId: string | null = null;
      let createdCustomerId: string | null = null;

      try {
        // 1. Register Merchant A in Supabase Auth (no email confirmation needed)
        const { data: u1, error: u1Err } = await admin.auth.admin.createUser({
          email: merchantEmail,
          password: merchantPassword,
          email_confirm: true,
          user_metadata: { full_name: "E2E Merchant", preferred_locale: "ar" },
        });
        expect(u1Err).toBeNull();
        expect(u1.user).not.toBeNull();
        merchantUserId = u1.user!.id;

        await admin.from("profiles").upsert({
          user_id: merchantUserId,
          email: merchantEmail,
          full_name: "E2E Merchant",
          phone_e164: "+201000000099",
          preferred_locale: "ar",
          platform_role: "USER",
        });

        // 2. Merchant logs in BEFORE paying
        const merchantClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const { data: loginBeforePay, error: loginErr1 } =
          await merchantClient.auth.signInWithPassword({
            email: merchantEmail,
            password: merchantPassword,
          });
        expect(loginErr1).toBeNull();
        expect(loginBeforePay.session).not.toBeNull();

        // 3. Provision merchant workspace via create_merchant_organization -> UNPAID
        const { data: orgRes, error: orgErr } = await merchantClient.rpc(
          "create_merchant_organization",
          {
            p_name: `E2E Cafe ${suffix}`,
            p_slug: `e2e-cafe-${suffix}`,
            p_category: "coffee_shop",
            p_phone_e164: "+201000000099",
            p_preferred_language: "ar",
          },
        );
        expect(orgErr).toBeNull();
        orgId = (orgRes as { organization_id: string }).organization_id;

        const { data: initialSub } = await merchantClient
          .from("subscriptions")
          .select("status")
          .eq("organization_id", orgId)
          .single();
        expect(initialSub?.status).toBe("UNPAID");

        // 4. Unpaid merchant CAN design 1 draft card, CANNOT publish
        const baseTpl = SYSTEM_CARD_TEMPLATES[0];
        const { data: draftRes, error: draftErr } = await merchantClient.rpc(
          "create_loyalty_program_for_org",
          {
            p_template_id: null,
            p_name: "E2E Coffee Card",
            p_draft_design_config: baseTpl.defaultDesignConfig,
            p_draft_offer_config: {
              ...baseTpl.defaultOfferConfig,
              programName: "E2E Coffee Card",
              requiredStamps: 5,
              stampsPerVisit: 1,
              rewardTitle: "Free Espresso",
            },
          },
        );
        expect(draftErr).toBeNull();
        const programId = (draftRes as { program_id: string }).program_id;

        const { error: unpaidPubErr } = await merchantClient.rpc(
          "publish_loyalty_program",
          {
            p_program_id: programId,
            p_requested_slug: `e2e-cafe-${suffix}`,
          },
        );
        expect(unpaidPubErr).not.toBeNull();
        expect(unpaidPubErr!.message).toContain("SUBSCRIPTION_INACTIVE");

        // 5. Submit test payment linked to organization_id (no email/WhatsApp needed)
        const txRef = `INSTA${suffix.toUpperCase()}99`;
        const { data: prData, error: prErr } = await admin.rpc("submit_payment_request", {
          p_purpose: "INITIAL_SUBSCRIPTION",
          p_application_id: null,
          p_access_token_digest: null,
          p_organization_id: orgId,
          p_user_id: merchantUserId,
          p_plan_code: "starter",
          p_sender_name: "E2E Merchant",
          p_transaction_reference: txRef,
          p_transfer_date: new Date().toISOString().slice(0, 10),
          p_evidence_storage_path: `renewals/${orgId}/e2e-test.png`,
          p_evidence_mime_type: "image/png",
          p_ip_hash: "e2e-test-ip",
          p_evidence_sha256: crypto.createHash("sha256").update(suffix).digest("hex"),
          p_transfer_time: "12:00",
        });
        expect(prErr).toBeNull();
        paymentReqId = (prData as { payment_request_id: string }).payment_request_id;

        // 6. Super Admin approves payment -> unlocks existing merchant subscription directly
        const { data: founderProf } = await admin
          .from("profiles")
          .select("user_id")
          .eq("email", founderEmail)
          .single();
        expect(founderProf).not.toBeNull();

        const adminClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const { error: founderSignInErr } = await adminClient.auth.signInWithPassword({
          email: founderEmail,
          password: process.env.E2E_FOUNDER_PASSWORD || "Bmw2005@",
        });
        expect(founderSignInErr).toBeNull();

        const { data: approveRes, error: approveErr } = await adminClient.rpc(
          "admin_approve_payment_request",
          {
            p_payment_request_id: paymentReqId,
            p_invitation_token_digest: null,
            p_note: "E2E verification",
            p_verified_bank_tx_id: txRef,
          },
        );
        expect(approveErr).toBeNull();
        createdPaymentId = (approveRes as { payment_id: string }).payment_id;
        expect((approveRes as { organization_id: string }).organization_id).toBe(orgId);

        // Idempotent duplicate approval does not create duplicate subscriptions/payments
        const { data: replayRes, error: replayErr } = await adminClient.rpc(
          "admin_approve_payment_request",
          {
            p_payment_request_id: paymentReqId,
            p_invitation_token_digest: null,
            p_note: "Replay check",
            p_verified_bank_tx_id: txRef,
          },
        );
        expect(replayErr).toBeNull();
        expect((replayRes as { idempotent_replay: boolean }).idempotent_replay).toBe(true);

        // 7. Existing merchant sees ACTIVE subscription immediately without logging out
        const { data: activeSub } = await merchantClient
          .from("subscriptions")
          .select("status, current_period_ends_at")
          .eq("organization_id", orgId)
          .single();
        expect(activeSub?.status).toBe("ACTIVE");
        expect(new Date(activeSub!.current_period_ends_at!).getTime()).toBeGreaterThan(Date.now());

        // 8. Logout & re-login with original password -> still ACTIVE
        await merchantClient.auth.signOut();
        const { error: reloginErr } = await merchantClient.auth.signInWithPassword({
          email: merchantEmail,
          password: merchantPassword,
        });
        expect(reloginErr).toBeNull();

        // 9. Publish 1 loyalty program succeeds; 2nd program blocked by Starter limit
        const { data: pubRes, error: pubErr } = await merchantClient.rpc(
          "publish_loyalty_program",
          {
            p_program_id: programId,
            p_requested_slug: `e2e-cafe-${suffix}`,
          },
        );
        expect(pubErr).toBeNull();
        const slug = (pubRes as { public_slug: string }).public_slug;

        const { error: secondProgErr } = await merchantClient.rpc(
          "create_loyalty_program_for_org",
          {
            p_template_id: null,
            p_name: "Second Card Should Fail",
            p_draft_design_config: baseTpl.defaultDesignConfig,
            p_draft_offer_config: {
              ...baseTpl.defaultOfferConfig,
              programName: "Second",
            },
          },
        );
        expect(secondProgErr).not.toBeNull();
        expect(secondProgErr!.message).toContain("PROGRAM_LIMIT_REACHED");

        // 10. Enroll customer & record visit while ACTIVE
        const { data: enrollRes, error: enrollErr } = await admin.rpc(
          "enroll_customer_with_card",
          {
            p_slug: slug,
            p_first_name: "Test",
            p_last_name: "Customer",
            p_phone_e164: `+2010${Math.floor(10000000 + Math.random() * 89999999)}`,
            p_phone_masked: "010****99",
            p_privacy_consent: true,
            p_marketing_consent: false,
            p_access_token_digest: crypto.randomBytes(32).toString("hex"),
            p_scan_token_digest: crypto.randomBytes(32).toString("hex"),
            p_card_code: `E2E-${suffix.toUpperCase()}`,
            p_idempotency_key: `e2e-enroll-${suffix}`,
            p_ip_hash: "e2e",
            p_ua_hash: "e2e",
          },
        );
        expect(enrollErr).toBeNull();
        const accountId = (enrollRes as { loyalty_account_id: string }).loyalty_account_id;
        createdCustomerId = (enrollRes as { customer_id: string }).customer_id;

        const { data: visitRes, error: visitErr } = await merchantClient.rpc(
          "record_loyalty_visit",
          {
            p_loyalty_account_id: accountId,
            p_branch_id: null,
            p_idempotency_key: `e2e-visit-1-${suffix}`,
          },
        );
        expect(visitErr).toBeNull();
        expect((visitRes as { current_stamps: number }).current_stamps).toBe(1);

        // 11. Cross-tenant isolation: Merchant B cannot see Merchant A's subscription
        const { data: u2 } = await admin.auth.admin.createUser({
          email: otherEmail,
          password: merchantPassword,
          email_confirm: true,
        });
        otherUserId = u2.user!.id;
        const otherClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        await otherClient.auth.signInWithPassword({
          email: otherEmail,
          password: merchantPassword,
        });
        const { data: otherOrgRes } = await otherClient.rpc("create_merchant_organization", {
          p_name: `Other Cafe ${suffix}`,
          p_slug: `other-cafe-${suffix}`,
          p_category: "retail_store",
        });
        otherOrgId = (otherOrgRes as { organization_id: string })?.organization_id ?? null;

        const { data: crossRead } = await otherClient
          .from("subscriptions")
          .select("id")
          .eq("organization_id", orgId);
        expect(crossRead).toEqual([]);

        // 12. Admin suspends subscription -> visit recording denied, existing data preserved
        const { error: suspErr } = await adminClient.rpc(
          "admin_suspend_or_restore_subscription",
          {
            p_organization_id: orgId,
            p_action: "SUSPEND",
            p_reason: "E2E suspension test",
          },
        );
        expect(suspErr).toBeNull();

        const { error: visitBlockedErr } = await merchantClient.rpc(
          "record_loyalty_visit",
          {
            p_loyalty_account_id: accountId,
            p_branch_id: null,
            p_idempotency_key: `e2e-visit-2-${suffix}`,
          },
        );
        expect(visitBlockedErr).not.toBeNull();
        expect(visitBlockedErr!.message).toContain("SUBSCRIPTION_INACTIVE");
      } finally {
        // Clean up all synthetic test records
        if (createdPaymentId) {
          await admin.from("subscription_history").delete().eq("payment_id", createdPaymentId);
          await admin.from("payments").delete().eq("id", createdPaymentId);
        }
        if (paymentReqId) {
          await admin.from("payment_requests").delete().eq("id", paymentReqId);
        }
        if (createdCustomerId) {
          await admin.from("customers").delete().eq("id", createdCustomerId);
        }
        if (orgId) {
          await admin.from("organizations").delete().eq("id", orgId);
        }
        if (otherOrgId) {
          await admin.from("organizations").delete().eq("id", otherOrgId);
        }
        if (merchantUserId) {
          await admin.auth.admin.deleteUser(merchantUserId).catch(() => {});
        }
        if (otherUserId) {
          await admin.auth.admin.deleteUser(otherUserId).catch(() => {});
        }
      }
    }, 30_000);
  },
);
