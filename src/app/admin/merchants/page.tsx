import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  AdminOrganizationsClient,
  type OrgRow,
} from "@/components/admin/admin-organizations-client";

export const dynamic = "force-dynamic";

export default async function AdminMerchantsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const { data: orgs } = await supabase
    .from("organizations")
    .select("id, name, slug, category, status, migration_review_status, created_at")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <AdminOrganizationsClient
      locale={locale}
      organizations={(orgs || []) as OrgRow[]}
    />
  );
}
