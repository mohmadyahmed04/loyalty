import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { SettingsClient } from "@/components/dashboard/settings-client";
import type { BusinessCategory } from "@/lib/loyalty/types";

export const dynamic = "force-dynamic";

export default async function DashboardSettingsPage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const { data: branches } = await supabase
    .from("branches")
    .select("id, name, address, phone_e164, is_default")
    .eq("organization_id", auth.membership.organizationId)
    .eq("is_active", true)
    .order("is_default", { ascending: false });

  return (
    <SettingsClient
      locale={locale}
      organization={{
        id: auth.membership.organization.id,
        name: auth.membership.organization.name,
        slug: auth.membership.organization.slug,
        category: auth.membership.organization.category as BusinessCategory,
        logo_url: auth.membership.organization.logo_url,
        address: auth.membership.organization.address,
        phone_e164: auth.membership.organization.phone_e164,
        preferred_language: auth.membership.organization.preferred_language,
      }}
      branches={branches || []}
    />
  );
}
