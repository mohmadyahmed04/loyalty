import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { buildSignedQrToken, sha256Hex } from "@/lib/security/tokens";

const refreshSchema = z.object({
  token: z.string().trim().min(16).max(200),
});

export async function POST(request: Request) {
  try {
    if (!getSupabasePublicEnv().isConfigured) {
      return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
    }

    const body = await request.json();
    const parsed = refreshSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid token" }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("get_customer_card_by_access_digest", {
      p_access_token_digest: sha256Hex(parsed.data.token),
    });

    if (error || !data || !data.card) {
      return NextResponse.json({ error: "CARD_NOT_FOUND" }, { status: 404 });
    }

    const qrToken = buildSignedQrToken(data.card.card_code);
    if (sha256Hex(qrToken) !== data.card.scan_token_digest) {
      return NextResponse.json({ error: "CARD_NOT_FOUND" }, { status: 404 });
    }

    return NextResponse.json(
      { cardData: data },
      { headers: { "Cache-Control": "no-store, private" } },
    );
  } catch {
    return NextResponse.json({ error: "Refresh failed" }, { status: 500 });
  }
}
