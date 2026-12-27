import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Coffee,
  Croissant,
  HelpCircle,
  Lock,
  Palette,
  QrCode,
  ScanLine,
  Scissors,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Utensils,
} from "lucide-react";
import { getAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { BRAND_CONFIG } from "@/config/brand";
import { getDictionary } from "@/lib/i18n/server";
import { SiteHeader } from "@/components/layout/site-header";
import { RecallLogo } from "@/components/brand/recall-logo";
import { InteractiveHeroPreview } from "@/components/landing/interactive-hero-preview";
import { PublicCardDesigner } from "@/components/landing/public-card-designer";
import { InteractiveProductDemo } from "@/components/landing/interactive-product-demo";
import { LandingFunnelTracker } from "@/components/landing/landing-funnel-tracker";
import {
  ApprovedCaseStudiesSection,
  ApprovedMerchantLogosBar,
  ApprovedTestimonialsSection,
} from "@/components/landing/social-proof-slots";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "RECALL — خلّي زباينك يرجعولك | برنامج مكافآت بسيط لمحلك",
  description:
    "اعمل برنامج مكافآت بسيط باسم محلك، وخلي كل زيارة تقرّب زبونك من هديته — باقة Starter بـ 300 جنيه شهرياً عبر InstaPay.",
  openGraph: {
    title: "RECALL — خلّي زباينك يرجعولك",
    description:
      "كارت مكافآت باسم محلك على موبايل الزبون من غير تطبيق — للكافيهات والمطاعم ومحلات الملابس والمخابز والصالونات في مصر.",
    locale: "ar_EG",
    type: "website",
  },
};

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ locale }, auth] = await Promise.all([getDictionary(), getAuthContext()]);
  const isAr = locale === "ar";
  const CtaArrow = isAr ? ArrowLeft : ArrowRight;

  let publicPlans: Array<{
    code: string;
    name: string;
    name_ar: string;
    price_egp: number;
    features_ar: string[];
    features: string[];
  }> = BRAND_CONFIG.plans.map((p) => ({
    code: p.code,
    name: p.name,
    name_ar: p.nameAr,
    price_egp: p.priceEgp,
    features_ar: [...p.featuresAr],
    features: [...p.features],
  }));

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("plans")
      .select("code, name, name_ar, price_egp, features_ar, features")
      .eq("is_active", true)
      .eq("is_public", true)
      .order("sort_order", { ascending: true });
    if (!error && data) {
      publicPlans = data.map((p) => ({
        code: p.code,
        name: p.name,
        name_ar: p.name_ar,
        price_egp: Number(p.price_egp),
        features_ar: Array.isArray(p.features_ar) ? (p.features_ar as string[]) : [],
        features: Array.isArray(p.features) ? (p.features as string[]) : [],
      }));
    }
  } catch {
    // Fallback to BRAND_CONFIG
  }

  const steps = [
    {
      icon: Palette,
      title: isAr ? "١. اعمل برنامجك بنفسك" : "1. Create your program",
      desc: isAr
        ? "اكتب اسم محلك، اختار ألوانك والهدية اللي تخلّي زباينك يرجعولك في دقايق."
        : "Add your business name, brand colors, and reward rule in minutes.",
    },
    {
      icon: QrCode,
      title: isAr ? "٢. استقبل اشتراكات بالكود" : "2. Share your counter QR",
      desc: isAr
        ? "اطبع كود الاشتراك وحطه على الكاشير — الزبون يمسحه وياخد كارته فوراً من غير تطبيق."
        : "Print your counter QR poster so customers join right from their phone browser.",
    },
    {
      icon: ScanLine,
      title: isAr ? "٣. احسب الزيارات بسهولة" : "3. Scan & reward",
      desc: isAr
        ? "الكاشير يمسح كود الزبون فتتحسب الزيارة فوراً، ولما يكمل زياراته ياخد هديته."
        : "Cashiers scan the customer code to count visits or points and hand out earned rewards.",
    },
  ];

  const useCases = [
    {
      icon: Coffee,
      title: isAr ? "الكافيهات والقهوة" : "Cafés & Coffee Shops",
      offer: isAr ? "مثال: ٦ مشروبات والـ ٧ هدية" : "Example: Buy 6 coffees, get the 7th free",
    },
    {
      icon: Utensils,
      title: isAr ? "المطاعم" : "Restaurants",
      offer: isAr ? "مثال: ٥ زيارات وخصم أو وجبة" : "Example: 5 visits for a free meal or discount",
    },
    {
      icon: ShoppingBag,
      title: isAr ? "الملابس والأحذية والعطور" : "Fashion, Shoes & Perfume",
      offer: isAr ? "مثال: نقاط على كل فاتورة وخصم ٢٠٪" : "Example: Points per purchase toward 20% off",
    },
    {
      icon: Croissant,
      title: isAr ? "المخابز والحلويات" : "Bakeries & Sweets",
      offer: isAr ? "مثال: ٦ طلبات وعلبة حلويات هدية" : "Example: 6 orders for a complimentary treat box",
    },
    {
      icon: Scissors,
      title: isAr ? "الصالونات والعناية" : "Salons & Barbershops",
      offer: isAr ? "مثال: ٥ زيارات وخدمة مجانية" : "Example: 5 visits for a complimentary service",
    },
  ];

  const benefits = [
    {
      icon: Smartphone,
      title: isAr ? "بطاقة دائمة بدون تحميل تطبيق" : "No app download required",
      desc: isAr
        ? "العميل بيسجل اسمه ورقمه من المتصفح وتفضل بطاقته محفوظة على موبايله."
        : "Customers enroll from any mobile browser and keep their permanent QR card ready.",
    },
    {
      icon: ShieldCheck,
      title: isAr ? "حماية كاملة من التلاعب" : "Tamper-resistant tracking",
      desc: isAr
        ? "تسجيل الزيارات واستبدال المكافآت لا يتم إلا عبر حساب الكاشير أو المالك المصرح له."
        : "Only authorized owners and staff cashiers can record visits, points, or redemptions.",
    },
    {
      icon: Lock,
      title: isAr ? "صلاحيات مخصصة للكاشير" : "Dedicated cashier access",
      desc: isAr
        ? "أنشئ حساب للموظف يفتح شاشة السكانر مباشرة دون الاطلاع على تقارير أو إعدادات المحل."
        : "Staff accounts access the fast counter scanner without accessing financial or admin settings.",
    },
    {
      icon: CheckCircle2,
      title: isAr ? "منع تكرار الزيارة بالخطأ" : "Duplicate scan protection",
      desc: isAr
        ? "حماية تلقائية تمنع تسجيل نفس الزيارة مرتين بالخطأ عند ضعف الشبكة."
        : "Idempotent transaction handling prevents accidental double-stamping on slow connections.",
    },
    {
      icon: BarChart3,
      title: isAr ? "قاعدة بيانات عملاء باسم محلك" : "Your own customer database",
      desc: isAr
        ? "اعرف عملاءك النشطين والعائدين وصدّر بياناتهم المصرح بها بصيغة CSV في أي وقت."
        : "Track returning visitors, reward activity, and export authorized customer records as UTF-8 CSV.",
    },
    {
      icon: Palette,
      title: isAr ? "هوية محلك في كل تفصيلة" : "Your brand front and center",
      desc: isAr
        ? "صفحة دعوة العملاء وبطاقة الولاء وتصميم الكاشير كلها بتظهر باسم محلك وألوانك وشعارك."
        : "Customer invitations, digital cards, and printable posters inherit your logo and colors.",
    },
  ];

  const faqs = [
    {
      q: "هل العميل محتاج يحمّل تطبيق على موبايله؟",
      a: "لا، العميل مش بيحمّل أي تطبيق. بيمسح كود انضمام العملاء بكاميرا الموبايل، يكتب اسمه ورقم موبايله وتفتح بطاقته الدائمة فوراً.",
    },
    {
      q: "هل أقدر أصمّم وأعاين بطاقة محلي قبل الدفع؟",
      a: "أيوه، تقدر تصمم بطاقة محلك كاملة فوق مجاناً وتجربها، ولما تسجل حسابك التصميم بيتحفظ ويتنقل لحسابك مباشرة.",
    },
    {
      q: "إزاي بيتم الاشتراك والدفع؟",
      a: "قيمة الباقة الأساسية (Starter) ٣٠٠ جنيه شهرياً. بعد إنشاء حسابك بتحوّل المبلغ عبر InstaPay على رقم 01122380962 وترفع صورة الإيصال للمراجعة اليدوية من الإدارة وتفعيل حسابك.",
    },
    {
      q: "هل فيه التزام سنوي أو مصاريف خفية؟",
      a: "لا، الاشتراك شهري بوضوح كامل وبدون عقود إلزامية. ولو وقفت التجديد بيانات عملاءك وبطاقاتهم بتفضل محفوظة لحين التجديد.",
    },
    {
      q: "إزاي الموظفين بيسجلوا زيارات العملاء؟",
      a: "تقدر تضيف حساب للموظف (الكاشير) من لوحة التاجر، وبيدخل على السكانر من أي موبايل في المحل لمسح QR العميل وتسجيل الزيارة أو استبدال المكافأة.",
    },
    {
      q: "لو العميل غيّر موبايله أو قفل الصفحة، بطاقته بتضيع؟",
      a: "لا، بطاقته محفوظة على النظام ويقدر يسترجعها برقم موبايله والرمز السري (PIN) أو برمز استرجاع سريع من الكاشير داخل المحل.",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7FA]" dir={isAr ? "rtl" : "ltr"}>
      <LandingFunnelTracker />
      <SiteHeader locale={locale} auth={auth} />

      <main className="flex-1">
        {/* 1. Value Proposition Hero */}
        <section className="border-b border-[#E5E7EF] bg-white">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
              <div className="lg:col-span-6 space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#6555DC]/25 bg-[#6555DC]/8 px-3.5 py-1 text-xs font-semibold text-[#6555DC]">
                  <span className="h-2 w-2 rounded-full bg-[#E4AD45]" aria-hidden="true" />
                  <span>{isAr ? "Less Setup. More Value. • إعداد أقل. قيمة أكبر." : "Less Setup. More Value."}</span>
                </div>

                <h1 className="text-display-heading text-[#171D2B]">
                  {isAr ? "خلّي زباينك يرجعولك." : "Give every customer a reason to come back."}
                </h1>

                <p className="text-base leading-relaxed text-[#171D2B]/80 sm:text-lg max-w-xl">
                  {isAr
                    ? "ابدأ تكافئ زباينك من غير ما تغيّر طريقة شغلك. كل زيارة تقرّب زبونك من هديته، وتعرف مين بيرجعلك تاني."
                    : "Start rewarding customers without changing how you work. Every visit brings them closer to their gift."}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button asChild size="lg" variant="primary" className="shadow-sm font-bold">
                    <a href="#designer">
                      <span>{isAr ? "اعمل برنامجك مجاناً" : "Create Your Program Free"}</span>
                      <CtaArrow className="h-4 w-4" />
                    </a>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <a href="#pricing">{isAr ? "شوف الأسعار" : "See Pricing"}</a>
                  </Button>
                </div>

                <p className="text-xs text-[#5C6378]">
                  {isAr
                    ? "✓ شوف شكل كارت محلك مجاناً قبل ما تدفع — ومن غير تطبيق لزباينك."
                    : "✓ Preview your card free before subscribing — no mobile app needed for customers."}
                </p>
              </div>

              <div className="lg:col-span-6">
                <InteractiveHeroPreview locale={locale} />
              </div>
            </div>
          </div>
        </section>

        {/* 2. Interactive Instant Card Builder */}
        <section id="designer" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-2xl space-y-2">
            <Badge variant="gold">{isAr ? "جرّب بنفسك" : "Instant Card Builder"}</Badge>
            <h2 className="text-section-heading text-[#171D2B]">
              {isAr ? "شوف كارت محلك هيبقى شكله إزاي في دقايق" : "Preview your shop's rewards card in minutes"}
            </h2>
            <p className="text-sm text-[#5C6378]">
              {isAr
                ? "اختار نوع شغلك وطريقة المكافأة والألوان — كارتك بيتحفظ عشان تشغّله على طول."
                : "Pick your business type, reward rule, and colors — your draft stays saved through signup."}
            </p>
          </div>
          <PublicCardDesigner />
        </section>

        {/* 3. Three-Step Explanation */}
        <section className="border-y border-[#E5E7EF] bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-section-heading text-[#171D2B]">
                {isAr ? "إزاي RECALL بيشتغل في محلك؟" : "How RECALL works in 3 simple steps"}
              </h2>
              <p className="text-sm text-[#5C6378]">
                {isAr ? "من غير أجهزة إضافية ولا تدريب — شغّال من موبايلك وموبايل الكاشير." : "No extra hardware or training — runs right from your phone and your cashier's browser."}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {steps.map((step) => {
                const Icon = step.icon;
                return (
                  <Card key={step.title} className="p-6 space-y-3 bg-[#F7F7FA]">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#6555DC] text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-bold text-[#171D2B]">{step.title}</h3>
                    <p className="text-sm text-[#5C6378] leading-relaxed">{step.desc}</p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. Interactive Product Demonstration */}
        <section id="demo" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-section-heading text-[#142431]">
              {isAr ? "جرّب رحلة العميل والكاشير بنفسك" : "Experience the customer & cashier flow"}
            </h2>
            <p className="text-sm text-[#526575]">
              {isAr
                ? "محاكاة تفاعلية من لحظة مسح كود الانضمام لحد استبدال المكافأة."
                : "Interactive walkthrough from scanning the join QR to redeeming a reward."}
            </p>
          </div>
          <InteractiveProductDemo />
        </section>

        {/* 5. Industry-Specific Loyalty Examples */}
        <section className="border-y border-[#E2E8F0] bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-section-heading text-[#142431]">
                {isAr ? "أمثلة لبرامج الولاء حسب نوع نشاطك" : "Loyalty programs tailored to your business"}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {useCases.map((u) => {
                const Icon = u.icon;
                return (
                  <Card key={u.title} className="p-5 space-y-2.5 bg-[#F8F9FB]">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#123E5C]/10 text-[#123E5C]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="text-sm font-bold text-[#142431]">{u.title}</h3>
                    <p className="text-xs text-[#526575] leading-relaxed">{u.offer}</p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. Retention Benefits & Verified Capabilities */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-2xl space-y-2">
            <Badge variant="brand">{isAr ? "إمكانيات جاهزة للتشغيل" : "Verified Capabilities"}</Badge>
            <h2 className="text-section-heading text-[#142431]">
              {isAr ? "كل اللي محتاجه محلك عشان يبني ولاء عملائه" : "Everything your store needs for repeat visits"}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {benefits.map((b) => {
              const Icon = b.icon;
              return (
                <Card key={b.title} className="p-6 space-y-3 bg-white">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#123E5C]/10 text-[#123E5C]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-[#142431]">{b.title}</h3>
                  <p className="text-sm text-[#526575] leading-relaxed">{b.desc}</p>
                </Card>
              );
            })}
          </div>

          {/* Empty-safe verified social proof slots (hidden until verified merchant proof exists) */}
          <ApprovedMerchantLogosBar logos={[]} />
          <ApprovedTestimonialsSection items={[]} />
          <ApprovedCaseStudiesSection studies={[]} />
        </section>

        {/* 7. Transparent Pricing */}
        <section id="pricing" className="border-y border-[#E2E8F0] bg-white py-16">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <Badge variant="brand">{isAr ? "باقات Recall" : "Recall Pricing"}</Badge>
              <h2 className="text-section-heading text-[#142431]">
                {isAr ? "اشتراك شهري واضح لمحلك" : "Transparent monthly subscription"}
              </h2>
              <p className="text-sm text-[#526575]">
                {isAr
                  ? "التفعيل يتم عبر التحويل على InstaPay إلى 01122380962 والمراجعة اليدوية لإيصال التحويل."
                  : "Activation via InstaPay transfer to 01122380962 with manual receipt verification."}
              </p>
            </div>

            {publicPlans.length === 0 ? (
              <Card className="mx-auto max-w-md p-6 text-center text-sm text-[#526575]">
                {isAr
                  ? "لا توجد باقات منشورة حالياً. يمكنك تصميم بطاقتك ومعاينتها مجاناً."
                  : "No public plans are currently published. You can still preview your card for free."}
              </Card>
            ) : (
              <div
                className={`grid grid-cols-1 gap-6 ${
                  publicPlans.length >= 3
                    ? "md:grid-cols-3"
                    : publicPlans.length === 2
                      ? "md:grid-cols-2 max-w-4xl mx-auto"
                      : "max-w-md mx-auto"
                }`}
              >
                {publicPlans.map((plan) => {
                  const list = isAr ? plan.features_ar : plan.features;
                  return (
                    <Card
                      key={plan.code}
                      className="p-6 sm:p-8 border-[#123E5C] ring-1 ring-[#123E5C]/15 flex flex-col justify-between space-y-6"
                    >
                      <div className="space-y-6">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-lg font-bold text-[#142431]">
                              {isAr ? plan.name_ar : plan.name}
                            </h3>
                            <Badge variant="gold">
                              {isAr ? `${plan.price_egp} ج.م / شهر` : `${plan.price_egp} EGP / mo`}
                            </Badge>
                          </div>
                          <div className="mt-4 flex items-baseline gap-2">
                            <span className="text-4xl font-extrabold text-[#142431] text-financial-figure">
                              {plan.price_egp} {isAr ? "جنيه" : "EGP"}
                            </span>
                            <span className="text-xs text-[#526575]">
                              {isAr ? "/ شهر ميلادي" : "/ calendar month"}
                            </span>
                          </div>
                        </div>

                        <ul className="space-y-3 text-sm text-[#142431]">
                          {(list.length > 0
                            ? list
                            : [
                                "برنامج ولاء نشط لمحلك",
                                "تصميم مخصص باسم المحل والشعار والألوان",
                                "تسجيل العملاء بمسح رمز الـ QR بدون تطبيق",
                                "تسجيل الزيارات من موبايل الموظف (الكاشير)",
                              ]
                          ).map((feat) => (
                            <li key={feat} className="flex items-start gap-2">
                              <Check className="h-4 w-4 text-[#16805D] shrink-0 mt-0.5" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <Button asChild variant="primary" size="lg" className="w-full font-bold">
                        <Link href={`/signup?plan=${plan.code}`}>
                          {isAr ? "ابدأ الآن وأنشئ حساب محلك" : "Create Merchant Account"}
                        </Link>
                      </Button>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 8. FAQ Accordion */}
        <section id="faq" className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#123E5C]">
              <HelpCircle className="h-4 w-4" />
              <span>{isAr ? "الأسئلة الشائعة" : "Frequently Asked Questions"}</span>
            </div>
            <h2 className="text-section-heading text-[#142431]">
              {isAr ? "كل اللي ممكن تسأله قبل ما تبدأ" : "Common questions before you start"}
            </h2>
          </div>

          <div className="space-y-3">
            {faqs.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-[#E2E8F0] bg-white p-5 open:border-[#123E5C]/40"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-[#142431]">
                  <span>{item.q}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-[#526575] transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-xs text-[#526575] leading-relaxed border-t border-zinc-100 pt-3">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </section>

        {/* 9. Final Conversion CTA */}
        <section className="mx-auto max-w-5xl px-4 pb-16 sm:px-6 lg:px-8">
          <Card className="p-8 sm:p-10 bg-[#171D2B] text-white border-[#171D2B] text-center space-y-4">
            <h2 className="text-2xl font-bold sm:text-3xl">
              {isAr ? "جاهز تخلي زباينك يرجعولك تاني؟" : "Ready to bring customers back?"}
            </h2>
            <p className="text-sm text-slate-200 max-w-xl mx-auto">
              {isAr
                ? "ابدأ تكافئ زباينك من غير ما تغيّر طريقة شغلك — صمّم كارتك مجاناً، ولما تجهز شغّله بـ ٣٠٠ جنيه في الشهر."
                : "Design your card free first, then go live for 300 EGP/month."}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button asChild size="lg" variant="gold" className="font-bold">
                <a href="#designer">{isAr ? "اعمل برنامجك مجاناً" : "Create Your Program Free"}</a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-white/30 bg-transparent text-white hover:bg-white/10"
              >
                <Link href="/signup?plan=starter">
                  {isAr ? "افتح حساب لمحلك" : "Create Merchant Account"}
                </Link>
              </Button>
            </div>
          </Card>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E5E7EF] bg-white py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5C6378]">
          <div className="space-y-1.5 text-center sm:text-start">
            <div className="flex items-center justify-center sm:justify-start gap-2.5">
              <RecallLogo variant="horizontal" theme="light" size="sm" />
              <span className="text-[#E5E7EF]">•</span>
              <span className="font-semibold text-[#6555DC]">Less Setup. More Value.</span>
            </div>
            <p>
              الدعم الفني:{" "}
              <a href="mailto:mohmadyahmed04@gmail.com" className="underline hover:text-[#6555DC]">
                mohmadyahmed04@gmail.com
              </a>{" "}
              • InstaPay: 01122380962
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/demo" className="hover:text-[#6555DC]">
              شوف إزاي بيشتغل
            </Link>
            <Link href="/pricing" className="hover:text-[#6555DC]">
              الأسعار
            </Link>
            <Link href="/privacy" className="hover:text-[#6555DC]">
              الخصوصية
            </Link>
            <Link href="/terms" className="hover:text-[#6555DC]">
              الشروط والإلغاء
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
