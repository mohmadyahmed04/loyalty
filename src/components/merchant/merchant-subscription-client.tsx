"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  Upload,
} from "lucide-react";
import Link from "next/link";
import type { AppLocale } from "@/config/brand";
import {
  formatLocalizedPaymentStatus,
  formatLocalizedSubscriptionEvent,
  formatLocalizedSubscriptionStatus,
} from "@/lib/loyalty/localization";
import {
  CHURN_REASON_CODES,
  CHURN_REASON_LABELS,
  computeRenewalTimeline,
  type ChurnReasonCode,
} from "@/lib/retention/renewal-engine";
import { submitOptionalMerchantChurnReasonAction } from "@/actions/renewal";
import { requestNextRenewalPlanChangeAction } from "@/actions/admin-pricing";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatDateTime, formatShortDate } from "@/lib/utils";

export function MerchantSubscriptionClient({
  locale,
  plan,
  subscription,
  operational,
  activeProgramsCount,
  instapayConfig,
  paymentRequests,
  history,
  notifications,
  valueSummary,
  availablePlans = [],
}: {
  locale: AppLocale;
  plan: {
    code: string;
    name: string;
    name_ar: string;
    price_egp: number;
    currency: string;
    billing_period_months: number;
    max_loyalty_programs: number;
  };
  subscription: {
    id: string;
    status: string;
    starts_at: string | null;
    current_period_ends_at: string | null;
    trial_ends_at: string | null;
    last_confirmed_payment_id: string | null;
  } | null;
  operational: boolean;
  activeProgramsCount: number;
  instapayConfig: {
    recipient_phone?: string | null;
    recipient_ipa?: string | null;
    ipa_enabled?: boolean;
    recipient_name?: string | null;
    wallet_phone?: string | null;
    instructions_en?: string;
    instructions_ar?: string;
  };
  paymentRequests: Array<{
    id: string;
    purpose: string;
    expected_amount: number;
    currency: string;
    transaction_reference: string;
    transfer_date: string;
    status: string;
    rejection_reason: string | null;
    correction_note: string | null;
    created_at: string;
  }>;
  history: Array<{
    id: string;
    event_type: string;
    previous_status: string | null;
    new_status: string;
    period_ends_at: string | null;
    note: string | null;
    created_at: string;
  }>;
  notifications: Array<{
    id: string;
    type: string;
    title: string;
    body: string;
    created_at: string;
  }>;
  valueSummary?: {
    confirmedVisits30d: number;
    returningCustomers: number;
    rewardsRedeemed30d: number;
  };
  availablePlans?: Array<{
    code: string;
    name: string;
    name_ar: string;
    price_egp: number;
    currency: string;
    billing_period_months: number;
  }>;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [senderName, setSenderName] = React.useState("");
  const [txRef, setTxRef] = React.useState("");
  const [transferDate, setTransferDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [file, setFile] = React.useState<File | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = React.useState(false);
  const [copiedAmount, setCopiedAmount] = React.useState(false);
  const [churnReason, setChurnReason] = React.useState<ChurnReasonCode>("PRICE");
  const [churnNotes, setChurnNotes] = React.useState("");
  const [churnSent, setChurnSent] = React.useState(false);
  const [refreshingStatus, setRefreshingStatus] = React.useState(false);
  const [changingPlanCode, setChangingPlanCode] = React.useState<string | null>(null);
  const [planChangeMsg, setPlanChangeMsg] = React.useState<string | null>(null);

  async function handleRequestPlanChange(targetCode: string) {
    setChangingPlanCode(targetCode);
    setPlanChangeMsg(null);
    setError(null);
    const res = await requestNextRenewalPlanChangeAction(targetCode);
    setChangingPlanCode(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPlanChangeMsg(
      isAr
        ? `تم تسجيل طلب تغيير الباقة إلى ${targetCode} للتجديد القادم (${res.targetPrice} جنيه).`
        : `Scheduled plan change to ${targetCode} for next renewal (${res.targetPrice} EGP).`,
    );
    router.refresh();
  }

  async function handleRefreshStatus() {
    setRefreshingStatus(true);
    try {
      await fetch("/api/merchant/subscription-status", { cache: "no-store" });
      router.refresh();
    } finally {
      setTimeout(() => setRefreshingStatus(false), 350);
    }
  }

  const hasPendingRequest = paymentRequests.some(
    (r) => r.status === "PENDING_VERIFICATION" || r.status === "SUBMITTED",
  );

  React.useEffect(() => {
    if (!hasPendingRequest && subscription?.status !== "PENDING_PAYMENT") return;
    const timer = setInterval(() => {
      router.refresh();
    }, 15000);
    return () => clearInterval(timer);
  }, [hasPendingRequest, subscription?.status, router]);

  const recipientPhone =
    instapayConfig.recipient_phone?.trim() ||
    instapayConfig.wallet_phone?.trim() ||
    "01122380962";

  async function copyPhone() {
    await navigator.clipboard.writeText(recipientPhone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  }

  async function copyAmount() {
    await navigator.clipboard.writeText(String(plan.price_egp));
    setCopiedAmount(true);
    setTimeout(() => setCopiedAmount(false), 2000);
  }

  async function handleRenewalSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError(
        isAr
          ? "يرجى إرفاق صورة إيصال التحويل."
          : "Please upload your InstaPay transfer screenshot.",
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const isInitial =
        !subscription ||
        subscription.status === "UNPAID" ||
        subscription.status === "PENDING_PAYMENT" ||
        subscription.status === "PENDING_ACTIVATION";

      const fd = new FormData();
      fd.append("purpose", isInitial ? "INITIAL_SUBSCRIPTION" : "RENEWAL");
      fd.append("planCode", plan.code);
      fd.append("senderName", senderName);
      fd.append("transactionReference", txRef);
      fd.append("transferDate", transferDate);
      fd.append("evidenceFile", file);

      const res = await fetch("/api/public/payment-evidence", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Payment submission failed.");
        return;
      }

      setSuccess(
        isAr
          ? "تم استلام طلب الدفع بنجاح. جاري مراجعة التحويل بواسطة الإدارة. سيتم تفعيل اشتراكك بعد التأكد من استلام المبلغ."
          : "Payment request received. Our team is reviewing your InstaPay transfer and will activate your subscription once verified.",
      );
      setTxRef("");
      setFile(null);
      router.refresh();
    } catch {
      setError(isAr ? "حدث خطأ أثناء الرفع." : "Network error submitting renewal.");
    } finally {
      setSubmitting(false);
    }
  }

  const expiryDate =
    subscription?.status === "ACTIVE"
      ? subscription.current_period_ends_at
      : subscription?.trial_ends_at || subscription?.current_period_ends_at || null;

  const renewalTimeline = computeRenewalTimeline({
    status: subscription?.status ?? "UNPAID",
    currentPeriodEndsAt: expiryDate,
  });

  const latestRequest = paymentRequests[0] ?? null;
  const isInitialPayment =
    !subscription ||
    subscription.status === "UNPAID" ||
    subscription.status === "PENDING_PAYMENT" ||
    subscription.status === "PENDING_ACTIVATION";

  const paymentStatusState = latestRequest
    ? latestRequest.status === "APPROVED"
      ? {
          badge: formatLocalizedPaymentStatus("APPROVED", locale),
          variant: "success" as const,
          title: isAr ? "تم تأكيد الدفع وتفعيل اشتراكك" : "Payment approved",
          body: isAr
            ? "اشتراكك نشط وتقدر تنشر برنامجك وتستقبل عملاءك الآن."
            : "Your subscription is active.",
        }
      : latestRequest.status === "REJECTED" || latestRequest.status === "CORRECTION_REQUIRED"
        ? {
            badge: formatLocalizedPaymentStatus(latestRequest.status, locale),
            variant: "danger" as const,
            title: isAr ? "لم يتم اعتماد الإيصال بعد" : "Receipt needs attention",
            body:
              latestRequest.rejection_reason ||
              latestRequest.correction_note ||
              (isAr
                ? "يرجى مراجعة بيانات التحويل ورفع إيصال واضح لإعادة المراجعة."
                : "Please review your transfer details and submit a clear receipt."),
          }
        : {
            badge: formatLocalizedPaymentStatus(latestRequest.status, locale),
            variant: "warning" as const,
            title: isAr ? "طلب الدفع قيد المراجعة اليدوية" : "Payment under manual review",
            body: isAr
              ? "يتم التحقق من تحويل InstaPay يدوياً بواسطة الإدارة قبل التفعيل."
              : "Our team is manually verifying your InstaPay transfer before activation.",
          }
    : {
        badge: formatLocalizedPaymentStatus("AWAITING_PAYMENT", locale),
        variant: "neutral" as const,
        title: isAr ? "في انتظار تحويل InstaPay" : "Awaiting InstaPay transfer",
        body: isAr
          ? `حوّل ${plan.price_egp} ج.م عبر InstaPay ثم ارفع صورة الإيصال ليتم التفعيل بعد المراجعة اليدوية.`
          : `Transfer ${plan.price_egp} EGP via InstaPay and upload your receipt for manual verification.`,
      };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142431]">
            {isAr ? "الاشتراك والتجديد" : "Subscription, Entitlements & Renewal"}
          </h1>
          <p className="text-sm text-[#64748B]">
            {isAr
              ? "تفاصيل الباقة الحالية، حالة الاشتراك، والتجديد المبكر عبر InstaPay."
              : "Monitor your active billing period, program quota, reminders, and submit InstaPay renewals."}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRefreshStatus}
          disabled={refreshingStatus}
        >
          {refreshingStatus ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          <span>{isAr ? "تحديث حالة الاشتراك" : "Refresh Subscription Status"}</span>
        </Button>
      </div>

      {subscription?.status === "ACTIVE" && operational && (
        <Card className="p-4 border-emerald-200 bg-emerald-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#16805D]">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>
              {isAr
                ? "تم تفعيل اشتراكك بنجاح. تقدر دلوقتي تنشر بطاقة الولاء وتبدأ استقبال عملائك."
                : "Your subscription is active. You can now publish your loyalty card and welcome customers."}
            </span>
          </div>
          <Button asChild size="sm" variant="primary">
            <Link href="/merchant/cards">
              {isAr ? "نشر بطاقة الولاء" : "Publish Loyalty Card"}
            </Link>
          </Button>
        </Card>
      )}

      {valueSummary && (
        <Card className="p-4 border-[#123E5C]/15 bg-white space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#142431]">
              {isAr ? "ملخص القيمة المُسجلة (آخر ٣٠ يوم)" : "Measured Value Summary (Last 30 Days)"}
            </p>
            <Badge
              variant={
                renewalTimeline.urgency === "expired"
                  ? "danger"
                  : renewalTimeline.urgency === "urgent"
                    ? "warning"
                    : "neutral"
              }
            >
              {isAr ? renewalTimeline.labelAr : renewalTimeline.labelEn}
            </Badge>
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "زيارات مؤكدة" : "Confirmed Visits"}</p>
              <p className="mt-1 text-lg font-bold text-[#142431] tabular-nums">
                {valueSummary.confirmedVisits30d}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "عملاء عائدون" : "Returning Customers"}</p>
              <p className="mt-1 text-lg font-bold text-[#142431] tabular-nums">
                {valueSummary.returningCustomers}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <p className="text-slate-500">{isAr ? "مكافآت مستبدلة" : "Rewards Redeemed"}</p>
              <p className="mt-1 text-lg font-bold text-[#142431] tabular-nums">
                {valueSummary.rewardsRedeemed30d}
              </p>
            </div>
          </div>
        </Card>
      )}

      {(subscription?.status === "EXPIRED" || subscription?.status === "CANCELLED") && !churnSent && (
        <Card className="p-4 border-slate-200 bg-slate-50/70 space-y-3">
          <div>
            <p className="text-xs font-bold text-[#142431]">
              {isAr ? "ملاحظات اختيارية حول عدم التجديد" : "Optional Feedback (Completely Optional)"}
            </p>
            <p className="text-[11px] text-slate-500">
              {isAr
                ? "لو حابب تشاركنا سبب التوقف — ده اختياري تماماً ومش مطلوب علشان تقدر تجدد في أي وقت."
                : "Share why you paused or didn't renew if you'd like. Optional—never required."}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={churnReason}
              onChange={(e) => setChurnReason(e.target.value as ChurnReasonCode)}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
            >
              {CHURN_REASON_CODES.map((code) => (
                <option key={code} value={code}>
                  {isAr ? CHURN_REASON_LABELS[code].ar : CHURN_REASON_LABELS[code].en}
                </option>
              ))}
            </select>
            <Input
              value={churnNotes}
              onChange={(e) => setChurnNotes(e.target.value)}
              placeholder={isAr ? "ملاحظة إضافية (اختياري)" : "Optional note"}
              className="h-9 text-xs sm:col-span-2"
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={async () => {
              if (!subscription) return;
              await submitOptionalMerchantChurnReasonAction({
                subscriptionId: subscription.id,
                reasonCode: churnReason,
                notes: churnNotes,
              });
              setChurnSent(true);
            }}
          >
            {isAr ? "إرسال الملاحظة" : "Send Optional Feedback"}
          </Button>
        </Card>
      )}

      {notifications.length > 0 && (
        <Card className="p-4 border-amber-200 bg-amber-50/70 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
            <Bell className="h-4 w-4 text-amber-600" />
            <span>{isAr ? "تنبيهات الاشتراك الأخيرة" : "Recent Subscription Alerts"}</span>
          </div>
          {notifications.slice(0, 3).map((n) => (
            <div key={n.id} className="text-xs text-amber-900 border-t border-amber-200/70 pt-2">
              <p className="font-semibold">{n.title}</p>
              <p>{n.body}</p>
            </div>
          ))}
        </Card>
      )}

      {/* Plan Status Card */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500">{isAr ? "الباقة" : "Active Plan"}</p>
            <h2 className="text-xl font-bold text-slate-900">
              {isAr ? plan.name_ar : plan.name} — {plan.price_egp} {plan.currency} /{" "}
              {isAr ? "شهر" : "month"}
            </h2>
          </div>

          <Badge
            variant={
              subscription?.status === "ACTIVE" && operational
                ? "success"
                : subscription?.status === "TRIAL" && operational
                  ? "indigo"
                  : "danger"
            }
          >
            {formatLocalizedSubscriptionStatus(subscription?.status || "PENDING_ACTIVATION", locale)}
          </Badge>
        </div>

        {/* Clear 4-State Manual Payment Verification Status */}
        <div
          role="status"
          className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FB] p-3.5 flex flex-wrap items-start justify-between gap-2 text-xs"
        >
          <div className="space-y-0.5">
            <p className="font-bold text-[#142431]">{paymentStatusState.title}</p>
            <p className="text-[#526575] leading-relaxed">{paymentStatusState.body}</p>
          </div>
          <Badge variant={paymentStatusState.variant}>{paymentStatusState.badge}</Badge>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-zinc-100 pt-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">{isAr ? "تاريخ البدء" : "Started"}</p>
            <p className="mt-1 font-medium">{formatShortDate(subscription?.starts_at, locale)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "تاريخ الانتهاء" : "Expires"}</p>
            <p className="mt-1 font-medium">{formatShortDate(expiryDate, locale)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "البرامج المستخدمة" : "Program Quota"}</p>
            <p className="mt-1 font-bold">
              {activeProgramsCount} / {plan.max_loyalty_programs}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "آخر دفعة مؤكدة" : "Last Confirmed Pay"}</p>
            <p className="mt-1 font-mono text-xs text-slate-600">
              {subscription?.last_confirmed_payment_id
                ? subscription.last_confirmed_payment_id.slice(0, 8)
                : isAr
                  ? "لا يوجد"
                  : "None yet"}
            </p>
          </div>
        </div>

        {!operational && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
            {isAr
              ? "الاشتراك غير نشط حالياً. تم إيقاف إنشاء برامج جديدة وتسجيل العملاء والزيارات واستبدال المكافآت مؤقتاً لحين التجديد، مع الحفاظ الكامل على بيانات وبطاقات العملاء."
              : "Subscription is inactive or expired. Program creation, new enrollments, visits, and reward redemptions are paused until renewal, while existing customer cards and balances remain preserved."}
          </div>
        )}
      </Card>

      {/* Available Plans for Upgrade / Downgrade */}
      {availablePlans.length > 0 && (
        <Card className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#142431]">
                {isAr ? "الباقات المتاحة" : "Available Plans"}
              </h3>
              <p className="text-xs text-slate-500">
                {isAr
                  ? "الباقات الظاهرة هنا يتم التحكم بها مباشرة من الإدارة."
                  : "Visible plans published by platform administration."}
              </p>
            </div>
          </div>
          {planChangeMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-900">
              {planChangeMsg}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {availablePlans.map((ap) => {
              const isCurrent = ap.code === plan.code;
              return (
                <div
                  key={ap.code}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                    isCurrent ? "border-[#123E5C] bg-[#123E5C]/5" : "border-zinc-200 bg-white"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        {isAr ? ap.name_ar : ap.name}
                      </p>
                      {isCurrent && (
                        <Badge variant="indigo">{isAr ? "باقتك الحالية" : "Current"}</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-lg font-bold text-[#142431] tabular-nums">
                      {ap.price_egp} {isAr ? "ج.م / شهر" : `${ap.currency} / mo`}
                    </p>
                  </div>
                  {!isCurrent && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={changingPlanCode === ap.code}
                      onClick={() => handleRequestPlanChange(ap.code)}
                    >
                      {changingPlanCode === ap.code ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : ap.price_egp > plan.price_egp ? (
                        isAr ? "طلب ترقية عند التجديد" : "Upgrade at Renewal"
                      ) : (
                        isAr ? "طلب تخفيض عند التجديد" : "Downgrade at Renewal"
                      )}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Renewal Form */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card className="p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900">
            {isAr ? "التجديد أو التجديد المبكر عبر InstaPay" : "Renew Subscription via InstaPay"}
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isAr
              ? "التجديد المبكر يضيف شهراً ميلادياً فوق تاريخ انتهائك الحالي دون خصم أي أيام متبقية."
              : "Early renewal extends directly from your existing expiration date without forfeiting remaining paid days."}
          </p>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-slate-500">{isAr ? "المبلغ المطلوب: " : "Amount: "}</span>
                <strong>
                  {plan.price_egp} {isAr ? "جنيه" : plan.currency}
                </strong>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={copyAmount}>
                {copiedAmount ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>
            <p className="text-slate-600">
              {isAr ? "طريقة التحويل: رقم الموبايل عبر InstaPay" : "Method: Mobile Number via InstaPay"}
            </p>
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-slate-500">{isAr ? "رقم التحويل: " : "Phone: "}</span>
                <span className="font-mono font-bold text-slate-900" dir="ltr">
                  {recipientPhone}
                </span>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={copyPhone}>
                {copiedPhone ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>
            {instapayConfig.recipient_name?.trim() && (
              <p className="text-slate-600">
                {isAr ? "اسم المستلم: " : "Recipient: "}
                <strong>{instapayConfig.recipient_name}</strong>
              </p>
            )}
            {instapayConfig.ipa_enabled && instapayConfig.recipient_ipa?.trim() && (
              <p className="text-slate-600 font-mono" dir="ltr">
                IPA: {instapayConfig.recipient_ipa}
              </p>
            )}
            <p className="text-[11px] text-slate-600 leading-relaxed pt-1 border-t border-zinc-200/70">
              {isAr
                ? instapayConfig.instructions_ar ||
                  "افتح تطبيق إنستاباي، اختر إرسال نقود، ثم اختر التحويل إلى رقم موبايل مرتبط بإنستاباي. أدخل الرقم 01122380962، وتأكد من اسم المستلم الصحيح قبل تحويل مبلغ 300 جنيه، ثم ارفع صورة إيصال التحويل."
                : instapayConfig.instructions_en ||
                  "Open InstaPay, choose Send Money -> Mobile Number 01122380962, verify the recipient name before transferring 300 EGP, then upload your receipt."}
            </p>
          </div>
        </Card>

        <Card className="p-6">
          <form onSubmit={handleRenewalSubmit} className="space-y-3.5">
            <h3 className="text-base font-bold text-slate-900">
              {isAr ? "رفع إيصال التجديد" : "Submit Renewal Evidence"}
            </h3>

            {error && <p className="text-xs text-rose-600">{error}</p>}
            {success && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>{success}</span>
              </div>
            )}

            <div className="space-y-1">
              <Label>{isAr ? "اسم المحوّل" : "Sender Name"}</Label>
              <Input
                required
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label>{isAr ? "رقم المرجع البنكي" : "Bank Reference Number"}</Label>
              <Input
                required
                value={txRef}
                onChange={(e) => setTxRef(e.target.value)}
                dir="ltr"
              />
            </div>

            <div className="space-y-1">
              <Label>{isAr ? "تاريخ التحويل" : "Transfer Date"}</Label>
              <Input
                type="date"
                required
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label>{isAr ? "صورة إيصال التحويل" : "Transfer Screenshot / PDF"}</Label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-600 file:me-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-2 file:text-xs file:font-semibold"
              />
            </div>

            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              <span>
                {isInitialPayment
                  ? isAr
                    ? "إرسال إيصال الاشتراك للمراجعة"
                    : "Submit Payment for Review"
                  : isAr
                    ? "إرسال إيصال التجديد للمراجعة"
                    : "Submit Renewal for Review"}
              </span>
            </Button>
          </form>
        </Card>
      </div>

      {/* Submitted Requests & History */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            {isAr ? "طلبات التجديد السابقة" : "Payment Requests"}
          </h3>
          {paymentRequests.length === 0 ? (
            <p className="text-xs text-slate-500">{isAr ? "لا توجد طلبات." : "No requests yet."}</p>
          ) : (
            <div className="divide-y divide-zinc-100 text-xs">
              {paymentRequests.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono font-semibold text-slate-900" dir="ltr">
                      {r.transaction_reference}
                    </p>
                    <p className="text-[#526575]">
                      {r.expected_amount} {r.currency} • {formatShortDate(r.transfer_date, locale)}
                    </p>
                    {(r.rejection_reason || r.correction_note) && (
                      <p className="text-rose-600 mt-0.5">{r.rejection_reason || r.correction_note}</p>
                    )}
                  </div>
                  <Badge variant={r.status === "APPROVED" ? "success" : r.status === "REJECTED" ? "danger" : "warning"}>
                    {formatLocalizedPaymentStatus(r.status, locale)}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            {isAr ? "سجل تجديدات الاشتراك" : "Renewal History"}
          </h3>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">{isAr ? "لا يوجد سجل بعد." : "No events yet."}</p>
          ) : (
            <div className="divide-y divide-zinc-100 text-xs">
              {history.map((h) => (
                <div key={h.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {formatLocalizedSubscriptionEvent(h.event_type, locale)}
                    </p>
                    <p className="text-[#526575]">{formatDateTime(h.created_at, locale)}</p>
                  </div>
                  <span className="text-[#526575]">{formatShortDate(h.period_ends_at, locale)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
