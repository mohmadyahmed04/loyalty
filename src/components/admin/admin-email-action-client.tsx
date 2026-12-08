"use client";

import * as React from "react";
import Link from "next/link";
import { Check, CheckCircle2, Copy, Eye, Loader2, ShieldAlert, XCircle } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { adminConfirmEmailTokenAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatDateTime, formatShortDate } from "@/lib/utils";

export function AdminEmailActionClient({
  locale,
  token,
  intendedAction,
  request,
}: {
  locale: AppLocale;
  token: string;
  intendedAction: "APPROVE" | "REJECT";
  request: {
    id: string;
    purpose: string;
    plan_code: string;
    expected_amount: number;
    currency: string;
    sender_name: string;
    transaction_reference: string;
    transfer_date: string;
    created_at: string;
    status: string;
    duplicate_evidence_warning: boolean;
    duplicate_reference_warning: boolean;
    target_name: string;
    target_owner: string;
    target_email: string;
  };
}) {
  const isAr = locale === "ar";
  const [action, setAction] = React.useState<"APPROVE" | "REJECT">(intendedAction);
  const [verifiedBankTxId, setVerifiedBankTxId] = React.useState(request.transaction_reference);
  const [reason, setReason] = React.useState("");
  const [confirmed, setConfirmed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [doneResult, setDoneResult] = React.useState<{
    decision: "APPROVE" | "REJECT";
    invitationUrl?: string | null;
    emailSent?: boolean;
  } | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  async function loadScreenshot() {
    setError(null);
    const res = await fetch(
      `/api/payment-evidence/view?paymentRequestId=${encodeURIComponent(request.id)}`,
    );
    const data = await res.json();
    if (!res.ok || !data.signedUrl) {
      setError(data.error || "Could not load payment screenshot.");
      return;
    }
    setPreviewUrl(data.signedUrl);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (action === "APPROVE" && !confirmed) {
      setError(
        isAr
          ? "يرجى تأكيد أنك تحققت من وصول المبلغ فعلياً قبل التفعيل."
          : "Confirm that you independently verified the InstaPay transfer before approving.",
      );
      return;
    }
    if (action === "REJECT" && reason.trim().length < 3) {
      setError(isAr ? "يرجى كتابة سبب الرفض." : "Please provide a clear rejection reason.");
      return;
    }

    setBusy(true);
    const res = await adminConfirmEmailTokenAction({
      token,
      decision: action,
      verifiedBankTxId: verifiedBankTxId.trim(),
      reason: reason.trim(),
    });
    setBusy(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setDoneResult({
      decision: action,
      invitationUrl: res.invitationUrl ?? null,
      emailSent: res.merchantEmailSent,
    });
  }

  async function copyInvite() {
    if (!doneResult?.invitationUrl) return;
    await navigator.clipboard.writeText(doneResult.invitationUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {isAr ? "تأكيد قرار الدفع من البريد الإلكتروني" : "Confirm Payment Decision"}
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          {isAr
            ? "هذه الصفحة محمية بتسجيل دخول مدير المنصة وتستخدم رمزاً صالحاً لمرة واحدة."
            : "Protected by Super Admin authentication and single-use action tokens."}
        </p>
      </div>

      {doneResult ? (
        <Card className="p-6 space-y-4 border-emerald-200 bg-emerald-50/70">
          <div className="flex items-center gap-2 text-emerald-900 font-bold">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <span>
              {doneResult.decision === "APPROVE"
                ? isAr
                  ? "تم اعتماد الدفع بنجاح وتشغيل التفعيل التلقائي!"
                  : "Payment approved and automated onboarding triggered!"
                : isAr
                  ? "تم رفض طلب الدفع وإخطار التاجر."
                  : "Payment rejected and merchant notified."}
            </span>
          </div>

          {doneResult.emailSent && (
            <p className="text-xs text-emerald-800">
              {isAr
                ? "تم إرسال البريد الإلكتروني للتاجر تلقائياً عبر Resend."
                : "Automated email notification sent to the merchant via Resend."}
            </p>
          )}

          {doneResult.invitationUrl && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">
                {isAr ? "رابط تفعيل التاجر (يُستخدم لمرة واحدة):" : "Single-use Merchant Invite URL:"}
              </p>
              <div className="flex items-center gap-2">
                <Input value={doneResult.invitationUrl} readOnly dir="ltr" className="bg-white font-mono text-xs" />
                <Button type="button" size="sm" variant="primary" onClick={copyInvite}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </div>
          )}

          <div>
            <Link
              href="/admin/payments"
              className="inline-flex items-center rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {isAr ? "الذهاب إلى سجل المدفوعات" : "Open Payments Queue"}
            </Link>
          </div>
        </Card>
      ) : (
        <Card className="p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">{request.target_name}</h2>
                <Badge variant="neutral">{request.status}</Badge>
                {request.duplicate_evidence_warning && (
                  <Badge variant="danger">
                    <ShieldAlert className="h-3 w-3 me-1 inline" />
                    {isAr ? "إيصال مكرر" : "Duplicate Receipt"}
                  </Badge>
                )}
                {request.duplicate_reference_warning && (
                  <Badge variant="danger">
                    {isAr ? "مرجع مكرر" : "Duplicate Bank Ref"}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {request.target_owner} • {request.target_email} • {request.expected_amount}{" "}
                {request.currency}
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={loadScreenshot}>
              <Eye className="h-3.5 w-3.5" />
              <span>{isAr ? "عرض الإيصال" : "View Receipt"}</span>
            </Button>
          </div>

          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="InstaPay evidence"
              className="max-h-80 rounded-xl border border-zinc-200 object-contain"
            />
          )}

          <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs">
            <div>
              <p className="text-slate-500">{isAr ? "المرسل" : "Sender"}</p>
              <p className="font-semibold">{request.sender_name}</p>
            </div>
            <div>
              <p className="text-slate-500">{isAr ? "المرجع المرسل" : "Submitted Ref"}</p>
              <p className="font-mono font-bold" dir="ltr">
                {request.transaction_reference}
              </p>
            </div>
            <div>
              <p className="text-slate-500">{isAr ? "تاريخ التحويل" : "Transfer Date"}</p>
              <p>{formatShortDate(request.transfer_date, locale)}</p>
            </div>
            <div>
              <p className="text-slate-500">{isAr ? "وقت التقديم" : "Submitted At"}</p>
              <p>{formatDateTime(request.created_at, locale)}</p>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAction("APPROVE")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  action === "APPROVE"
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-zinc-200 bg-white text-slate-700"
                }`}
              >
                {isAr ? "✅ قبول وتفعيل" : "Confirm Payment"}
              </button>
              <button
                type="button"
                onClick={() => setAction("REJECT")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  action === "REJECT"
                    ? "border-rose-600 bg-rose-600 text-white"
                    : "border-zinc-200 bg-white text-slate-700"
                }`}
              >
                {isAr ? "❌ رفض الدفع" : "Reject Payment"}
              </button>
            </div>

            {action === "APPROVE" ? (
              <>
                <div className="space-y-1.5">
                  <Label>{isAr ? "رقم المرجع البنكي المؤكد" : "Verified Bank Transaction ID"}</Label>
                  <Input
                    value={verifiedBankTxId}
                    onChange={(e) => setVerifiedBankTxId(e.target.value)}
                    dir="ltr"
                    className="font-mono text-xs"
                    required
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300 text-emerald-600"
                  />
                  <span>
                    {isAr
                      ? "أؤكد أنني تحققت من وصول المبلغ فعلياً في حسابي البنكي / InstaPay."
                      : "I confirm that I independently verified receipt of funds."}
                  </span>
                </label>
              </>
            ) : (
              <div className="space-y-1.5">
                <Label>{isAr ? "سبب الرفض (يُرسل للتاجر)" : "Rejection Reason"}</Label>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={isAr ? "لم يصل التحويل أو المرجع غير مطابق" : "Transfer not found"}
                  required
                />
              </div>
            )}

            <Button
              type="submit"
              variant={action === "APPROVE" ? "primary" : "destructive"}
              className="w-full"
              disabled={busy}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : action === "APPROVE" ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <XCircle className="h-4 w-4" />
              )}
              <span>
                {action === "APPROVE"
                  ? isAr
                    ? "تأكيد الدفع وإرسال التفعيل تلقائياً"
                    : "Confirm Payment & Auto-Provision"
                  : isAr
                    ? "تأكيد رفض الدفع"
                    : "Confirm Rejection"}
              </span>
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
