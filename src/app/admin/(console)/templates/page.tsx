import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { AdminTemplatesClient } from "@/components/admin/admin-templates-client";

export const dynamic = "force-dynamic";

export default async function AdminTemplatesPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const { data: templates } = await supabase
    .from("card_templates")
    .select("id, slug, name, name_ar, category, is_active, sort_order")
    .order("sort_order", { ascending: true });

  return (
    <AdminTemplatesClient
      locale={locale}
      templates={(templates || []) as Array<{
        id: string;
        slug: string;
        name: string;
        name_ar: string;
        category: string;
        is_active: boolean;
        sort_order: number;
      }>}
    />
  );
}
