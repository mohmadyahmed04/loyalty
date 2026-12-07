import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  AdminPaymentsClient,
  type ConfirmedPaymentRow,
  type PaymentRequestQueueRow,
} from "@/components/admin/admin-payments-client";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const [{ data: reqRows }, { data: payRows }] = await Promise.all([
    supabase
      .from("payment_requests")
      .select(
        "id, purpose, plan_code, expected_amount, currency, payment_method, sender_name, transaction_reference, transaction_reference_normalized, transfer_date, evidence_mime_type, status, rejection_reason, correction_note, duplicate_evidence_warning, duplicate_reference_warning, whatsapp_delivery_status, verified_bank_transaction_id, created_at, application:merchant_applications(business_name, email), organization:organizations(name)",
      )
      .order("created_at", { ascending: false })
      .limit(150),
    supabase
      .from("payments")
      .select(
        "id, amount, currency, payment_method, transaction_reference_normalized, transfer_date, paid_at, organization:organizations(name)",
      )
      .order("paid_at", { ascending: false })
      .limit(150),
  ]);

  const requests: PaymentRequestQueueRow[] = (reqRows || []).map((r) => {
    const appObj = Array.isArray(r.application) ? r.application[0] : r.application;
    const orgObj = Array.isArray(r.organization) ? r.organization[0] : r.organization;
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
      whatsapp_delivery_status: r.whatsapp_delivery_status ?? null,
      verified_bank_transaction_id: r.verified_bank_transaction_id ?? null,
      created_at: r.created_at,
      target_name: orgObj?.name || appObj?.business_name || r.id.slice(0, 8),
      target_email: appObj?.email || "Existing merchant renewal",
    };
  });

  const confirmedPayments: ConfirmedPaymentRow[] = (payRows || []).map((p) => {
    const orgObj = Array.isArray(p.organization) ? p.organization[0] : p.organization;
    return {
      id: p.id,
      amount: Number(p.amount),
      currency: p.currency,
      payment_method: p.payment_method,
      transaction_reference_normalized: p.transaction_reference_normalized,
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
    />
  );
}
