import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  AdminPaymentsClient,
  type ConfirmedPaymentRow,
  type PaymentRequestQueueRow,
} from "@/components/admin/admin-payments-client";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ requestId?: string }>;
}) {
  const [, locale, params] = await Promise.all([
    requirePlatformAdmin(),
    getRequestLocale(),
    searchParams,
  ]);
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();

  const [{ data: reqRows }, { data: payRows }, { data: jobRows }, { data: logRows }, { data: invRows }] =
    await Promise.all([
      supabase
        .from("payment_requests")
        .select(
          "id, purpose, plan_code, expected_amount, currency, payment_method, sender_name, transaction_reference, transaction_reference_normalized, transfer_date, evidence_mime_type, status, rejection_reason, correction_note, duplicate_evidence_warning, duplicate_reference_warning, verified_bank_transaction_id, created_at, application:merchant_applications(business_name, owner_name, email, phone_masked), organization:organizations(name)",
        )
        .order("created_at", { ascending: false })
        .limit(150),
      supabase
        .from("payments")
        .select(
          "id, amount, currency, payment_method, transaction_reference_normalized, verified_bank_transaction_id, transfer_date, paid_at, organization:organizations(name)",
        )
        .order("paid_at", { ascending: false })
        .limit(150),
      admin
        .from("notification_jobs")
        .select("payment_request_id, job_type, status, attempts, last_error")
        .in("job_type", ["EMAIL_PAYMENT_APPROVAL", "MERCHANT_INVITE"])
        .order("created_at", { ascending: false })
        .limit(200),
      admin
        .from("notification_logs")
        .select("payment_request_id, channel, status, external_message_id, error_message, created_at")
        .eq("channel", "EMAIL")
        .order("created_at", { ascending: false })
        .limit(200),
      admin
        .from("merchant_invitations")
        .select("payment_id, status")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

  const jobByReq = new Map<
    string,
    { status: string; attempts: number; last_error: string | null }
  >();
  for (const j of jobRows || []) {
    if (j.payment_request_id && !jobByReq.has(j.payment_request_id)) {
      jobByReq.set(j.payment_request_id, {
        status: j.status,
        attempts: j.attempts,
        last_error: j.last_error,
      });
    }
  }

  const logByReq = new Map<
    string,
    { status: string; external_message_id: string | null; error_message: string | null }
  >();
  for (const l of logRows || []) {
    if (l.payment_request_id && !logByReq.has(l.payment_request_id)) {
      logByReq.set(l.payment_request_id, {
        status: l.status,
        external_message_id: l.external_message_id,
        error_message: l.error_message,
      });
    }
  }

  const invByPayment = new Map<string, string>();
  for (const inv of invRows || []) {
    if (inv.payment_id && !invByPayment.has(inv.payment_id)) {
      invByPayment.set(inv.payment_id, inv.status);
    }
  }

  const requests: PaymentRequestQueueRow[] = (reqRows || []).map((r) => {
    const appObj = Array.isArray(r.application) ? r.application[0] : r.application;
    const orgObj = Array.isArray(r.organization) ? r.organization[0] : r.organization;
    const job = jobByReq.get(r.id);
    const log = logByReq.get(r.id);
    return {
      id: r.id,
      purpose: r.purpose,
      plan_code: r.plan_code,
      expected_amount: Number(r.expected_amount),
      currency: r.currency,
      payment_method: r.payment_method,
      sender_name: r.sender_name,
      transaction_reference: r.transaction_reference,
      transaction_reference_normalized: r.transaction_reference_normalized,
      transfer_date: r.transfer_date,
      evidence_mime_type: r.evidence_mime_type,
      status: r.status,
      rejection_reason: r.rejection_reason,
      correction_note: r.correction_note,
      duplicate_evidence_warning: Boolean(r.duplicate_evidence_warning),
      duplicate_reference_warning: Boolean(r.duplicate_reference_warning),
      verified_bank_transaction_id: r.verified_bank_transaction_id ?? null,
      email_status: log?.status || job?.status || "PENDING",
      email_message_id: log?.external_message_id ?? null,
      email_error: log?.error_message || job?.last_error || null,
      invitation_status: invByPayment.get(r.id) ?? null,
      created_at: r.created_at,
      target_name: orgObj?.name || appObj?.business_name || r.id.slice(0, 8),
      target_owner: appObj?.owner_name || r.sender_name,
      target_email: appObj?.email || "Existing merchant renewal",
      target_phone: appObj?.phone_masked || null,
    };
  });

  const selectedRequestId = params.requestId?.trim() || null;
  if (selectedRequestId) {
    requests.sort((a, b) => (a.id === selectedRequestId ? -1 : b.id === selectedRequestId ? 1 : 0));
  }

  const confirmedPayments: ConfirmedPaymentRow[] = (payRows || []).map((p) => {
    const orgObj = Array.isArray(p.organization) ? p.organization[0] : p.organization;
    return {
      id: p.id,
      amount: Number(p.amount),
      currency: p.currency,
      payment_method: p.payment_method,
      transaction_reference_normalized:
        p.verified_bank_transaction_id || p.transaction_reference_normalized,
      transfer_date: p.transfer_date,
      paid_at: p.paid_at,
      organization_name: orgObj?.name ?? null,
    };
  });

  return (
    <AdminPaymentsClient
      locale={locale}
      requests={requests}
      confirmedPayments={confirmedPayments}
      selectedRequestId={selectedRequestId}
    />
  );
}
