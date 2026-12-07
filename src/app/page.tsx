import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Palette,
  QrCode,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  TrendingUp,
} from "lucide-react";
import { getDictionary } from "@/lib/i18n/server";
import { getAuthContext } from "@/lib/auth/session";
import { BRAND_CONFIG } from "@/config/brand";
import { CATEGORY_LABELS, SYSTEM_CARD_TEMPLATES } from "@/lib/loyalty/templates";
import { BUSINESS_CATEGORIES } from "@/lib/loyalty/types";
import { SiteHeader } from "@/components/layout/site-header";
import { InteractiveHeroPreview } from "@/components/landing/interactive-hero-preview";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default async function HomePage() {
  const [{ locale, t }, auth] = await Promise.all([getDictionary(), getAuthContext()]);
  const isAr = locale === "ar";
  const featuredTemplates = SYSTEM_CARD_TEMPLATES.slice(0, 3);

  const steps = isAr
    ? [
        {
          icon: Palette,
          title: "١. صمّم بطاقتك واختر القالب",
          desc: "اختر من ١٣ قالباً احترافياً وعدّل الألوان والشعار والأختام بالمعاينة الحية.",
        },
        {
          icon: QrCode,
          title: "٢. انشر واحصل على رمز QR فوري",
          desc: "احصل فوراً على رابط تسجيل عام وملصق QR جاهز للطباعة على الكاشير.",
        },
        {
          icon: ScanLine,
          title: "٣. امنح الأختام وكافئ العملاء",
          desc: "يمسح العميل الرمز للتسجيل خلال ثوانٍ، ويمسح الموظف البطاقة لتسجيل كل زيارة واستبدال المكافآت.",
        },
      ]
    : [
        {
          icon: Palette,
          title: "1. Design your card & offer",
          desc: "Pick an industry template, customize your brand colors and stamp icons, and set how many visits earn a reward.",
        },
        {
          icon: QrCode,
          title: "2. Publish your QR & link",
          desc: "Generate your branded customer signup page and printable counter QR display in one click.",
        },
        {
          icon: ScanLine,
          title: "3. Scan, stamp & reward",
          desc: "Customers open their personal web loyalty card immediately—no app download needed. Staff scan from any phone.",
        },
      ];

  const benefits = isAr
    ? [
        {
          icon: Smartphone,
          title: "بدون تحميل تطبيق",
          desc: "تعمل بطاقة العميل فوراً على متصفح الهاتف مع إمكانية إضافتها للشاشة الرئيسية.",
        },
        {
          icon: ShieldCheck,
          title: "سجل معاملات محمي ضد التكرار",
          desc: "كل ختم ومكافأة يُسجّل بمعاملة ذرية آمنة تمنع التلاعب أو الاستبدال المزدوج.",
        },
        {
          icon: Store,
          title: "جاهز للعمل من أول يوم",
          desc: "إنشاء ذاتي بالكامل بدون فريق تقني أو تعقيدات برمجية أو أجهزة خاصة.",
        },
        {
          icon: TrendingUp,
          title: "متابعة الزيارات المتكررة",
          desc: "اعرف العملاء العائدين ومعدل الزيارات المتكررة والمكافآت المصروفة لحظياً.",
        },
      ]
    : [
        {
          icon: Smartphone,
          title: "Zero app downloads required",
          desc: "Customers receive an instant mobile web card they can bookmark or add to their home screen.",
        },
        {
          icon: ShieldCheck,
          title: "Tamper-proof stamp ledger",
          desc: "Every visit and redemption is protected by server-side authorization and idempotency keys.",
        },
        {
          icon: Store,
          title: "Built for physical counters",
          desc: "Staff scan customer QR passes directly from any phone camera with browser-based ZXing scanning.",
        },
        {
          icon: TrendingUp,
          title: "Measure real repeat visits",
          desc: "Track enrolled members, returning visitors, earned rewards, and redemptions from your dashboard.",
        },
      ];

  const faqs = isAr
    ? [
        {
          q: "هل يحتاج العملاء إلى تنزيل تطبيق أو إنشاء كلمة مرور؟",
          a: "لا. يسجل العميل برقم هاتفه واسمه الأول عبر رمز QR ويحصل فوراً على رابط بطاقته الشخصية على المتصفح.",
        },
        {
          q: "هل يمكن للموظفين مسح بطاقات العملاء دون الوصول لإعدادات العمل؟",
          a: "نعم. حسابات الموظفين تصل فقط إلى الماسح وسجل المعاملات المسموح به دون رؤية الاشتراكات أو الإعدادات الحساسة.",
        },
        {
          q: "ماذا يحدث عند تعديل قواعد المكافأة بعد النشر؟",
          a: "يُنشئ النظام إصداراً جديداً للبرنامج مع حماية تقدم العملاء الحاليين ومكافآتهم المكتسبة.",
        },
        {
          q: "هل يدعم النظام اللغة العربية والإنجليزية؟",
          a: "نعم، يدعم النظام اللغتين العربية (RTL) والإنجليزية (LTR) بالكامل في لوحة التاجر وصفحات العملاء.",
        },
      ]
    : [
        {
          q: "Do customers need to download an app or remember a password?",
          a: "No. Customers scan your counter QR code, enter their name and phone number once, and receive their live digital card link immediately.",
        },
        {
          q: "Can my staff scan cards without accessing billing or business settings?",
          a: "Yes. Staff accounts are scoped strictly to the counter scanner, bounded customer lookup, and permitted transaction history.",
        },
        {
          q: "What happens if I update my stamp target after publishing?",
          a: "Visual design edits update your live card right away, while reward rule changes create a new program version so existing customers keep their progress and earned rewards.",
        },
        {
          q: "Does Loyalty Studio work in both English and Arabic?",
          a: "Yes. Both merchant studio tools and customer cards support English LTR and Arabic RTL with dedicated typography.",
        },
      ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]">
      <SiteHeader locale={locale} auth={auth} />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-zinc-200/70 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
              <div className="lg:col-span-6 space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/70 px-3.5 py-1 text-xs font-semibold text-indigo-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t.hero.eyebrow}</span>
                </div>

                <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl lg:text-[3.25rem] lg:leading-[1.1]">
                  {t.hero.headline}
                </h1>

                <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                  {t.hero.subtitle}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button asChild size="lg" variant="primary" className="shadow-md shadow-indigo-600/15">
                    <Link href="/apply">
                      {t.hero.ctaPrimary}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <Link href="/templates">{t.hero.ctaSecondary}</Link>
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {isAr ? "باقة Starter — ٣٠٠ ج.م / شهر" : "Starter Plan — 300 EGP / month"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {isAr ? "بدون تعقيد تقني" : "No technical setup"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {isAr ? "جاهز للهاتف فوراً" : "Mobile-first digital cards"}
                  </span>
                </div>
              </div>

              <div className="lg:col-span-6">
                <InteractiveHeroPreview locale={locale} />
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {isAr ? "من الفكرة إلى أول عميل في ٣ خطوات" : "From idea to live counter QR in 3 steps"}
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              {isAr
                ? "مسار مبسط مصمم لأصحاب الأنشطة التجارية بدون أي خبرة برمجية."
                : "A self-service flow built for busy owners—design, offer, publish, and start rewarding."}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {steps.map((step) => {
              const Icon = step.icon;
              return (
                <Card key={step.title} className="p-6">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-slate-900">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.desc}</p>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Template Examples */}
        <section className="border-y border-zinc-200/70 bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  {isAr ? "قوالب جاهزة قابلة للتخصيص بالكامل" : "Editable templates crafted for local brands"}
                </h2>
                <p className="mt-2 text-sm text-slate-600 sm:text-base">
                  {isAr
                    ? "كل قالب يتيح تعديل الألوان والشعار والخطوط وشكل الأختام وقواعد المكافآت."
                    : "Every template uses structured, editable design tokens—never static background images."}
                </p>
              </div>
              <Button asChild variant="outline">
                <Link href="/templates">
                  {isAr ? "عرض جميع القوالب (١٣)" : "Browse all 13 templates"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
              {featuredTemplates.map((tpl) => (
                <div
                  key={tpl.slug}
                  className="rounded-2xl border border-zinc-200/80 bg-[#FAFAFA] p-4 flex flex-col justify-between"
                >
                  <LoyaltyCardPreview
                    design={tpl.defaultDesignConfig}
                    offer={tpl.defaultOfferConfig}
                    filledStamps={Math.floor(tpl.defaultOfferConfig.requiredVisits / 2)}
                    compact
                    locale={locale}
                  />
                  <div className="mt-4 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {isAr ? tpl.nameAr : tpl.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {CATEGORY_LABELS[tpl.category][locale]}
                      </p>
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/subscribe?plan=starter&template=${tpl.slug}`}>
                        {isAr ? "اشترك الآن" : "Subscribe Now"}
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Supported Business Categories */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {isAr ? "مصمم لمختلف الأنشطة التجارية" : "Built for every brick-and-mortar business"}
          </h2>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {BUSINESS_CATEGORIES.map((cat) => (
              <span
                key={cat}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-2xs"
              >
                {CATEGORY_LABELS[cat][locale]}
              </span>
            ))}
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {benefits.map((b) => {
              const Icon = b.icon;
              return (
                <Card key={b.title} className="p-5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-100 text-slate-900">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-slate-900">{b.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{b.desc}</p>
                </Card>
              );
            })}
          </div>
        </section>

        {/* FAQ */}
        <section className="border-t border-zinc-200/70 bg-white py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-center">
              {isAr ? "الأسئلة الشائعة" : "Frequently asked questions"}
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {faqs.map((item) => (
                <Card key={item.q} className="p-5 bg-[#FAFAFA]">
                  <h3 className="text-sm font-semibold text-slate-900">{item.q}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.a}</p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Final Sign-up CTA */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-slate-900 px-6 py-12 text-center text-white sm:px-12">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {isAr ? "جاهز لإطلاق بطاقة الولاء الخاصة بك؟" : "Ready to launch your digital stamp card?"}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-slate-300 sm:text-base">
              {isAr
                ? "قدّم بطلب الانضمام على باقة Starter (٣٠٠ ج.م/شهر) وصمم بطاقتك فور تأكيد الدفع."
                : "Apply for Starter (300 EGP/month), verify your InstaPay payment, and launch your counter QR today."}
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Button asChild size="lg" variant="primary">
                <Link href="/apply">
                  {t.hero.ctaPrimary}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 bg-white py-8 text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <span className="font-semibold text-slate-800">
            {isAr ? BRAND_CONFIG.productNameAr : BRAND_CONFIG.productName}
          </span>
          <div className="flex items-center gap-6">
            <Link href="/templates" className="hover:text-slate-900">
              {t.nav.templates}
            </Link>
            <Link href="/pricing" className="hover:text-slate-900">
              {t.nav.pricing}
            </Link>
            <Link href="/login" className="hover:text-slate-900">
              {t.nav.login}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
