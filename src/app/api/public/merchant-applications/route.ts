import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { merchantApplicationSchema } from "@/lib/loyalty/schemas";
import { normalizePhoneNumber } from "@/lib/security/phone";
import {
  generateOpaqueToken,
  sealCookiePayload,
  sha256Hex,
} from "@/lib/security/tokens";
import { trackFunnelEventServer } from "@/lib/analytics/funnel";

export function getApplicationCookieName(applicationId: string): string {
  return `rc_app_${applicationId.replace(/-/g, "").slice(0, 12)}`;
}

export async function POST(request: Request) {
  try {
    const hdrs = await headers();
    const ip =
      hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      hdrs.get("x-real-ip") ||
      "unknown";
    const ua = hdrs.get("user-agent") || "unknown";
    const ipHash = sha256Hex(ip);
    const uaHash = sha256Hex(ua);

    const admin = createSupabaseAdminClient();
    const { data: rl } = await admin.rpc("check_and_increment_rate_limit", {
      p_bucket_key: `merchant-apply:${ipHash}`,
      p_window_seconds: 1800,
      p_max_requests: 12,
    });

    if (rl && rl.allowed === false) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Too many application attempts. Please wait a few minutes and try again.",
        },
        { status: 429 },
      );
    }

    const body = await request.json();
    const parsed = merchantApplicationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message || "Invalid application input.",
        },
        { status: 400 },
      );
    }

    const phoneNorm = normalizePhoneNumber(parsed.data.phone);
    if (!phoneNorm.valid || !phoneNorm.e164 || !phoneNorm.masked) {
      return NextResponse.json(
        { ok: false, error: "Please enter a valid mobile phone number." },
        { status: 400 },
      );
    }

    const rawAccessToken = generateOpaqueToken(24);
    const accessTokenDigest = sha256Hex(rawAccessToken);

    const { data, error } = await admin.rpc("submit_merchant_application", {
      p_plan_code: parsed.data.planCode,
      p_owner_name: parsed.data.ownerName,
      p_business_name: parsed.data.businessName,
      p_business_category: parsed.data.businessCategory,
      p_email: parsed.data.email,
      p_phone_e164: phoneNorm.e164,
      p_phone_masked: phoneNorm.masked,
      p_access_token_digest: accessTokenDigest,
      p_ip_hash: ipHash,
      p_ua_hash: uaHash,
    });

    if (error || !data) {
      const msg = error?.message || "";
      if (msg.includes("EMAIL_ALREADY_HAS_MERCHANT")) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "An account with this email already has a merchant workspace. Please sign in instead.",
          },
          { status: 409 },
        );
      }
      if (msg.includes("ACTIVE_APPLICATION_EXISTS") || msg.includes("duplicate key")) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "An active application already exists for this email. Open your saved application link or contact support.",
          },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { ok: false, error: msg || "Could not submit merchant application." },
        { status: 400 },
      );
    }

    const appId = (data as { application_id: string }).application_id;
    await trackFunnelEventServer({
      eventName: "merchant_application_submitted",
      anonymousSessionId: ipHash || appId,
      applicationId: appId,
      pagePath: "/apply",
    });
    const cookieStore = await cookies();
    cookieStore.set(
      getApplicationCookieName(appId),
      sealCookiePayload({ aid: appId, tok: rawAccessToken }),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      },
    );

    return NextResponse.json(
      {
        ok: true,
        applicationId: appId,
        redirectUrl: `/apply/${appId}?k=${encodeURIComponent(rawAccessToken)}`,
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to process merchant application." },
      { status: 500 },
    );
  }
}
