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

function getDeploymentVersion(): string {
  return (
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ||
    process.env.VERCEL_DEPLOYMENT_ID ||
    "local"
  );
}

function logEnrollmentFailure(params: {
  requestId: string;
  slug?: string;
  programId?: string | null;
  stage: string;
  category: string;
  dbCode?: string | null;
}) {
  console.error(
    JSON.stringify({
      event: "customer_enrollment_failure",
      requestId: params.requestId,
      timestamp: new Date().toISOString(),
      merchantRef: params.slug ? params.slug.toLowerCase().slice(0, 120) : null,
      programRef: params.programId || null,
      stage: params.stage,
      category: params.category,
      dbCode: params.dbCode || null,
      deploymentVersion: getDeploymentVersion(),
    }),
  );
}

export async function POST(request: Request) {
  const requestId = `req_${generateOpaqueToken(8)}`;
  let merchantSlug: string | undefined;

  try {
    if (!getSupabasePublicEnv().isConfigured) {
      logEnrollmentFailure({
        requestId,
        stage: "env_check",
        category: "SERVICE_UNCONFIGURED",
      });
      return NextResponse.json(
        {
          error: "حصلت مشكلة أثناء التسجيل. حاول مرة تانية أو تواصل مع المحل.",
          category: "SYSTEM_ERROR",
          incidentRef: requestId,
        },
        { status: 503 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "يرجى مراجعة البيانات المدخلة.", category: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }

    const parsed = customerEnrollmentSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const isPhoneIssue = firstIssue?.path?.[0] === "phone";
      return NextResponse.json(
        {
          error: isPhoneIssue
            ? "راجع رقم تليفونك وحاول مرة تانية."
            : firstIssue?.message || "يرجى مراجعة البيانات المدخلة.",
          category: isPhoneIssue ? "INVALID_PHONE" : "VALIDATION_ERROR",
        },
        { status: 400 },
      );
    }

    merchantSlug = parsed.data.slug.toLowerCase();

    const normalized = normalizePhoneNumber(parsed.data.phone, "EG");
    if (!normalized.valid || !normalized.e164 || !normalized.masked) {
      return NextResponse.json(
        {
          error: "راجع رقم تليفونك وحاول مرة تانية.",
          category: "INVALID_PHONE",
        },
        { status: 400 },
      );
    }

    const admin = createSupabaseAdminClient();
    const { ipHash, uaHash } = extractRequestSignals(request);

    // Rate limit per IP + slug (15 enrollments / 10 min)
    const { data: rl, error: rlError } = await admin.rpc("check_and_increment_rate_limit", {
      p_bucket_key: `enroll:ip:${ipHash}:${merchantSlug}`,
      p_window_seconds: 600,
      p_max_requests: 15,
    });

    if (rlError) {
      logEnrollmentFailure({
        requestId,
        slug: merchantSlug,
        stage: "rate_limit",
        category: "RATE_LIMIT_RPC_ERROR",
        dbCode: rlError.code,
      });
    }

    if (rl && rl.allowed === false) {
      return NextResponse.json(
        {
          error: "محاولات كثيرة في وقت قصير. استنّى شوية وحاول تاني.",
          category: "RATE_LIMITED",
        },
        { status: 429 },
      );
    }

    const creds = issueNewCardCredentials();
    const sessionToken = generateOpaqueToken(32);
    const idempotencyKey = parsed.data.idempotencyKey
      ? `enroll:${parsed.data.idempotencyKey}`
      : `enroll:${generateOpaqueToken(16)}`;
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
        logEnrollmentFailure({
          requestId,
          slug: merchantSlug,
          stage: "program_or_subscription_validation",
          category: msg.includes("SUBSCRIPTION_INACTIVE")
            ? "SUBSCRIPTION_INACTIVE"
            : "PROGRAM_UNAVAILABLE",
          dbCode: error.code,
        });
        return NextResponse.json(
          {
            error: "برنامج الولاء غير متاح حاليًا. تواصل مع المحل.",
            category: "PROGRAM_UNAVAILABLE",
          },
          { status: 403 },
        );
      }
      if (msg.includes("JOIN_LINK_NOT_FOUND")) {
        logEnrollmentFailure({
          requestId,
          slug: merchantSlug,
          stage: "join_link_validation",
          category: "JOIN_LINK_NOT_FOUND",
          dbCode: error.code,
        });
        return NextResponse.json(
          {
            error: "برنامج الولاء غير متاح حاليًا. تواصل مع المحل.",
            category: "JOIN_LINK_NOT_FOUND",
          },
          { status: 404 },
        );
      }
      if (msg.includes("PRIVACY_CONSENT_REQUIRED")) {
        return NextResponse.json(
          {
            error: "الموافقة على حفظ البيانات مطلوبة لإصدار بطاقتك",
            category: "VALIDATION_ERROR",
          },
          { status: 400 },
        );
      }

      logEnrollmentFailure({
        requestId,
        slug: merchantSlug,
        stage: "enroll_customer_with_card_rpc",
        category: "DATABASE_TRANSACTION_FAILED",
        dbCode: error.code,
      });
      return NextResponse.json(
        {
          error: "حصلت مشكلة أثناء التسجيل. حاول مرة تانية أو تواصل مع المحل.",
          category: "SYSTEM_ERROR",
          incidentRef: requestId,
        },
        { status: 500 },
      );
    }

    if (data?.outcome === "ENROLLED" && data.program_id) {
      await trackFunnelEventServer({
        eventName: "first_customer_registered",
        anonymousSessionId: ipHash || String(data.loyalty_account_id || merchantSlug),
        pagePath: `/join/${merchantSlug}`,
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
    logEnrollmentFailure({
      requestId,
      slug: merchantSlug,
      stage: "unhandled_exception",
      category: "UNEXPECTED_SYSTEM_ERROR",
    });
    return NextResponse.json(
      {
        error: "حصلت مشكلة أثناء التسجيل. حاول مرة تانية أو تواصل مع المحل.",
        category: "SYSTEM_ERROR",
        incidentRef: requestId,
      },
      { status: 500 },
    );
  }
}
