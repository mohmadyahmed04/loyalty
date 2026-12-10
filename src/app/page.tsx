import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Coffee,
  Croissant,
  HelpCircle,
  Lock,
  Palette,
  QrCode,
  ScanLine,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Users,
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
import { RoiCalculator } from "@/components/landing/roi-calculator";
import { LandingFunnelTracker } from "@/components/landing/landing-funnel-tracker";
import {
  ApprovedCaseStudiesSection,
  ApprovedMerchantLogosBar,
  ApprovedTestimonialsSection,
} from "@/components/landing/social-proof-slots";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "RECALL — خلي عميلك يرجعلك تاني | منصة الاحتفاظ بالعملاء وبرامج الولاء في مصر",
  description:
    "صمم برنامج الولاء الخاص بمحلك، كافئ عملاءك على زياراتهم، واعرف مين بيرجعلك باستمرار بدون تطبيق إضافي — باقة Starter بـ 300 جنيه شهرياً عبر InstaPay.",
  openGraph: {
    title: "RECALL — مش المهم عميلك يشتري منك مرة، المهم إنه يرجعلك",
    description:
      "منصة الاحتفاظ بالعملاء لأصحاب الكافيهات والمطاعم ومحلات الملابس والأحذية والمخابز في مصر.",
    locale: "ar_EG",
    type: "website",
  },
};

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ locale }, auth] = await Promise.all([getDictionary(), getAuthContext()]);

  let publicPlans: Array<{
    code: string;
    name: string;
    name_ar: string;
    price_egp: number;
    features_ar: string[];
  }> = BRAND_CONFIG.plans.map((p) => ({
    code: p.code,
    name: p.name,
    name_ar: p.nameAr,
    price_egp: p.priceEgp,
    features_ar: [...p.featuresAr],
  }));

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("plans")
      .select("code, name, name_ar, price_egp, features_ar")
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
      }));
    }
  } catch {
    // Fallback to BRAND_CONFIG
  }

  const problems = [
    {
      title: "العميل بيشتري مرة وينسى المحل",
      desc: "بتصرف على الإعلانات والديكور عشان العميل ييجي أول مرة، لكن بعد ما يخرج مفيش سبب يخليه يختارك المرة الجاية.",
    },
    {
      title: "كروت الورق بتضيع أو تتزور",
      desc: "الكارت الورقي بيتنسي أو يضيع، وسهل أي حد يختمه، ومبيديكش أي بيانات عن عملائك.",
    },
    {
      title: "مفيش وقت أو ميزانية لتطبيق موبايل",
      desc: "العميل مش هيحمّل تطبيق لمحل واحد، وتكلفة بناء تطبيق خاص أو أنظمة نقاط بيع معقدة عالية جداً.",
    },
  ];

  const benefits = [
    {
      icon: Smartphone,
      title: "بطاقة ولاء على موبايل العميل بدون تطبيق إضافي",
      desc: "العميل بيسجل في ١٠ ثوانٍ من متصفح الموبايل وبطاقته ورمز الـ QR الخاص بيه يفضلوا محفوظين معاه.",
    },
    {
      icon: ShieldCheck,
      title: "نظام يحمي زيارات العملاء ومكافآتهم من التلاعب",
      desc: "العميل مينفعش يضيف زيارات لنفسه، وكل زيارة ومكافأة متسجلة بسجل محمي غير قابل للتعديل.",
    },
    {
      icon: Lock,
      title: "الموظفين المصرح لهم بس يقدروا يسجلوا الزيارات",
      desc: "تقدر تضيف حسابات للكاشير أو الموظفين عشان يمسحوا بطاقة العميل من أي موبايل في المحل.",
    },
    {
      icon: CheckCircle2,
      title: "منع تسجيل نفس الزيارة بالغلط أكتر من مرة",
      desc: "النظام بيمنع تكرار تسجيل نفس الزيارة مرتين ورا بعض بالخطأ أو عند ضعف الإنترنت.",
    },
    {
      icon: BarChart3,
      title: "اعرف مين عملاءك ومين بيرجعلك باستمرار",
      desc: "تابع عدد العملاء المسجلين، الزيارات المتكررة، والمكافآت المستبدلة مباشرة من لوحة التاجر.",
    },
    {
      icon: Palette,
      title: "تصميم باسم محلك وألوانك وشعارك",
      desc: "بطاقة ولاء تعكس هوية محلك وتفضل قدام عين عميلك في كل زيارة.",
    },
  ];

  const steps = [
    {
      icon: Palette,
      title: "١. صمّم بطاقة محلك في دقائق",
      desc: "اكتب اسم المحل، اختر ألوانك وشعارك، وحدد عدد الزيارات والمكافأة المناسبة لعملائك.",
    },
    {
      icon: QrCode,
      title: "٢. اطبع رمز الـ QR على الكاشير",
      desc: "أول ما تفعل اشتراكك وتنشر البرنامج، بيطلعلك QR جاهز للطباعة يمسحه العميل ويسجل نفسه.",
    },
    {
      icon: ScanLine,
      title: "٣. امسح البطاقة وكافئ العميل",
      desc: "في كل زيارة، الموظف يمسح QR العميل فتتضاف الزيارة فوراً، ولما يكتمل العدد يأخذ مكافأته.",
    },
  ];

  const useCases = [
    { icon: Coffee, title: "الكافيهات والقهوة", offer: "مثال: اشتري ٦ مشروبات وخد السابع مجاناً" },
    { icon: Utensils, title: "المطاعم والوجبات السريعة", offer: "مثال: ٥ زيارات ووجبة أو خصم خاص" },
    { icon: ShoppingBag, title: "محلات الملابس والأحذية", offer: "مثال: ٣ زيارات شراء وخصم ٢٠٪ على القطعة الرابعة" },
    { icon: Croissant, title: "المخابز والحلويات", offer: "مثال: ٧ طلبات وعلبة حلويات هدية" },
    { icon: Store, title: "السوبرماركت والتجزئة", offer: "مثال: مكافأة للعملاء المتكررين كل شهر" },
  ];

  const faqs = [
    {
      q: "هل العميل يحتاج لتحميل تطبيق على موبايله؟",
      a: "لا، العميل لا يحتاج لتحميل أي تطبيق. بمجرد مسح رمز الـ QR الخاص بمحلك، يفتح متصفح الموبايل ويسجل اسمه ورقمه وتظهر بطاقته الدائمة فوراً.",
    },
    {
      q: "هل أستطيع تجربة النظام وتصميم البطاقة قبل الدفع؟",
      a: "نعم، يمكنك تصميم بطاقة محلك بالكامل مجاناً في هذه الصفحة وتجربة رحلة العميل والكاشير في المحاكاة التفاعلية. وعندما تقرر التفعيل، يتم استيراد تصميمك المحفوظ مباشرة بعد موافقة الدفع.",
    },
    {
      q: "كيف يتم الاشتراك والدفع، وكم مدة التفعيل؟",
      a: "قيمة الباقة الأساسية (Starter) ٣٠٠ جنيه شهرياً. تقدم طلب الاشتراك ثم تحوّل المبلغ عبر InstaPay إلى رقم الموبايل 01122380962 وترفع صورة الإيصال. تتم مراجعة التحويل يدوياً من إدارة المنصة، وبمجرد التأكيد يصلك رابط تفعيل حسابك.",
    },
    {
      q: "كيف يسجّل الموظفون زيارات العملاء؟",
      a: "من داخل لوحة التاجر يمكنك إضافة حساب موظف (كاشير). يفتح الموظف شاشة الماسح من أي موبايل أو تابلت في المحل ويمسح رمز الـ QR الخاص بالعميل لتسجيل الزيارة أو تسليم المكافأة.",
    },
    {
      q: "هل يستطيع العميل إضافة زيارات لنفسه أو التلاعب بالبطاقة؟",
      a: "لا، بطاقة العميل للعرض فقط. تسجيل الزيارات واستبدال المكافآت لا يتم إلا من خلال حساب موظف أو مالك مسجّل ومصرح له من قِبل محلك.",
    },
    {
      q: "ماذا لو غيّر العميل موبايله أو أضاع رابط بطاقته؟",
      a: "بطاقة العميل وبياناته محفوظة بأمان. يستطيع استرجاع بطاقته برقم الموبايل مع الرمز السري (PIN) الذي اختاره، أو بطلب رمز استرجاع سريع من الكاشير داخل المحل (صالح لمدة ١٥ دقيقة).",
    },
    {
      q: "هل يمكنني تعديل تصميم البطاقة أو شروط المكافأة لاحقاً؟",
      a: "نعم، يمكنك تعديل ألوان البطاقة والشعار ونص العرض في أي وقت. وعند تغيير عدد الزيارات المطلوبة، يتم إصدار نسخة محدثة مع حماية تقدم العملاء الحاليين في دورتهم القائمة.",
    },
    {
      q: "كيف ألغي الاشتراك، وماذا يحدث عند انتهائه؟",
      a: "الاشتراك شهري بدون التزامات أو عقود سنوية، ويمكنك التوقف عن التجديد في أي وقت. عند انتهاء الاشتراك تتوقف إضافة الزيارات وتسجيل العملاء الجدد مؤقتاً مع بقاء جميع بيانات عملائك وبطاقاتهم محفوظة لحين التجديد.",
    },
    {
      q: "هل بيانات محلي وعملائي محمية؟",
      a: "نعم، بيانات كل محل معزولة تماماً في قاعدة البيانات ولا يمكن لأي تاجر آخر الاطلاع على عملائك أو أرقامهم، وإيصالات الدفع تُحفظ في مساحة خاصة لمدير المنصة فقط.",
    },
    {
      q: "ما هي سياسة الاسترداد (Refund Policy)؟",
      a: "نظراً لأن التفعيل يتم بعد التحقق اليدوي من التحويل البنكي لكل طلب، تُراجع حالات التحويل بالخطأ أو طلبات الاسترداد بشكل فردي بالتواصل المباشر مع الدعم الفني قبل إتمام التفعيل.",
    },
    {
      q: "كيف أتواصل مع الدعم الفني؟",
      a: "يمكنك التواصل مباشرة مع إدارة المنصة عبر البريد الإلكتروني: mohmadyahmed04@gmail.com.",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)]" dir="rtl">
      <LandingFunnelTracker />
      <SiteHeader locale={locale} auth={auth} />

      <main className="flex-1">
        {/* 1. Hero Section */}
        <section className="relative overflow-hidden border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-18 lg:px-8">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
              <div className="lg:col-span-6 space-y-5">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#123E5C]/20 bg-[#123E5C]/6 px-3.5 py-1 text-xs font-semibold text-[#123E5C]">
                  <span className="h-2 w-2 rounded-full bg-[#E4AD45]" aria-hidden="true" />
                  <span>خلي عميلك يرجعلك تاني</span>
                </div>

                <h1 className="text-3xl font-extrabold tracking-tight text-[#142431] sm:text-5xl lg:leading-[1.2]">
                  مش المهم عميلك يشتري منك مرة، المهم إنه يرجعلك.
                </h1>

                <p className="text-base leading-relaxed text-[#142431]/85 sm:text-lg">
                  صمم برنامج ولاء لمحلك، كافئ عملاءك على زياراتهم، واعرف مين بيرجعلك باستمرار.
                </p>

                <p className="text-sm text-[#64748B]">
                  كل زيارة بداية لزيارة تانية — بطاقة ولاء رقمية باسم محلك على موبايل العميل بدون أي تطبيق إضافي.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button asChild size="lg" variant="primary" className="shadow-sm">
                    <a href="#designer">
                      <span>صمم بطاقة محلك مجانًا</span>
                      <ArrowLeft className="h-4 w-4" />
                    </a>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <a href="#demo">جرب النظام</a>
                  </Button>
                </div>

                <p className="text-xs text-[#64748B] pt-1">
                  ✓ التصميم والتجربة مجانية للمعاينة — تفعيل البرنامج واستقبال العملاء الفعليين بـ ٣٠٠ جنيه شهرياً عبر InstaPay.
                </p>
              </div>

              <div className="lg:col-span-6">
                <InteractiveHeroPreview locale="ar" />
              </div>
            </div>
          </div>
        </section>

        {/* 2. Merchant Problem Awareness */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <Badge variant="neutral">ليه معظم المحلات بتخسر العميل بعد أول زيارة؟</Badge>
            <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              البيع لعميل جديد أصعب وأغلى من إنك تحافظ على عميلك الحالي
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            {problems.map((item) => (
              <Card key={item.title} className="p-6 space-y-2 bg-white">
                <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* 3. Product Benefits */}
        <section className="border-y border-zinc-200/70 bg-white py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl space-y-2">
              <Badge variant="indigo">مصمم لأصحاب المحلات في مصر</Badge>
              <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                كل اللي تحتاجه عشان تحوّل الزائر العابر لعميل دائم
              </h2>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {benefits.map((b) => {
                const Icon = b.icon;
                return (
                  <Card key={b.title} className="p-6 space-y-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{b.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{b.desc}</p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. How It Works */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              كيف يعمل RECALL في ٣ خطوات بسيطة؟
            </h2>
            <p className="text-sm text-slate-600">بدون أي خبرة تقنية أو أجهزة إضافية.</p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {steps.map((step) => {
              const Icon = step.icon;
              return (
                <Card key={step.title} className="p-6 space-y-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{step.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
                </Card>
              );
            })}
          </div>
        </section>

        {/* 5. Interactive Loyalty Card Designer */}
        <section id="designer" className="border-y border-zinc-200/70 bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                صمّم بطاقة محلك وشاهدها على الموبايل قبل ما تشترك
              </h2>
              <p className="text-sm text-slate-600">
                عدّل الاسم واللون والمكافأة، وسيُحفظ تصميمك تلقائياً لاستيراده فور تفعيل حسابك.
              </p>
            </div>
            <PublicCardDesigner />
          </div>
        </section>

        {/* 6. Interactive Product Demo */}
        <section id="demo" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              شاهد تجربة العميل والكاشير على الطبيعة
            </h2>
            <p className="text-sm text-slate-600">
              محاكاة كاملة لرحلة العميل من مسح الكود حتى استبدال المكافأة.
            </p>
          </div>
          <InteractiveProductDemo />
        </section>

        {/* 7. Merchant Dashboard Preview */}
        <section className="border-y border-zinc-200/70 bg-white py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <Badge variant="neutral">معاينة توضيحية للوحة التاجر</Badge>
                <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                  لوحة تحكم واضحة تتابع منها محلك في ثوانٍ
                </h2>
                <p className="text-sm text-slate-600">
                  تظهر لك بعد التفعيل أرقام عملائك الحقيقية، العملاء المتكررين، وسجل الزيارات والمكافآت.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: "العملاء المسجلون", value: "مباشر من القاعدة", icon: Users },
                { label: "الزيارات المؤكدة", value: "بدون تكرار", icon: ScanLine },
                { label: "معدل العودة", value: "تتبع المتكررين", icon: BarChart3 },
                { label: "المكافآت المصروفة", value: "سجل كامل", icon: Sparkles },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <Card key={card.label} className="p-5 bg-zinc-50 border-zinc-200">
                    <div className="flex items-center justify-between text-slate-500">
                      <span className="text-xs font-medium">{card.label}</span>
                      <Icon className="h-4 w-4 text-indigo-600" />
                    </div>
                    <p className="mt-2 text-lg font-bold text-slate-900">{card.value}</p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 8. ROI Calculator */}
        <section id="roi" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <RoiCalculator />
        </section>

        {/* 9. Business Use Cases */}
        <section className="border-y border-zinc-200/70 bg-white py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                مناسب لكل نشاط بيعتمد على تكرار زيارة العميل
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {useCases.map((u) => {
                const Icon = u.icon;
                return (
                  <Card key={u.title} className="p-5 space-y-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{u.title}</h3>
                    <p className="text-xs text-slate-600">{u.offer}</p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 10. Authentic Trust & Product Proof (Zero fake testimonials/logos) */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-6">
          <div className="max-w-2xl space-y-2">
            <Badge variant="indigo">شفافية كاملة في الإطلاق</Badge>
            <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              وضوح في السعر، الدفع، وحماية بيانات محلك
            </h2>
            <p className="text-sm text-slate-600">
              بدل وعود تسويقية مبالغ فيها، تقدر تجرب النظام بنفسك قبل ما تدفع جنيه واحد.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card className="p-5 space-y-1.5">
              <h3 className="text-sm font-bold text-slate-900">سعر واحد واضح</h3>
              <p className="text-xs text-slate-600">
                ٣٠٠ جنيه شهرياً بدون مصاريف خفية أو عقود سنوية إلزامية.
              </p>
            </Card>
            <Card className="p-5 space-y-1.5">
              <h3 className="text-sm font-bold text-slate-900">مراجعة يدوية لكل تحويل</h3>
              <p className="text-xs text-slate-600">
                كل تحويل عبر InstaPay إلى 01122380962 بيتراجع يدوياً قبل التفعيل لضمان أمان حسابك.
              </p>
            </Card>
            <Card className="p-5 space-y-1.5">
              <h3 className="text-sm font-bold text-slate-900">دعم فني مباشر</h3>
              <p className="text-xs text-slate-600">
                تواصل مباشر مع فريق المنصة عبر mohmadyahmed04@gmail.com في أي وقت.
              </p>
            </Card>
          </div>

          {/* Reusable slots stay hidden until genuine approved merchant proof exists */}
          <ApprovedMerchantLogosBar logos={[]} />
          <ApprovedTestimonialsSection items={[]} />
          <ApprovedCaseStudiesSection studies={[]} />
        </section>

        {/* 11. Pricing */}
        <section id="pricing" className="border-y border-zinc-200/70 bg-white py-16">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <Badge variant="indigo">باقات Recall</Badge>
              <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                اشتراك شهري بسيط لمحلك
              </h2>
              <p className="text-sm text-slate-600">
                التفعيل يتم عبر التحويل على InstaPay إلى 01122380962 والمراجعة اليدوية لإيصال التحويل.
              </p>
            </div>

            {publicPlans.length === 0 ? (
              <Card className="mx-auto max-w-md p-6 text-center text-sm text-slate-600">
                لا توجد باقات معروضة حالياً. يمكنك تصميم بطاقتك ومعاينتها مجاناً.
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
                {publicPlans.map((plan) => (
                  <Card
                    key={plan.code}
                    className="p-6 sm:p-8 border-indigo-600 ring-1 ring-indigo-600/20 flex flex-col justify-between space-y-6"
                  >
                    <div className="space-y-6">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-lg font-bold text-slate-900">{plan.name_ar}</h3>
                          <Badge variant="indigo">{plan.price_egp} جنيه / شهر</Badge>
                        </div>
                        <div className="mt-4 flex items-baseline gap-2">
                          <span className="text-4xl font-bold text-slate-900 tabular-nums">
                            {plan.price_egp} جنيه
                          </span>
                          <span className="text-xs text-slate-500">/ شهر ميلادي</span>
                        </div>
                      </div>

                      <ul className="space-y-3 text-sm text-slate-700">
                        {(plan.features_ar.length > 0
                          ? plan.features_ar
                          : [
                              "برنامج ولاء نشط لمحلك",
                              "تصميم مخصص باسم المحل والشعار والألوان",
                              "تسجيل العملاء بمسح رمز الـ QR بدون تطبيق",
                              "تسجيل الزيارات من موبايل الموظف (الكاشير)",
                            ]
                        ).map((feat) => (
                          <li key={feat} className="flex items-start gap-2">
                            <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Button asChild variant="primary" size="lg" className="w-full">
                      <Link href={`/signup?plan=${plan.code}`}>ابدأ الآن وأنشئ حساب محلك</Link>
                    </Button>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 12. Commercial FAQ */}
        <section id="faq" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
              <HelpCircle className="h-4 w-4" />
              <span>الأسئلة الشائعة</span>
            </div>
            <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              كل اللي ممكن تسأله قبل ما تبدأ
            </h2>
          </div>

          <div className="space-y-3">
            {faqs.map((item) => (
              <Card key={item.q} className="p-5 space-y-1.5">
                <h3 className="text-sm font-bold text-slate-900">{item.q}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{item.a}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* 13. Final Conversion CTA */}
        <section className="mx-auto max-w-5xl px-4 pb-16 sm:px-6 lg:px-8">
          <Card className="p-8 sm:p-10 bg-[#123E5C] text-white border-[#142431] text-center space-y-4">
            <h2 className="text-2xl font-bold sm:text-3xl">
              جاهز تخلي عملاءك يرجعولك تاني؟
            </h2>
            <p className="text-sm text-slate-200 max-w-xl mx-auto">
              صمّم بطاقة محلك أو قدّم طلب الاشتراك الآن وابدأ في دقائق مقابل ٣٠٠ جنيه شهرياً.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button asChild size="lg" variant="gold">
                <Link href="/signup?plan=starter">فعّل اشتراك محلك الآن</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-white/25 bg-transparent text-white hover:bg-white/10">
                <a href="#designer">صمم البطاقة مجاناً أولاً</a>
              </Button>
            </div>
          </Card>
        </section>
      </main>

      {/* 14. Footer */}
      <footer className="border-t border-[#E2E8F0] bg-white py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
          <div className="space-y-1.5 text-center sm:text-start">
            <div className="flex items-center justify-center sm:justify-start gap-2.5">
              <RecallLogo variant="horizontal" theme="light" size="sm" />
              <span className="text-[#E2E8F0]">•</span>
              <span className="font-semibold text-[#123E5C]">كل زيارة بداية لزيارة تانية</span>
            </div>
            <p>
              الدعم الفني:{" "}
              <a href="mailto:mohmadyahmed04@gmail.com" className="underline hover:text-[#123E5C]">
                mohmadyahmed04@gmail.com
              </a>{" "}
              • InstaPay: 01122380962
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/demo" className="hover:text-[#123E5C]">
              جرّب النظام
            </Link>
            <Link href="/pricing" className="hover:text-[#123E5C]">
              الأسعار
            </Link>
            <Link href="/privacy" className="hover:text-[#123E5C]">
              الخصوصية
            </Link>
            <Link href="/terms" className="hover:text-[#123E5C]">
              الشروط والإلغاء
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
