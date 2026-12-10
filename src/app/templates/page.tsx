import { getDictionary } from "@/lib/i18n/server";
import { getAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { SYSTEM_CARD_TEMPLATES } from "@/lib/loyalty/templates";
import type { BusinessCategory, CardDesignConfig, CardTemplateDefinition, LoyaltyOfferConfig } from "@/lib/loyalty/types";
import { SiteHeader } from "@/components/layout/site-header";
import { TemplateGallery } from "@/components/templates/template-gallery";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const [{ locale }, auth] = await Promise.all([getDictionary(), getAuthContext()]);
  const isAr = locale === "ar";

  let templates: CardTemplateDefinition[] = SYSTEM_CARD_TEMPLATES;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("card_templates")
      .select(
        "id, slug, name, name_ar, category, description, description_ar, sort_order, default_design_config, default_offer_config",
      )
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (!error && data) {
      templates = data.map((t) => ({
        id: t.id,
        slug: t.slug,
        name: t.name,
        nameAr: t.name_ar,
        category: t.category as BusinessCategory,
        description: t.description ?? "",
        descriptionAr: t.description_ar ?? "",
        sortOrder: t.sort_order ?? 0,
        defaultDesignConfig: t.default_design_config as CardDesignConfig,
        defaultOfferConfig: t.default_offer_config as LoyaltyOfferConfig,
      }));
    }
  } catch {
    // Fallback to SYSTEM_CARD_TEMPLATES
  }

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
              : "Browse structured templates tailored by industry. Customize every color, icon, font, and reward rule inside the Card Studio."}
          </p>
        </div>

        <TemplateGallery locale={locale} templates={templates} mode="public" />
      </main>
    </div>
  );
}
