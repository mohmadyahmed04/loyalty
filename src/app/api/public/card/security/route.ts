import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { cardSecurityActionSchema } from "@/lib/loyalty/schemas";
import {
  generateOpaqueToken,
  generateRecoveryCode,
  hashRecoveryPin,
  normalizeRecoveryCode,
  sha256Hex,
} from "@/lib/security/tokens";
import {
  extractRequestSignals,
  setCustomerSessionCookie,
} from "@/lib/security/customer-session";

export async function POST(request: Request) {
  try {
    if (!getSupabasePublicEnv().isConfigured) {
      return NextResponse.json({ error: "الخدمة غير مهيأة حالياً." }, { status: 503 });
    }

    const body = await request.json();
    const parsed = cardSecurityActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "البيانات غير صحيحة." },
        { status: 400 },
      );
    }

    const admin = createSupabaseAdminClient();
    const tokenDigest = sha256Hex(parsed.data.token);

    if (parsed.data.action === "set_pin") {
      const pinHash = hashRecoveryPin(parsed.data.pin);
      const { data, error } = await admin.rpc("set_customer_recovery_credentials", {
        p_access_token_digest: tokenDigest,
        p_pin_hash: pinHash,
        p_recovery_code_digest: null,
      });
      if (error || !data) {
        return NextResponse.json(
          { error: "تعذر حفظ الرمز السري. تأكد من صلاحية رابط البطاقة." },
          { status: 401 },
        );
      }
      return NextResponse.json({ ok: true, hasPin: Boolean(data.has_pin) });
    }

    if (parsed.data.action === "generate_backup_code") {
      const backupCode = generateRecoveryCode();
      const digest = sha256Hex(normalizeRecoveryCode(backupCode));
      const { data, error } = await admin.rpc("set_customer_recovery_credentials", {
        p_access_token_digest: tokenDigest,
        p_pin_hash: null,
        p_recovery_code_digest: digest,
      });
      if (error || !data) {
        return NextResponse.json(
          { error: "تعذر إنشاء رمز الاسترجاع الاحتياطي." },
          { status: 401 },
        );
      }
      return NextResponse.json({
        ok: true,
        backupCode,
        hasBackupCode: Boolean(data.has_backup_code),
      });
    }

    // Rotate compromised access link & revoke old device links/sessions while keeping permanent QR!
    const newAccessToken = generateOpaqueToken(32);
    const newSessionToken = generateOpaqueToken(32);
    const { ipHash, uaHash } = extractRequestSignals(request);

    const { data, error } = await admin.rpc("rotate_customer_access_tokens", {
      p_current_access_token_digest: tokenDigest,
      p_new_access_token_digest: sha256Hex(newAccessToken),
      p_new_session_token_digest: sha256Hex(newSessionToken),
      p_ip_hash: ipHash,
      p_ua_hash: uaHash,
    });

    if (error || !data || !data.program_id) {
      return NextResponse.json(
        { error: "تعذر تجديد رابط البطاقة. يرجى المحاولة من جديد." },
        { status: 401 },
      );
    }

    const cardPath = `/card/${newAccessToken}`;
    const response = NextResponse.json({
      ok: true,
      cardPath,
      cardCode: data.card_code,
    });

    setCustomerSessionCookie(response, {
      programId: String(data.program_id),
      sessionToken: newSessionToken,
      accessToken: newAccessToken,
      tokenVersion: Number(data.token_version || 1),
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع." },
      { status: 500 },
    );
  }
}
