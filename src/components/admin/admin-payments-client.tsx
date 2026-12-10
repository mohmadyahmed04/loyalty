"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Loader2,
  Mail,
  MessageSquareWarning,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  adminDeletePaymentAction,
  adminDeletePaymentRequestAction,
  adminResendMerchantActivationEmailAction,
  adminRetryEmailNotificationAction,
  adminReviewPaymentRequestAction,
} from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/primitives";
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
  verified_bank_transaction_id: string | null;
  email_status: string;
  email_message_id: string | null;
  email_error: string | null;
  invitation_status?: string | null;
  created_at: string;
  target_name: string;
  target_owner: string;
  target_email: string;
  target_phone: string | null;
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
  selectedRequestId,
}: {
  locale: AppLocale;
  requests: PaymentRequestQueueRow[];
  confirmedPayments: ConfirmedPaymentRow[];
  selectedRequestId?: string | null;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [retryingId, setRetryingId] = React.useState<string | null>(null);
  const [reasons, setReasons] = React.useState<Record<string, string>>({});
  const [verifiedTxIds, setVerifiedTxIds] = React.useState<Record<string, string>>({});
  const [confirmChecks, setConfirmChecks] = React.useState<Record<string, boolean>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [issuedInviteUrl, setIssuedInviteUrl] = React.useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = React.useState(false);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [previewMime, setPreviewMime] = React.useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = React.useState<string>("");
  const [previewImgError, setPreviewImgError] = React.useState(false);

  async function viewEvidence(req: PaymentRequestQueueRow) {
    setBusyId(req.id);
    setError(null);
    setPreviewImgError(false);
    try {
      const streamUrl = `/api/payment-evidence/view?paymentRequestId=${encodeURIComponent(req.id)}&raw=1&v=${Date.now()}`;
      setPreviewTitle(`${req.target_name} — ${req.transaction_reference}`);
      setPreviewMime(req.evidence_mime_type);
      setPreviewUrl(streamUrl);
    } finally {
      setBusyId(null);
    }
  }

  async function review(
    reqId: string,
    decision: "APPROVE" | "REJECT" | "REVIEW_LATER" | "REQUEST_CORRECTION",
  ) {
    const reasonText = (reasons[reqId] || "").trim();
    if (decision === "APPROVE" && !confirmChecks[reqId]) {
      setError(
        isAr
          ? "يرجى تأكيد أنك تحققت بنفسك من وصول المبلغ في حسابك البنكي / إنستاباي أولاً."
          : "Confirm that you independently verified the funds in your bank / InstaPay account first.",
      );
      return;
    }
    if ((decision === "REJECT" || decision === "REQUEST_CORRECTION") && reasonText.length < 3) {
      setError(
        isAr
          ? "يرجى كتابة سبب واضح عند الرفض أو طلب التصحيح."
          : "Enter a clear reason before rejecting or requesting correction.",
      );
      return;
    }

    setBusyId(reqId);
    setError(null);
    setNotice(null);
    setIssuedInviteUrl(null);
    const res = await adminReviewPaymentRequestAction({
      paymentRequestId: reqId,
      decision,
      reason: reasonText,
      verifiedBankTxId: (verifiedTxIds[reqId] || "").trim(),
    });
    setBusyId(null);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    if (decision === "REVIEW_LATER") {
      setNotice(isAr ? "تم الإبقاء على الطلب للمراجعة لاحقاً." : "Marked for review later.");
    }
    if (res.invitationUrl) {
      setIssuedInviteUrl(res.invitationUrl);
    }
    router.refresh();
  }

  async function retryEmail(reqId: string) {
    setRetryingId(reqId);
    setError(null);
    setNotice(null);
    const res = await adminRetryEmailNotificationAction(reqId);
    setRetryingId(null);
    if (!res.delivered) {
      setError(res.error || (isAr ? "تعذر إعادة إرسال البريد الإلكتروني." : "Email retry failed."));
    } else {
      setNotice(isAr ? "تم إرسال إشعار البريد بنجاح." : "Notification email dispatched.");
    }
    router.refresh();
  }

  async function handleDeleteRequest(reqId: string) {
    if (
      !window.confirm(
        isAr ? "هل تريد حذف طلب الدفع هذا نهائياً؟" : "Permanently delete this payment request?",
      )
    ) {
      return;
    }
    setBusyId(reqId);
    setError(null);
    setNotice(null);
    const res = await adminDeletePaymentRequestAction(reqId);
    setBusyId(null);
    if (!res.ok) setError(res.error);
    else setNotice(isAr ? "تم حذف طلب الدفع." : "Payment request deleted.");
    router.refresh();
  }

  async function handleDeletePayment(paymentId: string) {
    if (
      !window.confirm(
        isAr
          ? "هل تريد حذف هذه الدفعة المؤكدة من سجل الإيرادات نهائياً؟"
          : "Permanently delete this confirmed payment from revenue?",
      )
    ) {
      return;
    }
    setBusyId(paymentId);
    setError(null);
    setNotice(null);
    const res = await adminDeletePaymentAction(paymentId);
    setBusyId(null);
    if (!res.ok) setError(res.error);
    else setNotice(isAr ? "تم حذف الدفعة من السجل." : "Confirmed payment deleted.");
    router.refresh();
  }

  async function resendActivation(reqId: string) {
    setRetryingId(reqId);
    setError(null);
    setNotice(null);
    const res = await adminResendMerchantActivationEmailAction(reqId);
    setRetryingId(null);
    if (!res.ok) {
      setError(res.error || (isAr ? "تعذر إعادة إرسال رابط التفعيل." : "Failed to resend activation email."));
      return;
    }
    if (res.invitationUrl) {
      setIssuedInviteUrl(res.invitationUrl);
    }
    if (res.delivered) {
      setNotice(
        isAr
          ? "تم إرسال بريد تفعيل حساب التاجر بنجاح عبر SMTP."
          : "Merchant activation email dispatched via SMTP.",
      );
    } else {
      setError(
        res.error ||
          (isAr
            ? "تم تحديث رابط التفعيل لكن تعذر إرسال البريد. انسخ الرابط أدناه."
            : "Activation link refreshed, but SMTP delivery failed. Copy the fallback link above."),
      );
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
      {notice && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs font-medium text-indigo-800">
          {notice}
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

      <Dialog
        open={Boolean(previewUrl)}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewUrl(null);
            setPreviewImgError(false);
          }
        }}
      >
        <DialogContent className="max-w-2xl space-y-4">
          <DialogTitle className="text-base font-bold text-[#142431]">
            {isAr ? "معاينة إيصال التحويل" : "Payment Receipt Preview"}
            {previewTitle ? ` — ${previewTitle}` : ""}
          </DialogTitle>

          {previewUrl &&
            (previewMime === "application/pdf" ? (
              <div className="space-y-3">
                <iframe
                  src={previewUrl}
                  title="PDF Receipt"
                  className="h-[70vh] w-full rounded-xl border border-[#E2E8F0]"
                />
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-xs font-semibold text-[#123E5C] underline"
                >
                  {isAr ? "فتح ملف PDF في نافذة جديدة" : "Open PDF in new tab"}
                </a>
              </div>
            ) : previewImgError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-[#DC3545] space-y-2">
                <p>
                  {isAr
                    ? "تعذر عرض الصورة مباشرة. يمكنك فتحها في نافذة جديدة:"
                    : "Could not render image inline. Open in a new tab:"}
                </p>
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block font-semibold underline"
                >
                  {isAr ? "فتح الإيصال في نافذة جديدة" : "Open receipt"}
                </a>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="InstaPay evidence"
                  onError={() => setPreviewImgError(true)}
                  className="max-h-[70vh] w-auto rounded-xl border border-[#E2E8F0] object-contain bg-[#F8F9FB]"
                />
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-[#123E5C] underline"
                >
                  {isAr ? "فتح الصورة بالحجم الكامل" : "Open full image in new tab"}
                </a>
              </div>
            ))}
        </DialogContent>
      </Dialog>

      <div className="space-y-3">
        {requests.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            {isAr ? "لا توجد طلبات دفع حتى الآن." : "No payment requests submitted yet."}
          </Card>
        ) : (
          requests.map((req) => (
            <Card
              key={req.id}
              className={`p-5 space-y-4 ${
                selectedRequestId === req.id ? "ring-2 ring-indigo-600 border-indigo-400" : ""
              }`}
            >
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
                    <Badge
                      variant={
                        req.email_status === "SENT" || req.email_status === "SUCCEEDED"
                          ? "success"
                          : req.email_status === "FAILED" || req.email_status === "DEAD_LETTER"
                            ? "danger"
                            : "indigo"
                      }
                    >
                      <Mail className="h-3 w-3 me-1 inline" />
                      Email: {req.email_status}
                    </Badge>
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
                    {req.target_owner} • {req.target_email}
                    {req.target_phone ? ` • ${req.target_phone}` : ""} • {req.plan_code} •{" "}
                    {req.expected_amount} {req.currency}
                  </p>
                  {req.email_error && (
                    <p className="text-[11px] text-rose-600 mt-1">
                      {isAr ? "خطأ إرسال البريد: " : "Email error: "}
                      {req.email_error}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {req.status === "APPROVED" &&
                    req.purpose === "INITIAL_SUBSCRIPTION" &&
                    req.invitation_status !== "ACCEPTED" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => resendActivation(req.id)}
                        disabled={retryingId === req.id}
                      >
                        {retryingId === req.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Mail className="h-3.5 w-3.5" />
                        )}
                        <span>{isAr ? "إعادة إرسال رابط التفعيل" : "Resend Activation Email"}</span>
                      </Button>
                    )}
                  {req.status !== "APPROVED" && req.status !== "REJECTED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => retryEmail(req.id)}
                      disabled={retryingId === req.id}
                    >
                      {retryingId === req.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      <span>{isAr ? "إعادة إرسال الإشعار" : "Retry Email"}</span>
                    </Button>
                  )}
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
                <div className="space-y-3 pt-1 border-t border-zinc-100">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input
                      value={verifiedTxIds[req.id] ?? req.transaction_reference}
                      onChange={(e) =>
                        setVerifiedTxIds((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder={
                        isAr
                          ? "رقم المرجع البنكي المؤكد من كشف الحساب"
                          : "Independently verified bank transaction ID"
                      }
                      dir="ltr"
                      className="font-mono text-xs"
                    />
                    <Input
                      value={reasons[req.id] || ""}
                      onChange={(e) => setReasons((prev) => ({ ...prev, [req.id]: e.target.value }))}
                      placeholder={
                        isAr
                          ? "ملاحظة / سبب الرفض (مطلوب عند الرفض)"
                          : "Review note or rejection reason (required for reject)"
                      }
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(confirmChecks[req.id])}
                      onChange={(e) =>
                        setConfirmChecks((prev) => ({ ...prev, [req.id]: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-zinc-300 text-indigo-600"
                    />
                    <span>
                      {isAr
                        ? "أؤكد أنني تحققت من وصول المبلغ فعلياً في تطبيق البنك / InstaPay."
                        : "I confirm that I independently verified receipt of funds in InstaPay / bank history."}
                    </span>
                  </label>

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
                      <span>{isAr ? "تأكيد الدفع" : "Confirm Payment"}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === req.id}
                      onClick={() => review(req.id, "REVIEW_LATER")}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>{isAr ? "مراجعة لاحقاً" : "Review Later"}</span>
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
                      <span>{isAr ? "رفض" : "Reject Payment"}</span>
                    </Button>
                  </div>
                </div>
              )}

              {(req.rejection_reason || req.correction_note) && (
                <p className="text-xs text-slate-600">
                  {req.rejection_reason || req.correction_note}
                </p>
              )}

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  disabled={busyId === req.id}
                  onClick={() => handleDeleteRequest(req.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isAr ? "حذف الطلب" : "Delete Request"}</span>
                </Button>
              </div>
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
                  <th className="px-4 py-3 text-end">{isAr ? "إجراء" : "Action"}</th>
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
                    <td className="px-4 py-3 text-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        disabled={busyId === p.id}
                        onClick={() => handleDeletePayment(p.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{isAr ? "حذف" : "Delete"}</span>
                      </Button>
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
