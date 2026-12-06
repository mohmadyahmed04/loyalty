import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { AdminOrganizationsClient } from "@/components/admin/admin-organizations-client";

export const dynamic = "force-dynamic";

export default async function AdminOrganizationsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const { data: orgs } = await supabase
    .from("organizations")
    .select("id, name, slug, category, status, created_at")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <AdminOrganizationsClient
      locale={locale}
      organizations={(orgs || []) as Array<{
        id: string;
        name: string;
        slug: string;
        category: string;
        status: "ACTIVE" | "SUSPENDED";
        created_at: string;
      }>}
    />
  );
}
