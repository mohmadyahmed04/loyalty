import Link from "next/link";
import { Check } from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
import { getDictionary } from "@/lib/i18n/server";
import { getAuthContext } from "@/lib/auth/session";
import { SiteHeader } from "@/components/layout/site-header";
import { Button } from "@/components/ui/button";
import { Card, Badge } from "@/components/ui/card";

export default async function PricingPage() {
  const [{ locale }, auth] = await Promise.all([getDictionary(), getAuthContext()]);
  const isAr = locale === "ar";

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]">
      <SiteHeader locale={locale} auth={auth} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-14 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <Badge variant="indigo">{isAr ? "ابدأ مجاناً لمدة ١٤ يوماً" : "14-Day Free Trial"}</Badge>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            {isAr ? "خطط واضحة لنشاطك التجاري" : "Simple pricing built for local businesses"}
          </h1>
          <p className="mt-3 text-sm text-slate-600 sm:text-base">
            {isAr
              ? "ابدأ بتجربة مجانية كاملة بدون بطاقة ائتمان. يتم تفعيل الاشتراك يدوياً في المرحلة الأولى مع قابلية التوسع لبوابات الدفع."
              : "Start with a full 14-day trial with no credit card required. Subscriptions are activated by platform administrators in V1."}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {BRAND_CONFIG.plans.map((plan, idx) => {
            const features = isAr ? plan.featuresAr : plan.features;
            const isHighlighted = idx === 1;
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
                      {isAr ? plan.nameAr : plan.name}
                    </h2>
                    {isHighlighted && (
                      <Badge variant="indigo">{isAr ? "الأكثر ملاءمة" : "Recommended"}</Badge>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-slate-900">
                      {plan.priceUsd === 0 ? (isAr ? "مجاني" : "Free") : `$${plan.priceUsd}`}
                    </span>
                    {plan.priceUsd > 0 && (
                      <span className="text-xs text-slate-500">
                        {isAr ? `/ شهر (${plan.priceEgp} ج.م)` : `/ month (${plan.priceEgp} EGP)`}
                      </span>
                    )}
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
                  variant={isHighlighted ? "primary" : "outline"}
                  size="lg"
                  className="mt-8 w-full"
                >
                  <Link href="/signup">
                    {isAr ? "ابدأ التجربة المجانية" : "Start 14-Day Free Trial"}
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
