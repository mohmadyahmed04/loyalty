import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { customerEnrollmentSchema } from "@/lib/loyalty/schemas";
import { normalizePhoneNumber } from "@/lib/security/phone";
import {
  generateOpaqueToken,
  hashPrivacySignal,
  issueNewCardCredentials,
} from "@/lib/security/tokens";

export async function POST(request: Request) {
  try {
    if (!getSupabasePublicEnv().isConfigured) {
      return NextResponse.json({ error: "Service not configured" }, { status: 503 });
    }

    const body = await request.json();
    const parsed = customerEnrollmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid registration details" },
        { status: 400 },
      );
    }

    const normalized = normalizePhoneNumber(parsed.data.phone, "EG");
    if (!normalized.valid || !normalized.e164 || !normalized.masked) {
      return NextResponse.json(
        { error: "Please enter a valid mobile number (e.g. +20 10... or international format)." },
        { status: 400 },
      );
    }

    const admin = createSupabaseAdminClient();
    const ipHeader =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const ipHash = hashPrivacySignal(ipHeader) || "anon";
    const uaHash = hashPrivacySignal(request.headers.get("user-agent"));

    // Rate limit per IP + slug (15 enrollments / 10 min)
    const { data: rl } = await admin.rpc("check_and_increment_rate_limit", {
      p_bucket_key: `enroll:ip:${ipHash}:${parsed.data.slug.toLowerCase()}`,
      p_window_seconds: 600,
      p_max_requests: 15,
    });

    if (rl && rl.allowed === false) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a few minutes and try again." },
        { status: 429 },
      );
    }

    const creds = issueNewCardCredentials();
    const idempotencyKey = `enroll:${generateOpaqueToken(16)}`;

    const { data, error } = await admin.rpc("enroll_customer_with_card", {
      p_slug: parsed.data.slug,
      p_first_name: parsed.data.firstName,
      p_last_name: parsed.data.lastName || null,
      p_phone_e164: normalized.e164,
      p_phone_masked: normalized.masked,
      p_privacy_consent: parsed.data.privacyConsent,
      p_marketing_consent: parsed.data.marketingConsent,
      p_access_token_digest: creds.accessTokenDigest,
      p_scan_token_digest: creds.scanTokenDigest,
      p_card_code: creds.cardCode,
      p_idempotency_key: idempotencyKey,
      p_ip_hash: ipHash,
      p_ua_hash: uaHash,
    });

    if (error) {
      const msg = error.message || "";
      if (msg.includes("SUBSCRIPTION_INACTIVE") || msg.includes("PROGRAM_UNAVAILABLE")) {
        return NextResponse.json(
          { error: "Enrollment for this loyalty program is currently unavailable." },
          { status: 403 },
        );
      }
      if (msg.includes("JOIN_LINK_NOT_FOUND")) {
        return NextResponse.json({ error: "Loyalty program not found." }, { status: 404 });
      }
      return NextResponse.json({ error: "Could not complete registration." }, { status: 400 });
    }

    if (data?.outcome === "ENROLLED") {
      return NextResponse.json({
        status: "ENROLLED",
        cardPath: `/card/${creds.rawAccessToken}`,
      });
    }

    // Anti-enumeration response: never disclose whether the phone number already exists
    return NextResponse.json({
      status: "VERIFICATION_REQUIRED",
      message:
        "Submission received. Automated phone-based card recovery is unavailable until SMS verification is enabled. If you already hold a card with this business, open your saved card link or ask staff in-store for assistance.",
    });
  } catch {
    return NextResponse.json({ error: "Enrollment service error" }, { status: 500 });
  }
}
