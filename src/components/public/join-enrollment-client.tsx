"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Info, Loader2, ShieldCheck } from "lucide-react";
import type { CardDesignConfig } from "@/lib/loyalty/types";
import { buildHumanReadableOfferSummary } from "@/lib/loyalty/schemas";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card } from "@/components/ui/card";

interface JoinEnrollmentClientProps {
  slug: string;
  enrollmentOpen: boolean;
  programStatus: string;
  organization: {
    name: string;
    logo_url: string | null;
    address: string | null;
    phone_e164: string | null;
    preferred_language: "en" | "ar";
  };
  version: {
    program_name: string;
    offer_title: string;
    reward_title: string;
    reward_description: string;
    required_stamps: number;
    stamps_per_visit: number;
    minimum_purchase_amount: number | null;
    terms_and_conditions: string;
    welcome_stamp: boolean;
    design_config: CardDesignConfig;
  };
}

export function JoinEnrollmentClient({
  slug,
  enrollmentOpen,
  organization,
  version,
}: JoinEnrollmentClientProps) {
  const router = useRouter();
  const locale = organization.preferred_language === "ar" ? "ar" : "en";
  const isAr = locale === "ar";

  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [privacyConsent, setPrivacyConsent] = React.useState(false);
  const [marketingConsent, setMarketingConsent] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [neutralNotice, setNeutralNotice] = React.useState<string | null>(null);

  const offerSummary = buildHumanReadableOfferSummary(
    {
      requiredVisits: version.required_stamps,
      stampsPerVisit: version.stamps_per_visit,
      rewardTitle: version.reward_title,
      minimumPurchaseAmount: version.minimum_purchase_amount,
      welcomeStamp: version.welcome_stamp,
    },
    locale,
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNeutralNotice(null);

    if (!privacyConsent) {
      setError(
        isAr
          ? "يجب الموافقة على سياسة الخصوصية لإصدار بطاقتك."
          : "Please accept the privacy policy to receive your card.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          firstName,
          lastName,
          phone,
          privacyConsent,
          marketingConsent,
        }),
      });
      const json = await res.json();

      if (!res.ok) {
        setError(json.error || "Could not complete registration.");
        return;
      }

      if (json.status === "ENROLLED" && json.cardPath) {
        router.push(json.cardPath);
        return;
      }

      setNeutralNotice(
        json.message ||
          (isAr
            ? "تم استلام طلبك. إذا كانت لديك بطاقة سابقة، يرجى فتح الرابط المحفوظ أو مراجعة الكاشير لأن استرجاع الهاتف غير مفعل حالياً."
            : "Submission received. Phone-based self-recovery is currently disabled until SMS OTP verification is configured."),
      );
    } catch {
      setError(isAr ? "حدث خطأ أثناء الاتصال." : "Network error while enrolling.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="min-h-screen bg-[#FAFAFA] px-4 py-8 sm:py-12 flex flex-col items-center"
    >
      <div className="w-full max-w-md space-y-6">
        {/* Merchant Identity */}
        <div className="flex flex-col items-center text-center space-y-2">
          {organization.logo_url ? (
            <img
              src={organization.logo_url}
              alt={organization.name}
              className="h-14 w-14 rounded-2xl object-cover border border-zinc-200 bg-white shadow-xs"
            />
          ) : (
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-xs"
              style={{ backgroundColor: version.design_config.accentColor }}
            >
              {organization.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {organization.name}
          </h1>
          <p className="text-sm font-medium text-slate-600">{version.offer_title}</p>
        </div>

        {/* Live Card Preview */}
        <LoyaltyCardPreview
          design={{
            ...version.design_config,
            businessName: organization.name,
            logoUrl: organization.logo_url ?? version.design_config.logoUrl,
          }}
          offer={{
            programName: version.program_name,
            rewardTitle: version.reward_title,
            rewardDescription: version.reward_description,
            requiredVisits: version.required_stamps,
          }}
          filledStamps={version.welcome_stamp ? 1 : 0}
          locale={locale}
        />

        {/* Offer & Form Card */}
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-3.5 text-xs space-y-1">
            <p className="font-semibold text-slate-900">{version.reward_title}</p>
            <p className="text-slate-600 leading-relaxed">{version.reward_description}</p>
            <p className="text-indigo-700 font-medium pt-1">{offerSummary}</p>
          </div>

          {!enrollmentOpen ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex gap-2.5">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {isAr ? "التسجيل متوقف مؤقتاً" : "Enrollment is currently paused"}
                </p>
                <p className="mt-1">
                  {isAr
                    ? "يرجى التواصل مع طاقم العمل في المتجر للمزيد من التفاصيل."
                    : "New signups are temporarily paused for this program. Please check with store staff."}
                </p>
              </div>
            </div>
          ) : neutralNotice ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <CheckCircle2 className="h-4 w-4 text-indigo-600" />
                <span>{isAr ? "تم استلام الطلب" : "Request Received"}</span>
              </div>
              <p className="leading-relaxed">{neutralNotice}</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="firstName">{isAr ? "الاسم الأول *" : "First name *"}</Label>
                  <Input
                    id="firstName"
                    required
                    minLength={1}
                    maxLength={80}
                    placeholder={isAr ? "سارة" : "Sara"}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lastName">{isAr ? "الاسم الأخير" : "Last name (optional)"}</Label>
                  <Input
                    id="lastName"
                    maxLength={80}
                    placeholder={isAr ? "أحمد" : "Hassan"}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="phone">{isAr ? "رقم الهاتف المحمول *" : "Mobile phone number *"}</Label>
                <Input
                  id="phone"
                  type="tel"
                  required
                  placeholder="+20 100 123 4567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <p className="text-[11px] text-slate-500">
                  {isAr
                    ? "يدعم الأرقام المصرية (010/011/012/015) والأرقام الدولية."
                    : "Supports Egyptian numbers (e.g. 010...) and international E.164 formats."}
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={privacyConsent}
                    onChange={(e) => setPrivacyConsent(e.target.checked)}
                    required
                    className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-indigo-600"
                  />
                  <span>
                    {isAr
                      ? "أوافق على حفظ رقم هاتفي واسمي لإدارة بطاقة الولاء والمكافآت."
                      : "I agree to store my name and phone number to manage my digital loyalty card and rewards."}
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-indigo-600"
                  />
                  <span>
                    {isAr
                      ? "أرغب في استلام تحديثات العروض والمكافآت من هذا المتجر (اختياري)."
                      : "I agree to receive occasional loyalty updates from this business (optional)."}
                  </span>
                </label>
              </div>

              <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isAr ? "احصل على بطاقتي الرقمية" : "Get My Loyalty Card"}
              </Button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  {isAr ? "لا يتطلب كلمة مرور أو تحميل تطبيق" : "Instant web card • No password needed"}
                </span>
              </p>
            </form>
          )}

          {version.terms_and_conditions && (
            <div className="border-t border-zinc-100 pt-3 text-[11px] text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">
                {isAr ? "الشروط والأحكام" : "Terms & Conditions"}
              </p>
              <p className="leading-relaxed">{version.terms_and_conditions}</p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
