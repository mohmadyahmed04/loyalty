import { afterEach, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { isSubscriptionActiveOrTrial } from "../src/lib/auth/entitlement-utils";
import { getSupabasePublicEnv } from "../src/lib/supabase/env";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("Manual Admin MVP Architecture (Zero External Dependencies)", () => {
  it("runs core env checks without Resend, Gmail SMTP, WhatsApp, or Python Automation credentials", () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASSWORD;
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    delete process.env.AUTOMATION_SERVICE_URL;

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";

    const pub = getSupabasePublicEnv();
    expect(pub.isConfigured).toBe(true);
  });

  it("evaluates subscription state machine and timestamp expiration strictly", () => {
    const future = new Date(Date.now() + 10 * 86400_000).toISOString();
    const past = new Date(Date.now() - 60_000).toISOString();

    expect(isSubscriptionActiveOrTrial(null)).toBe(false);
    expect(isSubscriptionActiveOrTrial({ status: "UNPAID" })).toBe(false);
    expect(isSubscriptionActiveOrTrial({ status: "PENDING_PAYMENT" })).toBe(false);
    expect(isSubscriptionActiveOrTrial({ status: "EXPIRED", current_period_ends_at: future })).toBe(false);
    expect(isSubscriptionActiveOrTrial({ status: "SUSPENDED", current_period_ends_at: future })).toBe(false);
    expect(isSubscriptionActiveOrTrial({ status: "CANCELLED", current_period_ends_at: future })).toBe(false);
    expect(isSubscriptionActiveOrTrial({ status: "ACTIVE", current_period_ends_at: past })).toBe(false);
    expect(isSubscriptionActiveOrTrial({ status: "ACTIVE", current_period_ends_at: future })).toBe(true);
  });

  it("verifies Founder Super Admin profile exists with PLATFORM_ADMIN role in live DB when configured", async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !serviceKey) return;

    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await admin
      .from("profiles")
      .select("user_id, email, platform_role")
      .eq("email", "mohmadyahmed04@gmail.com")
      .maybeSingle();

    expect(error).toBeNull();
    expect(data).not.toBeNull();
    expect(data?.platform_role).toBe("PLATFORM_ADMIN");
  });
});
