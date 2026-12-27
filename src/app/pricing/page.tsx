import Link from "next/link";
import { Check, Eye, Sparkles } from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getDictionary } from "@/lib/i18n/server";
import { getAuthContext } from "@/lib/auth/session";
import { SiteHeader } from "@/components/layout/site-header";
import { RoiSimulator } from "@/components/loyalty/roi-simulator";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

interface PublicPlanRow {
  code: string;
  name: string;
  name_ar: string;
  description?: string;
  description_ar?: string;
  price_egp: number;
  currency: string;
  billing_period_months: number;
  features: string[];
  features_ar: string[];
  status?: string;
}

const APPROVED_FAQS_AR = [
  {
    q: "هل محتاج أدفع قبل ما أصمم البطاقة؟",
    a: "لا، تقدر تنشئ حساب وتصمم وتعاين بطاقتك مجانًا قبل دفع الاشتراك.",
  },
  {
    q: "هل بيانات العملاء بتظهر عندي؟",
    a: "نعم، من باقة Starter بتشوف عملاءك وأرقامهم المصرح بها وسجل زياراتهم ومكافآتهم.",
  },
  {
    q: "هل أقدر أصدر بيانات العملاء؟",
    a: "نعم، تقدر تصدّر قاعدة عملاء محلك بصيغة CSV متوافقة مع اللغة العربية.",
  },
  {
    q: "إيه الفرق بين Starter وGrowth؟",
    a: "Starter بتديك التشغيل الكامل وقاعدة العملاء؛ Growth بتضيف Recall Advisor (محاكي الربحية) وRecall Insights (تحليل الأفواج والعملاء المعرضين للخمول).",
  },
  {
    q: "هل أقدر أغير الباقة؟",
    a: "نعم، تقدر تطلب ترقية أو تخفيض للباقة في دورة التجديد القادمة بدون فقدان أي بيانات.",
  },
  {
    q: "لو الاشتراك انتهى، بياناتي هتتمسح؟",
    a: "لا، جميع بيانات العملاء والبطاقات والأختام محفوظة بالكامل وتقدر تجدد في أي وقت.",
  },
  {
    q: "إزاي أدفع الاشتراك؟",
    a: "عبر InstaPay على الرقم 01122380962 ورفع صورة الإيصال ليتم التحقق اليدوي من الإدارة.",
  },
  {
    q: "هل محتاج تطبيق عشان أشغل برنامج الولاء؟",
    a: "لا، كل شيء يعمل من المتصفح وQR Code بدون تحميل تطبيقات أو Apple/Google Wallet.",
  },
  {
    q: "هل فيه مصاريف إضافية؟",
    a: "لا توجد مصاريف خفية أو رسوم رسائل إلزامية.",
  },
  {
    q: "إزاي أتواصل مع الدعم؟",
    a: "من خلال قنوات الدعم الرسمية الموضحة في حسابك داخل المنصة.",
  },
];

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ locale }, auth, params] = await Promise.all([
    getDictionary(),
    getAuthContext(),
    searchParams,
  ]);
  const isAr = locale === "ar";
  const isAdminPreview =
    params.preview === "drafts" && auth?.profile.platform_role === "PLATFORM_ADMIN";

  let plans: PublicPlanRow[] = BRAND_CONFIG.plans.map((p) => ({
    code: p.code,
    name: p.name,
    name_ar: p.nameAr,
    price_egp: p.priceEgp,
    currency: "EGP",
    billing_period_months: p.billingPeriodMonths,
    features: [...p.features],
    features_ar: [...p.featuresAr],
    status: "PUBLISHED",
  }));

  try {
    const admin = createSupabaseAdminClient();
    const query = admin
      .from("plans")
      .select(
        "code, name, name_ar, description, description_ar, price_egp, currency, billing_period_months, features, features_ar, is_active, is_public",
      )
      .order("sort_order", { ascending: true });

    const { data, error } = isAdminPreview
      ? await query.neq("code", "starter_trial")
      : await query.eq("is_active", true).eq("is_public", true);

    if (!error && data) {
      plans = data.map((p) => ({
        code: p.code,
        name: p.name,
        name_ar: p.name_ar,
        description: p.description,
        description_ar: p.description_ar,
        price_egp: Number(p.price_egp),
        currency: p.currency,
        billing_period_months: p.billing_period_months,
        features: Array.isArray(p.features) ? (p.features as string[]) : [],
        features_ar: Array.isArray(p.features_ar) ? (p.features_ar as string[]) : [],
        status: p.is_public && p.is_active ? "PUBLISHED" : "DRAFT",
      }));
    }
  } catch {
    // Fallback to Starter 300 EGP config
  }

  const hasGrowthPublished = plans.some((p) => p.code === "growth");
  const hasPartnerPublished = plans.some((p) => p.code === "partner");
  const visibleFaqs = APPROVED_FAQS_AR.filter((item) =>
    hasGrowthPublished ? true : !item.q.includes("Growth"),
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7FA]">
      <SiteHeader locale={locale} auth={auth} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 lg:px-8 space-y-16">
        {isAdminPreview && (
          <div className="rounded-xl border border-[#E4AD45] bg-[#E4AD45]/15 px-4 py-3 text-xs font-semibold text-[#171D2B] flex items-center gap-2">
            <Eye className="h-4 w-4 text-[#B7791F]" />
            <span>
              Admin Draft Preview Mode — DRAFT plans (Growth / Partner) are hidden from public visitors.
            </span>
          </div>
        )}

        {/* Section 1 — Hero */}
        <section className="text-center max-w-3xl mx-auto space-y-4">
          <Badge variant="gold">
            {isAr ? "Less Setup. More Value. • إعداد أقل. قيمة أكبر." : "Less Setup. More Value."}
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight text-[#171D2B] sm:text-4xl">
            {isAr
              ? "ابدأ تكافئ زباينك من غير ما تغيّر طريقة شغلك."
              : "Start rewarding customers without changing how you work."}
          </h1>
          <p className="text-sm text-[#5C6378] sm:text-base leading-relaxed">
            {isAr
              ? "اعمل برنامجك بنفسك وشوف كارت محلك مجاناً، ولما تجهز فعّل اشتراكك عبر InstaPay في دقايق."
              : "Build and preview your rewards card for free, then activate via InstaPay in minutes when you are ready."}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Button asChild variant="primary" size="lg">
              <Link href="/#designer">
                <Sparkles className="h-4 w-4 text-[#E4AD45]" />
                <span>{isAr ? "اعمل برنامجك مجاناً" : "Create Your Program Free"}</span>
              </Link>
            </Button>
            <span className="text-xs font-medium text-[#5C6378]">
              {isAr ? "شوف شكل كارتك قبل ما تدفع جنيه." : "Preview your card before paying."}
            </span>
          </div>
        </section>

        {/* Section 2 — Pricing Cards */}
        {plans.length === 0 ? (
          <Card className="mx-auto max-w-lg p-8 text-center space-y-2">
            <h2 className="text-base font-bold text-[#142431]">
              {isAr ? "لا توجد باقات منشورة حالياً" : "No public plans are currently published"}
            </h2>
            <p className="text-xs text-slate-600">
              {isAr
                ? "يمكنك تصميم ومعاينة بطاقتك مجاناً الآن، أو التواصل معنا لتفعيل اشتراكك."
                : "You can still design and preview your loyalty card for free."}
            </p>
          </Card>
        ) : (
        <section
          className={`grid grid-cols-1 gap-6 ${
            plans.length >= 3
              ? "md:grid-cols-3"
              : plans.length === 2
                ? "md:grid-cols-2 max-w-4xl mx-auto"
                : "max-w-md mx-auto"
          }`}
        >
          {plans.map((plan) => {
            const features = isAr ? plan.features_ar : plan.features;
            const isGrowth = plan.code === "growth";
            const isDraft = plan.status === "DRAFT";
            return (
              <Card
                key={plan.code}
                className={`p-6 sm:p-8 flex flex-col justify-between ${
                  isGrowth ? "border-[#123E5C] ring-1 ring-[#123E5C]/20" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-[#142431]">
                      {isAr ? plan.name_ar : plan.name}
                    </h2>
                    {isDraft ? (
                      <Badge variant="warning">DRAFT</Badge>
                    ) : isGrowth ? (
                      <Badge variant="gold">
                        {isAr ? "مناسبة لتنمية نشاطك" : "Built for Growth"}
                      </Badge>
                    ) : (
                      <Badge variant="indigo">
                        {isAr ? "الباقة الرسمية" : "Official Plan"}
                      </Badge>
                    )}
                  </div>

                  {(plan.description_ar || plan.description) && (
                    <p className="mt-2 text-xs text-slate-600">
                      {isAr ? plan.description_ar : plan.description}
                    </p>
                  )}

                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold text-[#142431] tabular-nums">
                      {plan.price_egp}
                    </span>
                    <span className="text-sm font-semibold text-slate-600">
                      {isAr ? "ج.م / شهر" : "EGP / month"}
                    </span>
                  </div>

                  <ul className="mt-6 space-y-2.5 text-xs text-slate-700">
                    {features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="h-4 w-4 shrink-0 text-[#16805D] mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8">
                  <Button asChild variant={isGrowth ? "gold" : "primary"} className="w-full">
                    <Link href={`/signup?plan=${plan.code}`}>
                      {isAr ? "صمم بطاقة الولاء مجانًا" : "Start Free Card Preview"}
                    </Link>
                  </Button>
                </div>
              </Card>
            );
          })}
        </section>
        )}

        {/* Section 3 — Business Outcome Comparison (Published Plans Only unless Admin Preview) */}
        {plans.length > 0 && (
          <section className="space-y-4">
            <div className="text-center">
              <h2 className="text-xl font-bold text-[#142431]">
                {isAr ? "ملخص ما تحصل عليه في الباقة المتاحة" : "What You Receive"}
              </h2>
            </div>
            <Card className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="px-4 py-3 text-start">{isAr ? "المجال" : "Outcome Area"}</th>
                    <th className="px-4 py-3 text-start">Starter (300 EGP)</th>
                    {hasGrowthPublished && (
                      <th className="px-4 py-3 text-start">Growth (500 EGP)</th>
                    )}
                    {hasPartnerPublished && (
                      <th className="px-4 py-3 text-start">Partner (900 EGP)</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-4 py-3 font-semibold text-[#142431]">
                      {isAr ? "تشغيل الولاء" : "Loyalty Operations"}
                    </td>
                    <td className="px-4 py-3">{isAr ? "برنامج واحد + QR + ماسح الكاشير" : "1 program + QR + Scanner"}</td>
                    {hasGrowthPublished && (
                      <td className="px-4 py-3">{isAr ? "كل ما في Starter" : "All Starter"}</td>
                    )}
                    {hasPartnerPublished && (
                      <td className="px-4 py-3">{isAr ? "كل ما في Growth" : "All Growth"}</td>
                    )}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-[#142431]">
                      {isAr ? "قاعدة بيانات العملاء" : "Customer Database"}
                    </td>
                    <td className="px-4 py-3">{isAr ? "كاملة + تصدير CSV عربي" : "Full DB + UTF-8 CSV Export"}</td>
                    {hasGrowthPublished && (
                      <td className="px-4 py-3">{isAr ? "كاملة + شرائح متقدمة" : "Full DB + Advanced Segments"}</td>
                    )}
                    {hasPartnerPublished && (
                      <td className="px-4 py-3">{isAr ? "كاملة + مراجعة مخصصة" : "Full DB + Custom Review"}</td>
                    )}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-[#142431]">
                      {isAr ? "التحليلات والمتابعة" : "Analytics & Strategy"}
                    </td>
                    <td className="px-4 py-3">{isAr ? "ملخص الزيارات والعملاء العائدين" : "Basic Returning Summary"}</td>
                    {hasGrowthPublished && (
                      <td className="px-4 py-3">{isAr ? "Recall Advisor + Recall Insights" : "Recall Advisor + Recall Insights"}</td>
                    )}
                    {hasPartnerPublished && (
                      <td className="px-4 py-3">{isAr ? "متقدمة + جلسة استراتيجية شهرية" : "Advanced + 1×30m Monthly Session"}</td>
                    )}
                  </tr>
                </tbody>
              </table>
            </Card>
          </section>
        )}

        {/* Section 4 — Educational ROI Calculator */}
        <section className="max-w-3xl mx-auto space-y-3">
          <div className="text-center">
            <h2 className="text-xl font-bold text-[#142431]">
              {isAr ? "احسب نقطة التعادل التقديرية" : "Educational Break-Even Calculator"}
            </h2>
            <p className="text-xs text-[#526575] mt-1">
              {isAr
                ? "أداة تعليمية لتقدير عدد الزيارات الإضافية اللازمة لتغطية الاشتراك (ليست أرباحاً مضمونة)."
                : "Educational simulation only—does not guarantee sales or profit."}
            </p>
          </div>
          <RoiSimulator locale={locale} />
        </section>

        {/* Section 5 — FAQ */}
        <section className="space-y-4 max-w-4xl mx-auto">
          <h2 className="text-xl font-bold text-center text-[#142431]">
            {isAr ? "الأسئلة الشائعة" : "Frequently Asked Questions"}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {visibleFaqs.map((item) => (
              <Card key={item.q} className="p-4 space-y-1.5">
                <p className="text-xs font-bold text-[#142431]">{item.q}</p>
                <p className="text-xs text-[#526575] leading-relaxed">{item.a}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* Section 6 — Final CTA */}
        <section className="rounded-2xl bg-[#123E5C] text-white p-8 text-center space-y-3">
          <h2 className="text-2xl font-bold">
            {isAr ? "ابدأ علاقتك بعملائك من أول زيارة." : "Start your customer relationship from the first visit."}
          </h2>
          <p className="text-xs text-slate-200">
            {isAr ? "شوف المعاينة قبل ما تدفع الاشتراك." : "Preview your branded card before subscribing."}
          </p>
          <div className="pt-2">
            <Button asChild variant="gold" size="lg">
              <Link href="/#designer">
                {isAr ? "صمم برنامج الولاء مجانًا" : "Design Your Program Free"}
              </Link>
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}
