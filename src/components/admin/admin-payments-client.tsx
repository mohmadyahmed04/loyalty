"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  MessageSquareWarning,
  XCircle,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { adminReviewPaymentRequestAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTime, formatShortDate } from "@/lib/utils";

export interface PaymentRequestQueueRow {
  id: string;
  purpose: string;
  plan_code: string;
  expected_amount: number;
  currency: string;
  payment_method: string;
  sender_name: string;
  transaction_reference: string;
  transaction_reference_normalized: string;
  transfer_date: string;
  evidence_mime_type: string | null;
  status: string;
  rejection_reason: string | null;
  correction_note: string | null;
  duplicate_evidence_warning: boolean;
  duplicate_reference_warning: boolean;
  whatsapp_delivery_status: string | null;
  verified_bank_transaction_id: string | null;
  created_at: string;
  target_name: string;
  target_email: string;
}

export interface ConfirmedPaymentRow {
  id: string;
  amount: number;
  currency: string;
  payment_method: string;
  transaction_reference_normalized: string;
  transfer_date: string;
  paid_at: string;
  organization_name: string | null;
}

export function AdminPaymentsClient({
  locale,
  requests,
  confirmedPayments,
}: {
  locale: AppLocale;
  requests: PaymentRequestQueueRow[];
  confirmedPayments: ConfirmedPaymentRow[];
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [reasons, setReasons] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [issuedInviteUrl, setIssuedInviteUrl] = React.useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = React.useState(false);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [previewMime, setPreviewMime] = React.useState<string | null>(null);

  async function viewEvidence(req: PaymentRequestQueueRow) {
    setBusyId(req.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/payment-evidence/view?paymentRequestId=${encodeURIComponent(req.id)}`,
      );
      const data = await res.json();
      if (!res.ok || !data.signedUrl) {
        setError(data.error || "Could not load private evidence URL.");
        return;
      }
      setPreviewUrl(data.signedUrl);
      setPreviewMime(req.evidence_mime_type);
    } finally {
      setBusyId(null);
    }
  }

  async function review(
    reqId: string,
    decision: "APPROVE" | "REJECT" | "REQUEST_CORRECTION",
  ) {
    const reasonText = (reasons[reqId] || "").trim();
    if (decision !== "APPROVE" && reasonText.length < 3) {
      setError(
        isAr
          ? "يرجى كتابة سبب واضح عند الرفض أو طلب التصحيح."
          : "Enter a clear reason before rejecting or requesting correction.",
      );
      return;
    }

    setBusyId(reqId);
    setError(null);
    setIssuedInviteUrl(null);
    const res = await adminReviewPaymentRequestAction({
      paymentRequestId: reqId,
      decision,
      reason: reasonText,
    });
    setBusyId(null);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    if (res.invitationUrl) {
      setIssuedInviteUrl(res.invitationUrl);
    }
    router.refresh();
  }

  async function copyInvite() {
    if (!issuedInviteUrl) return;
    await navigator.clipboard.writeText(issuedInviteUrl);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "مراجعة مدفوعات InstaPay" : "Manual Payment Verification Queue"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "افحص الإيصالات الخاصة، وطابق رقم المرجع مع كشف البنك الفعلي، ثم اعتمد التفعيل أو ارفضه."
            : "Inspect private signed screenshots, match bank transaction references against received funds, and approve or reject cleanly."}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {issuedInviteUrl && (
        <Card className="p-4 border-emerald-200 bg-emerald-50 space-y-2">
          <p className="text-xs font-bold text-emerald-950">
            {isAr
              ? "تم اعتماد الدفع وإنشاء رابط دعوة التاجر (يُستخدم لمرة واحدة ومربوط بالبريد المعتمد):"
              : "Payment approved! Single-use merchant invitation link issued (send to the approved merchant):"}
          </p>
          <div className="flex items-center gap-2">
            <Input value={issuedInviteUrl} readOnly dir="ltr" className="font-mono text-xs bg-white" />
            <Button type="button" size="sm" variant="primary" onClick={copyInvite}>
              {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </Button>
          </div>
        </Card>
      )}

      {previewUrl && (
        <Card className="p-4 space-y-3 border-indigo-200">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-700">
              {isAr ? "معاينة إثبات الدفع (رابط مؤقت آمن)" : "Private Payment Evidence Preview (180s signed URL)"}
            </p>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPreviewUrl(null)}>
              {isAr ? "إغلاق" : "Close"}
            </Button>
          </div>
          {previewMime === "application/pdf" ? (
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-indigo-600 underline"
            >
              {isAr ? "فتح ملف PDF في نافذة جديدة" : "Open signed PDF receipt"}
            </a>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="InstaPay evidence"
              className="max-h-96 rounded-xl border border-zinc-200 object-contain"
            />
          )}
        </Card>
      )}

      <div className="space-y-3">
        {requests.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            {isAr ? "لا توجد طلبات دفع حتى الآن." : "No payment requests submitted yet."}
          </Card>
        ) : (
          requests.map((req) => (
            <Card key={req.id} className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{req.target_name}</span>
                    <Badge
                      variant={
                        req.status === "APPROVED"
                          ? "success"
                          : req.status === "REJECTED"
                            ? "danger"
                            : req.status === "CORRECTION_REQUIRED"
                              ? "indigo"
                              : "neutral"
                      }
                    >
                      {req.status}
                    </Badge>
                    <Badge variant="neutral">{req.purpose}</Badge>
                    {req.whatsapp_delivery_status && (
                      <Badge variant="indigo">WA: {req.whatsapp_delivery_status}</Badge>
                    )}
                    {req.duplicate_evidence_warning && (
                      <Badge variant="danger">
                        {isAr ? "تحذير: إيصال مكرر (SHA-256)" : "Warning: Duplicate Receipt Hash"}
                      </Badge>
                    )}
                    {req.duplicate_reference_warning && (
                      <Badge variant="danger">
                        {isAr ? "تحذير: مرجع بنكي مكرر" : "Warning: Duplicate Bank Ref"}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {req.target_email} • {req.plan_code} • {req.expected_amount} {req.currency}
                  </p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => viewEvidence(req)}
                  disabled={busyId === req.id}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{isAr ? "عرض الإيصال" : "View Screenshot"}</span>
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-xs">
                <div>
                  <p className="text-slate-500">{isAr ? "المرسل" : "Sender Name"}</p>
                  <p className="font-semibold text-slate-900">{req.sender_name}</p>
                </div>
                <div>
                  <p className="text-slate-500">{isAr ? "رقم المرجع البنكي" : "Bank Reference"}</p>
                  <p className="font-mono font-bold text-slate-900" dir="ltr">
                    {req.transaction_reference}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">{isAr ? "تاريخ التحويل" : "Transfer Date"}</p>
                  <p className="font-medium text-slate-800">{formatShortDate(req.transfer_date, locale)}</p>
                </div>
                <div>
                  <p className="text-slate-500">{isAr ? "وقت التقديم" : "Submitted"}</p>
                  <p className="font-medium text-slate-800">{formatDateTime(req.created_at, locale)}</p>
                </div>
              </div>

              {req.status !== "APPROVED" && req.status !== "REJECTED" && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <Input
                    value={reasons[req.id] || ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [req.id]: e.target.value }))}
                    placeholder={
                      isAr
                        ? "ملاحظة / سبب الرفض أو طلب التصحيح (مطلوب عند الرفض)"
                        : "Rejection reason or correction note (required for reject/correction)"
                    }
                    className="flex-1"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={busyId === req.id}
                      onClick={() => review(req.id, "APPROVE")}
                    >
                      {busyId === req.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>{isAr ? "تأكيد الدفع" : "Approve"}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === req.id}
                      onClick={() => review(req.id, "REQUEST_CORRECTION")}
                    >
                      <MessageSquareWarning className="h-3.5 w-3.5" />
                      <span>{isAr ? "طلب تصحيح" : "Request Correction"}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={busyId === req.id}
                      onClick={() => review(req.id, "REJECT")}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>{isAr ? "رفض" : "Reject"}</span>
                    </Button>
                  </div>
                </div>
              )}

              {(req.rejection_reason || req.correction_note) && (
                <p className="text-xs text-slate-600">
                  {req.rejection_reason || req.correction_note}
                </p>
              )}
            </Card>
          ))
        )}
      </div>

      {/* Confirmed Immutable Payments */}
      <div className="space-y-3 pt-4">
        <h2 className="text-base font-bold text-slate-900">
          {isAr ? "سجل المدفوعات المؤكدة" : "Confirmed Payments Ledger"}
        </h2>
        <Card className="overflow-x-auto">
          {confirmedPayments.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {isAr ? "لا توجد مدفوعات مؤكدة بعد." : "No confirmed payments yet."}
            </div>
          ) : (
            <table className="w-full text-start text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">{isAr ? "المتجر / الطلب" : "Merchant"}</th>
                  <th className="px-4 py-3 text-start">{isAr ? "المبلغ" : "Amount"}</th>
                  <th className="px-4 py-3 text-start">{isAr ? "رقم المرجع" : "Reference"}</th>
                  <th className="px-4 py-3 text-start">{isAr ? "تاريخ التحويل" : "Transfer Date"}</th>
                  <th className="px-4 py-3 text-start">{isAr ? "تاريخ التأكيد" : "Verified At"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {confirmedPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {p.organization_name || "Pending Activation"}
                    </td>
                    <td className="px-4 py-3 font-semibold text-emerald-700">
                      {p.amount} {p.currency}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs" dir="ltr">
                      {p.transaction_reference_normalized}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatShortDate(p.transfer_date, locale)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDateTime(p.paid_at, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
