import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAuthContext } from "@/lib/auth/session";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const paymentRequestId = searchParams.get("paymentRequestId")?.trim() || "";
  const rawMode = searchParams.get("raw") === "1";

  if (!z.string().uuid().safeParse(paymentRequestId).success) {
    return NextResponse.json({ error: "Invalid paymentRequestId" }, { status: 400 });
  }

  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const { data: reqRow } = await admin
    .from("payment_requests")
    .select("id, organization_id, evidence_storage_path, evidence_mime_type")
    .eq("id", paymentRequestId)
    .maybeSingle();

  if (!reqRow || !reqRow.evidence_storage_path) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  const isAdmin = auth.profile.platform_role === "PLATFORM_ADMIN";
  const isOwnerOfOrg =
    reqRow.organization_id &&
    auth.membership?.role === "OWNER" &&
    auth.membership.organizationId === reqRow.organization_id;

  if (!isAdmin && !isOwnerOfOrg) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await admin.from("audit_logs").insert({
    organization_id: reqRow.organization_id ?? null,
    actor_user_id: auth.user.id,
    actor_role: isAdmin ? "PLATFORM_ADMIN" : "OWNER",
    action: "PAYMENT_EVIDENCE_VIEWED",
    target_type: "payment_request",
    target_id: reqRow.id,
    metadata: { mode: rawMode ? "proxy_stream" : "signed_url" },
  });

  if (rawMode) {
    const { data: blob, error: dlErr } = await admin.storage
      .from("payment-evidence")
      .download(reqRow.evidence_storage_path);

    if (dlErr || !blob) {
      return NextResponse.json(
        { error: dlErr?.message || "Could not download receipt file" },
        { status: 500 },
      );
    }

    const arrayBuffer = await blob.arrayBuffer();
    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": reqRow.evidence_mime_type || blob.type || "image/png",
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const { data: signed, error } = await admin.storage
    .from("payment-evidence")
    .createSignedUrl(reqRow.evidence_storage_path, 180);

  if (error || !signed?.signedUrl) {
    return NextResponse.json({ error: "Could not generate signed URL" }, { status: 500 });
  }

  return NextResponse.json(
    { ok: true, signedUrl: signed.signedUrl, expiresInSeconds: 180 },
    { headers: { "Cache-Control": "no-store, private" } },
  );
}
