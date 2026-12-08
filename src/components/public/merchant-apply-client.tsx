"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2, ShieldCheck } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { BUSINESS_CATEGORIES, type BusinessCategory } from "@/lib/loyalty/types";
import { CATEGORY_LABELS } from "@/lib/loyalty/templates";
import { loadPublicCardDraft } from "@/lib/loyalty/draft-storage";
import { trackFunnelClient } from "@/lib/analytics/funnel-client";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export interface PublicPlanOption {
  id: string;
  code: string;
  name: string;
  name_ar: string;
  price_egp: number;
  currency: string;
  billing_period_months: number;
  max_loyalty_programs: number;
  features: string[];
  features_ar: string[];
}

export function MerchantApplyClient({
  locale,
  plans,
  initialPlanCode,
}: {
  locale: AppLocale;
  plans: PublicPlanOption[];
  initialPlanCode?: string;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [selectedPlanCode, setSelectedPlanCode] = React.useState(
    plans.find((p) => p.code === initialPlanCode)?.code || plans[0]?.code || "starter",
  );
  const [ownerName, setOwnerName] = React.useState("");
  const [businessName, setBusinessName] = React.useState("");
  const [businessCategory, setBusinessCategory] = React.useState<BusinessCategory>("coffee_shop");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");

  React.useEffect(() => {
    trackFunnelClient("checkout_started");
    const draft = loadPublicCardDraft();
    if (draft) {
      queueMicrotask(() => {
        setBusinessName((prev) => prev || draft.businessName);
        setBusinessCategory(draft.category);
      });
    }
  }, []);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const selectedPlan = plans.find((p) => p.code === selectedPlanCode) || plans[0];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/public/merchant-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode: selectedPlanCode,
          ownerName,
          businessName,
          businessCategory,
          email,
          phone,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || (isAr ? "تعذر إرسال الطلب." : "Could not submit application."));
        return;
      }

      router.push(data.redirectUrl);
    } catch {
      setError(isAr ? "حدث خطأ بالشبكة." : "Network error submitting application.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 max-w-2xl">
        <Badge variant="indigo">
          {isAr ? "تسجيل التاجر المعتمد بالدفع" : "Payment-Verified Merchant Onboarding"}
        </Badge>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
          {isAr ? "قدّم لإنشاء حساب نشاطك التجاري" : "Apply for Your Merchant Account"}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {isAr
            ? "اختر الباقة ← أرسل بيانات نشاطك ← ادفع عبر InstaPay وارفع الإيصال ← بعد مراجعة الإدارة يصلك رابط التفعيل."
            : "Select plan -> Submit application -> Transfer via InstaPay & upload screenshot -> Admin verifies payment -> Receive activation invite."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Plans Column */}
        <div className="lg:col-span-5 space-y-4">
          {plans.map((plan) => {
            const active = plan.code === selectedPlanCode;
            const feats = isAr ? plan.features_ar : plan.features;
            return (
              <Card
                key={plan.code}
                className={`p-5 cursor-pointer transition-all ${
                  active
                    ? "border-indigo-600 ring-2 ring-indigo-600/15 bg-white"
                    : "border-zinc-200 hover:border-zinc-300"
                }`}
                onClick={() => setSelectedPlanCode(plan.code)}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    {isAr ? plan.name_ar : plan.name}
                  </h2>
                  {active && <Badge variant="indigo">{isAr ? "مختارة" : "Selected"}</Badge>}
                </div>

                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold text-slate-900">{plan.price_egp}</span>
                  <span className="text-xs font-medium text-slate-500">
                    {plan.currency} /{" "}
                    {isAr
                      ? plan.billing_period_months === 1
                        ? "شهر ميلادي"
                        : `${plan.billing_period_months} شهور`
                      : plan.billing_period_months === 1
                        ? "calendar month"
                        : `${plan.billing_period_months} months`}
                  </span>
                </div>

                <ul className="mt-4 space-y-2">
                  {feats.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs text-slate-600">
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}

          <div className="rounded-xl border border-zinc-200 bg-white p-4 text-xs text-slate-600 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600 mt-0.5" />
            <p>
              {isAr
                ? "لا يتم إنشاء حساب التاجر أو تفعيل الاشتراك تلقائياً بمجرد رفع الصورة — تتم المراجعة والمطابقة البنكية يدوياً لضمان الأمان."
                : "Accounts are provisioned only after manual bank reference verification by a platform administrator."}
            </p>
          </div>
        </div>

        {/* Application Form */}
        <Card className="lg:col-span-7 p-6 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              {isAr ? "بيانات صاحب النشاط والمتجر" : "Applicant & Business Details"}
            </h2>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ownerName">{isAr ? "اسم صاحب النشاط" : "Owner Name"}</Label>
                <Input
                  id="ownerName"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder={isAr ? "أحمد محمد" : "Ahmed Mohamed"}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="businessName">{isAr ? "اسم المكان / المتجر" : "Business Name"}</Label>
                <Input
                  id="businessName"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder={isAr ? "كافيه ريكول" : "RECALL Coffee"}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="email">{isAr ? "البريد الإلكتروني" : "Business Email"}</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@business.com"
                  dir="ltr"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="phone">{isAr ? "رقم الموبايل" : "Phone Number"}</Label>
                <Input
                  id="phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01012345678"
                  dir="ltr"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="category">{isAr ? "نوع النشاط" : "Business Category"}</Label>
              <select
                id="category"
                value={businessCategory}
                onChange={(e) => setBusinessCategory(e.target.value as BusinessCategory)}
                className="flex h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-slate-900"
              >
                {BUSINESS_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {isAr ? CATEGORY_LABELS[cat].ar : CATEGORY_LABELS[cat].en}
                  </option>
                ))}
              </select>
            </div>

            {selectedPlan && (
              <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3.5 text-xs flex items-center justify-between">
                <span className="text-slate-600">
                  {isAr ? "المطلوب سداده عبر InstaPay بعد إرسال الطلب:" : "InstaPay payment after applying:"}
                </span>
                <span className="font-bold text-slate-900">
                  {selectedPlan.price_egp} {selectedPlan.currency}
                </span>
              </div>
            )}

            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>
                    {isAr ? "متابعة لعرض تعليمات InstaPay" : "Continue to InstaPay Instructions"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>

            <p className="text-center text-xs text-slate-500">
              {isAr ? "لديك حساب مفعل بالفعل؟ " : "Already have an active merchant account? "}
              <Link href="/login" className="font-semibold text-indigo-600 hover:underline">
                {isAr ? "تسجيل الدخول" : "Sign in"}
              </Link>
            </p>
          </form>
        </Card>
      </div>
    </div>
  );
}
