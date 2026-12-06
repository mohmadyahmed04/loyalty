import { getDictionary } from "@/lib/i18n/server";
import { getAuthContext } from "@/lib/auth/session";
import { SiteHeader } from "@/components/layout/site-header";
import { TemplateGallery } from "@/components/templates/template-gallery";

export default async function TemplatesPage() {
  const [{ locale }, auth] = await Promise.all([getDictionary(), getAuthContext()]);
  const isAr = locale === "ar";

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]">
      <SiteHeader locale={locale} auth={auth} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            {isAr ? "معرض قوالب بطاقات الولاء" : "Loyalty Card Template Gallery"}
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            {isAr
              ? "اختر قالباً حسب نشاطك التجاري وعدّل الألوان والخطوط والأختام وقواعد المكافآت في الاستوديو."
              : "Browse 13 structured templates tailored by industry. Customize every color, icon, font, and reward rule inside the Card Studio."}
          </p>
        </div>

        <TemplateGallery locale={locale} mode="public" />
      </main>
    </div>
  );
}
