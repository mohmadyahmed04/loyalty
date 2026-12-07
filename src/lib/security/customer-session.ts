import "server-only";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import {
  buildCardRealtimeTopic,
  hashPrivacySignal,
  sealCookiePayload,
  sha256Hex,
  unsealCookiePayload,
} from "@/lib/security/tokens";

export interface SealedCustomerSession {
  sid: string;
  tok: string;
  pid: string;
  tv: number;
}

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days

export function getCustomerSessionCookieName(programId: string): string {
  return `lc_sess_${programId.replace(/-/g, "").slice(0, 16)}`;
}

export function extractRequestSignals(request: Request) {
  const ipHeader =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  return {
    ipHash: hashPrivacySignal(ipHeader) || "anon",
    uaHash: hashPrivacySignal(request.headers.get("user-agent")),
  };
}

export function setCustomerSessionCookie(
  response: NextResponse,
  params: {
    programId: string;
    sessionToken: string;
    accessToken: string;
    tokenVersion: number;
  },
) {
  const sealed = sealCookiePayload({
    sid: params.sessionToken,
    tok: params.accessToken,
    pid: params.programId,
    tv: params.tokenVersion,
  } satisfies SealedCustomerSession);

  response.cookies.set(getCustomerSessionCookieName(params.programId), sealed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function getAuthorizedCardPathForProgram(programId: string): Promise<string | null> {
  if (!programId || !getSupabasePublicEnv().isConfigured) {
    return null;
  }

  try {
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(getCustomerSessionCookieName(programId))?.value;
    if (!rawCookie) {
      return null;
    }

    const payload = unsealCookiePayload<SealedCustomerSession>(rawCookie);
    if (!payload || !payload.sid || !payload.tok || payload.pid !== programId) {
      return null;
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("resolve_customer_session_for_program", {
      p_session_token_digest: sha256Hex(payload.sid),
      p_access_token_digest: sha256Hex(payload.tok),
      p_program_id: programId,
    });

    if (error || !data || !data.valid) {
      return null;
    }

    return `/card/${payload.tok}`;
  } catch {
    return null;
  }
}

export async function broadcastCardUpdated(digitalCardId: string | null | undefined): Promise<void> {
  if (!digitalCardId || !getSupabasePublicEnv().isConfigured) {
    return;
  }
  try {
    const admin = createSupabaseAdminClient();
    const topic = buildCardRealtimeTopic(digitalCardId);
    const channel = admin.channel(topic);
    await channel.httpSend("card_updated", { ts: Date.now() });
    await admin.removeChannel(channel);
  } catch {
    // Non-fatal: client has automatic polling/focus fallback if realtime is unavailable
  }
}
