import Link from "next/link";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { sha256Hex } from "@/lib/security/tokens";
import { AdminEmailActionClient } from "@/components/admin/admin-email-action-client";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

function isTokenExpired(expiresAt: string): boolean {
  return new Date(expiresAt).getTime() <= Date.now();
}

export default async function AdminEmailActionPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; action?: string }>;
}) {
  const [, locale, params] = await Promise.all([
    requirePlatformAdmin(),
    getRequestLocale(),
    searchParams,
  ]);
  const isAr = locale === "ar";
  const rawToken = (params.token || "").trim();
  const intendedAction: "APPROVE" | "REJECT" =
    params.action === "REJECT" ? "REJECT" : "APPROVE";

  if (!rawToken) {
    return (
      <Card className="mx-auto max-w-lg p-6 text-center space-y-3">
        <p className="text-sm font-bold text-rose-700">
          {isAr ? "رابط القرار غير صالح أو مفقود." : "Invalid or missing action token."}
        </p>
        <Link href="/admin/payments" className="text-xs font-semibold text-indigo-600 underline">
          {isAr ? "فتح قائمة المدفوعات" : "Open Payments Queue"}
        </Link>
      </Card>
    );
  }

  const admin = createSupabaseAdminClient();
  const digest = sha256Hex(rawToken);
  const { data: tokenRow } = await admin
    .from("payment_approval_tokens")
    .select("id, payment_request_id, action, expires_at, used_at")
    .eq("token_digest", digest)
    .maybeSingle();

  if (!tokenRow || tokenRow.used_at || isTokenExpired(tokenRow.expires_at)) {
    return (
      <Card className="mx-auto max-w-lg p-6 text-center space-y-3">
        <p className="text-sm font-bold text-amber-800">
          {isAr
            ? "انتهت صلاحية هذا الرابط أو تم استخدامه بالفعل."
            : "This action token has expired or was already used."}
        </p>
        <Link href="/admin/payments" className="text-xs font-semibold text-indigo-600 underline">
          {isAr ? "مراجعة المدفوعات من اللوحة" : "Review Payments in Console"}
        </Link>
      </Card>
    );
  }

  const { data: req } = await admin
    .from("payment_requests")
    .select(
      "id, purpose, plan_code, expected_amount, currency, sender_name, transaction_reference, transfer_date, created_at, status, duplicate_evidence_warning, duplicate_reference_warning, application:merchant_applications(business_name, owner_name, email), organization:organizations(name)",
    )
    .eq("id", tokenRow.payment_request_id)
    .maybeSingle();

  if (!req) {
    return (
      <Card className="mx-auto max-w-lg p-6 text-center space-y-3">
        <p className="text-sm font-bold text-rose-700">
          {isAr ? "طلب الدفع غير موجود." : "Payment request not found."}
        </p>
      </Card>
    );
  }

  const appObj = Array.isArray(req.application) ? req.application[0] : req.application;
  const orgObj = Array.isArray(req.organization) ? req.organization[0] : req.organization;

  return (
    <AdminEmailActionClient
      locale={locale}
      token={rawToken}
      intendedAction={tokenRow.action === "REJECT" ? "REJECT" : intendedAction}
      request={{
        id: req.id,
        purpose: req.purpose,
        plan_code: req.plan_code,
        expected_amount: Number(req.expected_amount),
        currency: req.currency,
        sender_name: req.sender_name,
        transaction_reference: req.transaction_reference,
        transfer_date: req.transfer_date,
        created_at: req.created_at,
        status: req.status,
        duplicate_evidence_warning: Boolean(req.duplicate_evidence_warning),
        duplicate_reference_warning: Boolean(req.duplicate_reference_warning),
        target_name: orgObj?.name || appObj?.business_name || req.id.slice(0, 8),
        target_owner: appObj?.owner_name || req.sender_name,
        target_email: appObj?.email || "Existing merchant renewal",
      }}
    />
  );
}
