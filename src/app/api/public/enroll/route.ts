import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { customerEnrollmentSchema } from "@/lib/loyalty/schemas";
import { normalizePhoneNumber } from "@/lib/security/phone";
import {
  generateOpaqueToken,
  hashRecoveryPin,
  issueNewCardCredentials,
  sha256Hex,
} from "@/lib/security/tokens";
import {
  extractRequestSignals,
  setCustomerSessionCookie,
} from "@/lib/security/customer-session";
import { trackFunnelEventServer } from "@/lib/analytics/funnel";

export async function POST(request: Request) {
  try {
    if (!getSupabasePublicEnv().isConfigured) {
      return NextResponse.json(
        { error: "الخدمة غير مهيأة حالياً. يرجى المحاولة لاحقاً." },
        { status: 503 },
      );
    }

    const body = await request.json();
    const parsed = customerEnrollmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "يرجى مراجعة البيانات المدخلة." },
        { status: 400 },
      );
    }

    const normalized = normalizePhoneNumber(parsed.data.phone, "EG");
    if (!normalized.valid || !normalized.e164 || !normalized.masked) {
      return NextResponse.json(
        { error: "رقم الموبايل غير صحيح. اكتب رقم مصري (مثل 010...) أو رقم دولي صحيح." },
        { status: 400 },
      );
    }

    const admin = createSupabaseAdminClient();
    const { ipHash, uaHash } = extractRequestSignals(request);

    // Rate limit per IP + slug (15 enrollments / 10 min)
    const { data: rl } = await admin.rpc("check_and_increment_rate_limit", {
      p_bucket_key: `enroll:ip:${ipHash}:${parsed.data.slug.toLowerCase()}`,
      p_window_seconds: 600,
      p_max_requests: 15,
    });

    if (rl && rl.allowed === false) {
      return NextResponse.json(
        { error: "محاولات كثيرة في وقت قصير. استنّى شوية وحاول تاني." },
        { status: 429 },
      );
    }

    const creds = issueNewCardCredentials();
    const sessionToken = generateOpaqueToken(32);
    const idempotencyKey = `enroll:${generateOpaqueToken(16)}`;
    const pinHash = parsed.data.recoveryPin ? hashRecoveryPin(parsed.data.recoveryPin) : null;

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
      p_pin_hash: pinHash,
      p_recovery_code_digest: null,
      p_session_token_digest: sha256Hex(sessionToken),
    });

    if (error) {
      const msg = error.message || "";
      if (msg.includes("SUBSCRIPTION_INACTIVE") || msg.includes("PROGRAM_UNAVAILABLE")) {
        return NextResponse.json(
          { error: "التسجيل في البرنامج ده متوقف مؤقتاً. اسأل الكاشير في المكان." },
          { status: 403 },
        );
      }
      if (msg.includes("JOIN_LINK_NOT_FOUND")) {
        return NextResponse.json(
          { error: "رابط برنامج الولاء غير موجود أو تم إيقافه." },
          { status: 404 },
        );
      }
      return NextResponse.json(
        { error: "تعذر إكمال التسجيل حالياً. حاول مرة تانية." },
        { status: 400 },
      );
    }

    if (data?.outcome === "ENROLLED" && data.program_id) {
      await trackFunnelEventServer({
        eventName: "first_customer_registered",
        anonymousSessionId: ipHash || String(data.loyalty_account_id || parsed.data.slug),
        pagePath: `/join/${parsed.data.slug.toLowerCase()}`,
      });
      const cardPath = `/card/${creds.rawAccessToken}`;
      const response = NextResponse.json({
        status: "ENROLLED",
        cardPath,
        cardCode: creds.cardCode,
        programId: data.program_id,
      });

      setCustomerSessionCookie(response, {
        programId: String(data.program_id),
        sessionToken,
        accessToken: creds.rawAccessToken,
        tokenVersion: Number(data.token_version || 1),
      });

      return response;
    }

    // Anti-enumeration response: prompt secure recovery cleanly without exposing customer record
    return NextResponse.json({
      status: "VERIFICATION_REQUIRED",
      message:
        "لو عندك بطاقة مسجّلة بالفعل في المتجر ده، تقدر تفتحها فوراً عن طريق تأكيد رقم موبايلك مع الرمز السري (PIN) أو رمز الاسترجاع من الكاشير.",
    });
  } catch {
    return NextResponse.json(
      { error: "حصل خطأ غير متوقع أثناء التسجيل. حاول مرة تانية." },
      { status: 500 },
    );
  }
}
