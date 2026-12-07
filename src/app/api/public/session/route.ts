import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { generateOpaqueToken, sha256Hex } from "@/lib/security/tokens";
import {
  extractRequestSignals,
  setCustomerSessionCookie,
} from "@/lib/security/customer-session";

const sessionSyncSchema = z.object({
  token: z.string().trim().min(16).max(200),
});

export async function POST(request: Request) {
  try {
    if (!getSupabasePublicEnv().isConfigured) {
      return NextResponse.json({ ok: false }, { status: 503 });
    }

    const body = await request.json();
    const parsed = sessionSyncSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const sessionToken = generateOpaqueToken(32);
    const { ipHash, uaHash } = extractRequestSignals(request);

    const { data, error } = await admin.rpc("issue_customer_session_for_access_digest", {
      p_access_token_digest: sha256Hex(parsed.data.token),
      p_session_token_digest: sha256Hex(sessionToken),
      p_ip_hash: ipHash,
      p_ua_hash: uaHash,
    });

    if (error || !data || !data.program_id) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }

    const response = NextResponse.json({ ok: true, programId: data.program_id });
    setCustomerSessionCookie(response, {
      programId: String(data.program_id),
      sessionToken,
      accessToken: parsed.data.token,
      tokenVersion: Number(data.token_version || 1),
    });

    return response;
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
