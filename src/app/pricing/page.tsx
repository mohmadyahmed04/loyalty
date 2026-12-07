import Link from "next/link";
import { Check } from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getDictionary } from "@/lib/i18n/server";
import { getAuthContext } from "@/lib/auth/session";
import { SiteHeader } from "@/components/layout/site-header";
import { Button } from "@/components/ui/button";
import { Card, Badge } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const [{ locale }, auth] = await Promise.all([getDictionary(), getAuthContext()]);
  const isAr = locale === "ar";

  let plans: Array<{
    code: string;
    name: string;
    name_ar: string;
    price_egp: number;
    currency: string;
    billing_period_months: number;
    features: string[];
    features_ar: string[];
  }> = BRAND_CONFIG.plans.map((p) => ({
    code: p.code,
    name: p.name,
    name_ar: p.nameAr,
    price_egp: p.priceEgp,
    currency: "EGP",
    billing_period_months: p.billingPeriodMonths,
    features: [...p.features],
    features_ar: [...p.featuresAr],
  }));

  try {
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("plans")
      .select("code, name, name_ar, price_egp, currency, billing_period_months, features, features_ar")
      .eq("is_active", true)
      .eq("is_public", true)
      .order("sort_order", { ascending: true });
    if (data && data.length > 0) {
      plans = data.map((p) => ({
        code: p.code,
        name: p.name,
        name_ar: p.name_ar,
        price_egp: Number(p.price_egp),
        currency: p.currency,
        billing_period_months: p.billing_period_months,
        features: Array.isArray(p.features) ? (p.features as string[]) : [],
        features_ar: Array.isArray(p.features_ar) ? (p.features_ar as string[]) : [],
      }));
    }
  } catch {
    // Use fallback config
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]">
      <SiteHeader locale={locale} auth={auth} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-14 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <Badge variant="indigo">
            {isAr ? "تفعيل عبر التحويل البنكي InstaPay" : "InstaPay Verified Activation"}
          </Badge>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            {isAr ? "خطط واضحة لنشاطك التجاري" : "Simple pricing built for local businesses"}
          </h1>
          <p className="mt-3 text-sm text-slate-600 sm:text-base">
            {isAr
              ? "اختر الباقة ← أرسل بيانات نشاطك ← ادفع عبر InstaPay وارفع الإيصال ليتم التفعيل فوراً بعد المراجعة."
              : "Select your plan, submit your business application, and upload your InstaPay receipt for verification and account provisioning."}
          </p>
        </div>

        <div className={`mt-10 grid grid-cols-1 gap-6 ${plans.length > 1 ? "md:grid-cols-2" : "max-w-md mx-auto"}`}>
          {plans.map((plan, idx) => {
            const features = isAr ? plan.features_ar : plan.features;
            const isHighlighted = idx === 0;
            return (
              <Card
                key={plan.code}
                className={`p-6 sm:p-8 flex flex-col justify-between ${
                  isHighlighted ? "border-indigo-600 ring-1 ring-indigo-600/20" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-slate-900">
                      {isAr ? plan.name_ar : plan.name}
                    </h2>
                    {isHighlighted && (
                      <Badge variant="indigo">{isAr ? "الباقة الرسمية" : "Official Plan"}</Badge>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-slate-900">
                      {plan.price_egp} {plan.currency}
                    </span>
                    <span className="text-xs text-slate-500">
                      / {isAr ? (plan.billing_period_months === 1 ? "شهر ميلادي" : `${plan.billing_period_months} شهور`) : (plan.billing_period_months === 1 ? "calendar month" : `${plan.billing_period_months} months`)}
                    </span>
                  </div>

                  <ul className="mt-6 space-y-3">
                    {features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5 text-sm text-slate-700">
                        <Check className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button
                  asChild
                  variant="primary"
                  size="lg"
                  className="mt-8 w-full"
                >
                  <Link href={`/apply?plan=${encodeURIComponent(plan.code)}`}>
                    {isAr ? "التقديم والاشتراك الآن" : "Apply & Pay via InstaPay"}
                  </Link>
                </Button>
              </Card>
            );
          })}
        </div>
      </main>
    </div>
  );
}
