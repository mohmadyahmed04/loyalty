import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { customerRecoverySchema } from "@/lib/loyalty/schemas";
import { normalizePhoneNumber } from "@/lib/security/phone";
import {
  generateOpaqueToken,
  hashPrivacySignal,
  normalizeRecoveryCode,
  sha256Hex,
  verifyRecoveryPin,
} from "@/lib/security/tokens";
import {
  extractRequestSignals,
  setCustomerSessionCookie,
} from "@/lib/security/customer-session";

const GENERIC_MISMATCH_ERROR =
  "البيانات غير مطابقة. تأكد من رقم الموبايل والرمز السري (PIN)، أو اطلب رمز استرجاع من الكاشير.";

export async function POST(request: Request) {
  try {
    if (!getSupabasePublicEnv().isConfigured) {
      return NextResponse.json(
        { error: "الخدمة غير مهيأة حالياً." },
        { status: 503 },
      );
    }

    const body = await request.json();
    const parsed = customerRecoverySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "يرجى إدخال رقم الموبايل والرمز السري." },
        { status: 400 },
      );
    }

    const normalized = normalizePhoneNumber(parsed.data.phone, "EG");
    if (!normalized.valid || !normalized.e164) {
      return NextResponse.json(
        { error: "رقم الموبايل غير صحيح." },
        { status: 400 },
      );
    }

    const admin = createSupabaseAdminClient();
    const { ipHash, uaHash } = extractRequestSignals(request);
    const slugLower = parsed.data.slug.toLowerCase();
    const phoneHash = hashPrivacySignal(`${slugLower}:${normalized.e164}`) || "unknown";

    const [{ data: rlIp }, { data: rlPhone }] = await Promise.all([
      admin.rpc("check_and_increment_rate_limit", {
        p_bucket_key: `recover:ip:${ipHash}:${slugLower}`,
        p_window_seconds: 600,
        p_max_requests: 12,
      }),
      admin.rpc("check_and_increment_rate_limit", {
        p_bucket_key: `recover:phone:${phoneHash}`,
        p_window_seconds: 900,
        p_max_requests: 8,
      }),
    ]);

    if ((rlIp && rlIp.allowed === false) || (rlPhone && rlPhone.allowed === false)) {
      return NextResponse.json(
        { error: "محاولات استرجاع كثيرة. استنّى ١٥ دقيقة وحاول تاني أو راجع الكاشير." },
        { status: 429 },
      );
    }

    const { data: rec, error: lookupError } = await admin.rpc("lookup_customer_recovery_record", {
      p_slug: slugLower,
      p_phone_e164: normalized.e164,
    });

    if (lookupError || !rec || !rec.customer_id) {
      return NextResponse.json({ error: GENERIC_MISMATCH_ERROR }, { status: 401 });
    }

    if (rec.locked_until && new Date(String(rec.locked_until)).getTime() > Date.now()) {
      return NextResponse.json(
        { error: "تم إيقاف محاولات الاسترجاع مؤقتاً للحماية. حاول بعد ١٥ دقيقة أو اطلب رمز من الكاشير." },
        { status: 429 },
      );
    }

    let verified = false;
    let recoveryMethod = "pin";

    if (parsed.data.pin && rec.pin_hash) {
      verified = verifyRecoveryPin(parsed.data.pin, String(rec.pin_hash));
      recoveryMethod = "pin";
    }

    if (!verified && parsed.data.recoveryCode) {
      const normalizedCode = normalizeRecoveryCode(parsed.data.recoveryCode);
      if (normalizedCode.length >= 6) {
        const candidateDigest = sha256Hex(normalizedCode);

        if (rec.recovery_code_digest) {
          const a = Buffer.from(candidateDigest, "utf8");
          const b = Buffer.from(String(rec.recovery_code_digest), "utf8");
          if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
            verified = true;
            recoveryMethod = "backup_code";
          }
        }

        if (!verified) {
          const { data: staffCodeOk } = await admin.rpc("consume_staff_recovery_code", {
            p_customer_id: rec.customer_id,
            p_code_digest: candidateDigest,
          });
          if (staffCodeOk === true) {
            verified = true;
            recoveryMethod = "staff_code";
          }
        }
      }
    }

    if (!verified) {
      await admin.rpc("record_recovery_failure", {
        p_customer_id: rec.customer_id,
      });
      return NextResponse.json({ error: GENERIC_MISMATCH_ERROR }, { status: 401 });
    }

    const newAccessToken = generateOpaqueToken(32);
    const newSessionToken = generateOpaqueToken(32);

    const { data: issued, error: issueError } = await admin.rpc(
      "issue_customer_access_token_for_recovery",
      {
        p_customer_id: rec.customer_id,
        p_program_id: rec.program_id,
        p_new_access_token_digest: sha256Hex(newAccessToken),
        p_new_session_token_digest: sha256Hex(newSessionToken),
        p_recovery_method: recoveryMethod,
        p_ip_hash: ipHash,
        p_ua_hash: uaHash,
      },
    );

    if (issueError || !issued) {
      return NextResponse.json(
        { error: "تعذر استرجاع البطاقة حالياً. حاول مرة تانية." },
        { status: 500 },
      );
    }

    const cardPath = `/card/${newAccessToken}`;
    const response = NextResponse.json({
      status: "RECOVERED",
      cardPath,
      cardCode: issued.card_code,
      programId: issued.program_id,
    });

    setCustomerSessionCookie(response, {
      programId: String(issued.program_id),
      sessionToken: newSessionToken,
      accessToken: newAccessToken,
      tokenVersion: Number(issued.token_version || 1),
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "حدث خطأ أثناء استرجاع البطاقة. حاول مرة تانية." },
      { status: 500 },
    );
  }
}
