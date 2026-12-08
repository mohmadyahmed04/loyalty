"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  Upload,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { trackFunnelClient } from "@/lib/analytics/funnel-client";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export interface InstapayRecipientInfo {
  payment_method?: string;
  transfer_type?: string;
  recipient_phone?: string | null;
  recipient_ipa?: string | null;
  ipa_enabled?: boolean;
  recipient_name?: string | null;
  wallet_phone?: string | null;
  bank_name?: string;
  instructions_en?: string;
  instructions_ar?: string;
}

const DEFAULT_AR_INSTRUCTIONS =
  "افتح تطبيق إنستاباي، اختر إرسال نقود، ثم اختر التحويل إلى رقم موبايل مرتبط بإنستاباي. أدخل الرقم 01122380962، وتأكد من اسم المستلم الصحيح قبل تحويل مبلغ 300 جنيه، ثم ارفع صورة إيصال التحويل.";
const DEFAULT_EN_INSTRUCTIONS =
  "Open the InstaPay app, choose Send Money, and select Transfer to a Mobile Number linked to InstaPay. Enter 01122380962, verify the recipient name before transferring 300 EGP, then upload your transfer receipt screenshot.";

export interface ApplicationStatusBundle {
  application: {
    id: string;
    owner_name: string;
    business_name: string;
    business_category: string;
    email: string;
    phone_masked: string;
    status: string;
    rejection_reason: string | null;
    created_at: string;
  };
  plan: {
    id: string;
    code: string;
    name: string;
    name_ar: string;
    price_egp: number;
    currency: string;
    billing_period_months: number;
    max_loyalty_programs: number;
  };
  latest_payment_request: {
    id: string;
    status: string;
    expected_amount: number;
    currency: string;
    sender_name: string;
    transaction_reference: string;
    transfer_date: string;
    rejection_reason: string | null;
    correction_note: string | null;
    created_at: string;
  } | null;
  instapay_config: InstapayRecipientInfo;
}

export function ApplicationPaymentClient({
  locale,
  bundle,
  accessKey,
}: {
  locale: AppLocale;
  bundle: ApplicationStatusBundle;
  accessKey?: string;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const { application, plan, latest_payment_request, instapay_config } = bundle;

  const [senderName, setSenderName] = React.useState(
    latest_payment_request?.sender_name || application.owner_name,
  );
  const [txRef, setTxRef] = React.useState("");
  const [transferDate, setTransferDate] = React.useState(
    new Date().toISOString().slice(0, 10),
  );
  const [file, setFile] = React.useState<File | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = React.useState(false);
  const [copiedPhone, setCopiedPhone] = React.useState(false);
  const [copiedAmount, setCopiedAmount] = React.useState(false);
  const [copiedIpa, setCopiedIpa] = React.useState(false);

  React.useEffect(() => {
    trackFunnelClient("payment_instructions_viewed", {
      applicationId: application.id,
    });
  }, [application.id]);

  const recipientPhone =
    instapay_config.recipient_phone?.trim() ||
    instapay_config.wallet_phone?.trim() ||
    "01122380962";
  const amountValue = String(Number(plan.price_egp));
  const showIpa = Boolean(instapay_config.ipa_enabled && instapay_config.recipient_ipa?.trim());

  const canUpload =
    application.status === "PENDING_PAYMENT" ||
    application.status === "CORRECTION_REQUIRED" ||
    application.status === "REJECTED";

  async function copyPhone() {
    await navigator.clipboard.writeText(recipientPhone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  }

  async function copyAmount() {
    await navigator.clipboard.writeText(amountValue);
    setCopiedAmount(true);
    setTimeout(() => setCopiedAmount(false), 2000);
  }

  async function copyIpa() {
    const ipa = instapay_config.recipient_ipa?.trim();
    if (!ipa) return;
    await navigator.clipboard.writeText(ipa);
    setCopiedIpa(true);
    setTimeout(() => setCopiedIpa(false), 2000);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError(
        isAr
          ? "يرجى إرفاق صورة إيصال التحويل (PNG, JPG, WebP أو PDF)."
          : "Please attach your InstaPay transfer screenshot or PDF.",
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("purpose", "INITIAL_SUBSCRIPTION");
      fd.append("applicationId", application.id);
      fd.append("planCode", plan.code);
      fd.append("senderName", senderName);
      fd.append("transactionReference", txRef);
      fd.append("transferDate", transferDate);
      fd.append("evidenceFile", file);
      if (accessKey) {
        fd.append("accessKey", accessKey);
      }

      const res = await fetch("/api/public/payment-evidence", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(
          data.error ||
            (isAr ? "تعذر رفع إثبات الدفع." : "Could not submit payment evidence."),
        );
        return;
      }

      setSubmittedOk(true);
      router.refresh();
    } catch {
      setError(isAr ? "حدث خطأ في الاتصال." : "Network error uploading receipt.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
      <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 font-mono">#{application.id.slice(0, 8)}</p>
          <h1 className="text-2xl font-bold text-slate-900">{application.business_name}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {application.owner_name} • {application.email}
          </p>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-1.5">
          <Badge
            variant={
              application.status === "APPROVED" || application.status === "COMPLETED"
                ? "success"
                : application.status === "REJECTED"
                  ? "danger"
                  : application.status === "PAYMENT_SUBMITTED"
                    ? "indigo"
                    : "neutral"
            }
          >
            {application.status}
          </Badge>
          <p className="text-xs font-semibold text-slate-700">
            {isAr ? plan.name_ar : plan.name} — {Number(plan.price_egp)} {plan.currency}
          </p>
        </div>
      </Card>

      {(application.status === "PAYMENT_SUBMITTED" || submittedOk) && (
        <Card className="p-5 border-indigo-200 bg-indigo-50/70 flex items-start gap-3">
          <Clock className="h-5 w-5 shrink-0 text-indigo-600 mt-0.5" />
          <div className="space-y-1 text-sm text-indigo-950">
            <p className="font-bold">
              {isAr
                ? "تم استلام طلب الدفع. جاري التأكد من وصول التحويل، وسيتم إرسال رابط تفعيل حسابك بعد الموافقة."
                : "Payment request received. We are verifying your transfer and will send your activation link upon approval."}
            </p>
            <p className="text-xs text-indigo-900">
              {isAr
                ? "يتم الآن مطابقة رقم المرجع مع التحويل البنكي بواسطة مدير المنصة. بعد التأكيد سيتم إصدار رابط الدعوة المرتبط ببريدك الإلكتروني."
                : "A platform administrator will match your bank reference with received InstaPay funds. Once approved, a single-use invitation link will be issued for your email."}
            </p>
          </div>
        </Card>
      )}

      {application.status === "CORRECTION_REQUIRED" &&
      latest_payment_request?.correction_note ? (
        <Card className="p-5 border-amber-200 bg-amber-50 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
          <div className="text-xs text-amber-950 space-y-1">
            <p className="font-bold">
              {isAr ? "مطلوب تصحيح بيانات أو صورة الدفع:" : "Corrected Payment Evidence Requested:"}
            </p>
            <p>{latest_payment_request.correction_note}</p>
          </div>
        </Card>
      ) : null}

      {application.status === "REJECTED" &&
      (latest_payment_request?.rejection_reason || application.rejection_reason) ? (
        <Card className="p-5 border-rose-200 bg-rose-50 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
          <div className="text-xs text-rose-950 space-y-1">
            <p className="font-bold">{isAr ? "تم رفض الطلب السابق:" : "Previous submission rejected:"}</p>
            <p>{latest_payment_request?.rejection_reason || application.rejection_reason}</p>
          </div>
        </Card>
      ) : null}

      {application.status === "APPROVED" && (
        <Card className="p-5 border-emerald-200 bg-emerald-50 flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
          <div className="text-xs text-emerald-950 space-y-1">
            <p className="font-bold">{isAr ? "تمت الموافقة على الدفع!" : "Payment Approved!"}</p>
            <p>
              {isAr
                ? `تم تأكيد التحويل وإصدار دعوة التفعيل المرتبطة بالبريد ${application.email}. يرجى فتح رابط الدعوة لإكمال إنشاء حساب المتجر.`
                : `Your InstaPay transfer has been verified and a single-use invitation link has been issued for ${application.email}. Open your invitation link to complete merchant account setup.`}
            </p>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            {isAr ? "تعليمات الدفع عبر InstaPay" : "InstaPay Transfer Instructions"}
          </h2>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3 text-sm">
            <div>
              <p className="text-[11px] text-slate-500">
                {isAr ? "المبلغ المطلوب" : "Required Amount"}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2">
                <span className="text-base font-bold text-slate-900">
                  {Number(plan.price_egp)} {isAr ? "جنيه" : plan.currency}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={copyAmount}
                  aria-label={isAr ? "نسخ المبلغ" : "Copy amount"}
                >
                  {copiedAmount ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
            </div>

            <div>
              <p className="text-[11px] text-slate-500">
                {isAr ? "طريقة التحويل" : "Transfer Method"}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-slate-900">
                {isAr ? "رقم الموبايل عبر InstaPay" : "Mobile Phone Number via InstaPay"}
              </p>
            </div>

            <div>
              <p className="text-[11px] text-slate-500">
                {isAr ? "رقم التحويل" : "Recipient Mobile Number"}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2">
                <span className="font-mono text-sm font-bold text-slate-900" dir="ltr">
                  {recipientPhone}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={copyPhone}
                  aria-label={isAr ? "نسخ رقم التحويل" : "Copy phone number"}
                >
                  {copiedPhone ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
            </div>

            {instapay_config.recipient_name?.trim() && (
              <div>
                <p className="text-[11px] text-slate-500">
                  {isAr ? "اسم المستلم" : "Verified Recipient Name"}
                </p>
                <p className="text-xs font-semibold text-slate-900">
                  {instapay_config.recipient_name}
                </p>
              </div>
            )}

            {showIpa && (
              <div>
                <p className="text-[11px] text-slate-500">
                  {isAr ? "عنوان إنستاباي (IPA)" : "InstaPay Address (IPA)"}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2">
                  <span className="font-mono text-xs font-semibold text-slate-900" dir="ltr">
                    {instapay_config.recipient_ipa}
                  </span>
                  <Button type="button" size="sm" variant="ghost" onClick={copyIpa}>
                    {copiedIpa ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              </div>
            )}
          </div>

          <p className="text-xs text-slate-700 leading-relaxed">
            {isAr
              ? instapay_config.instructions_ar || DEFAULT_AR_INSTRUCTIONS
              : instapay_config.instructions_en || DEFAULT_EN_INSTRUCTIONS}
          </p>
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            {isAr ? "رفع إثبات التحويل" : "Submit Payment Evidence"}
          </h2>

          {!canUpload ? (
            <p className="text-xs text-slate-600">
              {isAr
                ? "تم تقديم إثبات الدفع لهذا الطلب بالفعل ولا يلزم رفع صورة إضافية حالياً."
                : "Payment evidence has already been submitted for this application."}
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="senderName">
                  {isAr ? "اسم المرسِل في InstaPay" : "Sender Name on Transfer"}
                </Label>
                <Input
                  id="senderName"
                  required
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="txRef">
                  {isAr
                    ? "رقم المرجع البنكي (Transaction Reference)"
                    : "Transaction Reference Number"}
                </Label>
                <Input
                  id="txRef"
                  required
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="e.g. 43429811203"
                  dir="ltr"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="transferDate">
                  {isAr ? "تاريخ التحويل" : "Transfer Date"}
                </Label>
                <Input
                  id="transferDate"
                  type="date"
                  required
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="evidenceFile">
                  {isAr ? "صورة الإيصال (خاصة ومشفّرة)" : "Payment Screenshot / Receipt PDF"}
                </Label>
                <input
                  id="evidenceFile"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-600 file:me-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-zinc-200"
                />
              </div>

              <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                <span>{isAr ? "إرسال إثبات الدفع للمراجعة" : "Submit Payment Evidence"}</span>
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
