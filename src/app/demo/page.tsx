import type { Metadata } from "next";
import { getAuthContext } from "@/lib/auth/session";
import { getDictionary } from "@/lib/i18n/server";
import { SiteHeader } from "@/components/layout/site-header";
import { InteractiveProductDemo } from "@/components/landing/interactive-product-demo";
import { PublicCardDesigner } from "@/components/landing/public-card-designer";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "جرّب نظام RECALL | محاكاة تفاعلية لبرنامج الولاء",
  description:
    "جرّب تسجيل العميل، بطاقة الولاء على الموبايل، مسح الموظف للـ QR، واستبدال المكافآت في محاكاة تفاعلية قبل الاشتراك.",
};

export default async function PublicDemoPage() {
  const [{ locale }, auth] = await Promise.all([getDictionary(), getAuthContext()]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]" dir="rtl">
      <SiteHeader locale={locale} auth={auth} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 lg:px-8 space-y-12">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-bold text-slate-900">
            جرّب نظام الاحتفاظ بالعملاء خطوة بخطوة
          </h1>
          <p className="text-sm text-slate-600">
            هذه تجربة تفاعلية ببيانات افتراضية لتشاهد بنفسك سهولة استخدام RECALL للعميل وللكاشير قبل الاشتراك.
          </p>
        </div>

        <InteractiveProductDemo />
        <PublicCardDesigner />
      </main>
    </div>
  );
}
