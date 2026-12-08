import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAuthContext } from "@/lib/auth/session";
import { paymentRequestSchema } from "@/lib/loyalty/schemas";
import { sha256Hex, unsealCookiePayload } from "@/lib/security/tokens";
import { trackFunnelEventServer } from "@/lib/analytics/funnel";
import { getApplicationCookieName } from "../merchant-applications/route";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function hasValidEvidenceMagic(buf: Uint8Array, mime: string): boolean {
  if (buf.length < 5) return false;
  if (mime === "image/png") {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/webp") {
    return (
      buf.length >= 12 &&
      buf[0] === 0x52 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x46 &&
      buf[8] === 0x57 &&
      buf[9] === 0x45 &&
      buf[10] === 0x42 &&
      buf[11] === 0x50
    );
  }
  if (mime === "application/pdf") {
    return buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46;
  }
  return false;
}

export async function POST(request: Request) {
  try {
    const hdrs = await headers();
    const ip =
      hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      hdrs.get("x-real-ip") ||
      "unknown";
    const ipHash = sha256Hex(ip);

    const admin = createSupabaseAdminClient();
    const { data: rl } = await admin.rpc("check_and_increment_rate_limit", {
      p_bucket_key: `payment-evidence:${ipHash}`,
      p_window_seconds: 1800,
      p_max_requests: 15,
    });

    if (rl && rl.allowed === false) {
      return NextResponse.json(
        {
          ok: false,
          error: "Too many payment submission attempts. Please try again shortly.",
        },
        { status: 429 },
      );
    }

    const formData = await request.formData();
    const parsed = paymentRequestSchema.safeParse({
      purpose: formData.get("purpose"),
      applicationId: formData.get("applicationId") || null,
      planCode: formData.get("planCode") || "starter",
      senderName: formData.get("senderName"),
      transactionReference: formData.get("transactionReference"),
      transferDate: formData.get("transferDate"),
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message || "Invalid payment submission details.",
        },
        { status: 400 },
      );
    }

    const file = formData.get("evidenceFile");
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "Payment screenshot or receipt PDF is required." },
        { status: 400 },
      );
    }

    const ext = ALLOWED_MIME_EXT[file.type];
    if (!ext) {
      return NextResponse.json(
        { ok: false, error: "Unsupported format. Upload PNG, JPEG, WebP, or PDF." },
        { status: 400 },
      );
    }

    if (file.size <= 0 || file.size > MAX_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Evidence file must be under 5 MB." },
        { status: 400 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasValidEvidenceMagic(bytes, file.type)) {
      return NextResponse.json(
        { ok: false, error: "Uploaded file contents do not match declared file type." },
        { status: 400 },
      );
    }

    const evidenceSha256 = crypto.createHash("sha256").update(bytes).digest("hex");
    const transferTime = formData.get("transferTime")?.toString().trim() || null;

    const auth = await getAuthContext();
    const isAuthenticatedOwner = Boolean(auth?.membership && auth.membership.role === "OWNER");

    if (parsed.data.purpose === "INITIAL_SUBSCRIPTION" && !isAuthenticatedOwner) {
      if (!parsed.data.applicationId) {
        return NextResponse.json(
          { ok: false, error: "Application identifier is required." },
          { status: 400 },
        );
      }

      const applicationId = parsed.data.applicationId;
      const providedKey = formData.get("accessKey")?.toString().trim() || "";
      const cookieStore = await cookies();
      const rawCookie = cookieStore.get(getApplicationCookieName(applicationId))?.value;
      const cookieData = rawCookie
        ? unsealCookiePayload<{ aid?: string; tok?: string }>(rawCookie)
        : null;

      const rawTok =
        cookieData?.aid === applicationId && cookieData.tok
          ? cookieData.tok
          : providedKey;

      if (!rawTok) {
        return NextResponse.json(
          { ok: false, error: "Unauthorized application session." },
          { status: 401 },
        );
      }

      const accessTokenDigest = sha256Hex(rawTok);
      const { data: appCheck } = await admin.rpc("get_merchant_application_by_access_digest", {
        p_application_id: applicationId,
        p_access_token_digest: accessTokenDigest,
      });

      if (!appCheck) {
        return NextResponse.json(
          { ok: false, error: "Invalid or expired application tracking session." },
          { status: 401 },
        );
      }

      const storagePath = `applications/${applicationId}/receipt-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
      const { error: uploadErr } = await admin.storage
        .from("payment-evidence")
        .upload(storagePath, bytes, { contentType: file.type, upsert: false });

      if (uploadErr) {
        return NextResponse.json(
          { ok: false, error: `Could not store payment evidence: ${uploadErr.message}` },
          { status: 500 },
        );
      }

      const { data: submitRes, error: submitErr } = await admin.rpc(
        "submit_payment_request",
        {
          p_purpose: "INITIAL_SUBSCRIPTION",
          p_application_id: applicationId,
          p_access_token_digest: accessTokenDigest,
          p_organization_id: null,
          p_user_id: null,
          p_plan_code: parsed.data.planCode,
          p_sender_name: parsed.data.senderName,
          p_transaction_reference: parsed.data.transactionReference,
          p_transfer_date: parsed.data.transferDate,
          p_evidence_storage_path: storagePath,
          p_evidence_mime_type: file.type,
          p_ip_hash: ipHash,
          p_evidence_sha256: evidenceSha256,
          p_transfer_time: transferTime,
        },
      );

      if (submitErr || !submitRes) {
        await admin.storage.from("payment-evidence").remove([storagePath]);
        const msg = submitErr?.message || "";
        if (
          msg.includes("DUPLICATE_TRANSACTION_REFERENCE") ||
          msg.includes("uq_payment_requests_active_tx_ref")
        ) {
          return NextResponse.json(
            {
              ok: false,
              error: "This bank transaction reference has already been submitted or verified.",
            },
            { status: 409 },
          );
        }
        return NextResponse.json(
          { ok: false, error: msg || "Could not record payment submission." },
          { status: 400 },
        );
      }

      const appRes = submitRes as {
        payment_request_id: string;
        notification_job_id?: string | null;
        duplicate_evidence_warning?: boolean;
      };

      await trackFunnelEventServer({
        eventName: "receipt_submitted",
        anonymousSessionId: ipHash || appRes.payment_request_id,
        applicationId,
        pagePath: `/apply/${applicationId}`,
      });

      return NextResponse.json(
        {
          ok: true,
          paymentRequestId: appRes.payment_request_id,
          status: "PENDING",
          duplicateEvidenceWarning: Boolean(appRes.duplicate_evidence_warning),
        },
        { status: 201 },
      );
    }

    // Authenticated Merchant Owner Initial Subscription or Renewal (no external email/WhatsApp dependency)
    if (!isAuthenticatedOwner || !auth?.membership) {
      return NextResponse.json(
        { ok: false, error: "Merchant owner authentication is required." },
        { status: 403 },
      );
    }

    const orgId = auth.membership.organizationId;
    const storagePath = `renewals/${orgId}/receipt-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;

    const { error: uploadErr } = await admin.storage
      .from("payment-evidence")
      .upload(storagePath, bytes, { contentType: file.type, upsert: false });

    if (uploadErr) {
      return NextResponse.json(
        { ok: false, error: `Could not store payment evidence: ${uploadErr.message}` },
        { status: 500 },
      );
    }

    const { data: submitRes, error: submitErr } = await admin.rpc(
      "submit_payment_request",
      {
        p_purpose: parsed.data.purpose,
        p_application_id: null,
        p_access_token_digest: null,
        p_organization_id: orgId,
        p_user_id: auth.user.id,
        p_plan_code: parsed.data.planCode,
        p_sender_name: parsed.data.senderName,
        p_transaction_reference: parsed.data.transactionReference,
        p_transfer_date: parsed.data.transferDate,
        p_evidence_storage_path: storagePath,
        p_evidence_mime_type: file.type,
        p_ip_hash: ipHash,
        p_evidence_sha256: evidenceSha256,
        p_transfer_time: transferTime,
      },
    );

    if (submitErr || !submitRes) {
      await admin.storage.from("payment-evidence").remove([storagePath]);
      const msg = submitErr?.message || "";
      if (
        msg.includes("DUPLICATE_TRANSACTION_REFERENCE") ||
        msg.includes("uq_payment_requests_active_tx_ref")
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: "This bank transaction reference has already been submitted or verified.",
          },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { ok: false, error: msg || "Could not record renewal submission." },
        { status: 400 },
      );
    }

    const renewalRes = submitRes as {
      payment_request_id: string;
      notification_job_id?: string | null;
      duplicate_evidence_warning?: boolean;
    };

    // Move UNPAID merchant subscription to PENDING_PAYMENT without granting paid access
    await admin
      .from("subscriptions")
      .update({ status: "PENDING_PAYMENT" })
      .eq("organization_id", orgId)
      .eq("status", "UNPAID");

    await trackFunnelEventServer({
      eventName: "receipt_submitted",
      anonymousSessionId: ipHash || renewalRes.payment_request_id,
      organizationId: orgId,
      pagePath: "/merchant/subscription",
    });

    return NextResponse.json(
      {
        ok: true,
        paymentRequestId: renewalRes.payment_request_id,
        status: "PENDING",
        duplicateEvidenceWarning: Boolean(renewalRes.duplicate_evidence_warning),
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to submit payment evidence." },
      { status: 500 },
    );
  }
}
