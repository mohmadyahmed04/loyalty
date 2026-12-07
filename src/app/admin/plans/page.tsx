import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { AdminPlansClient, type AdminPlanRow } from "@/components/admin/admin-plans-client";

export const dynamic = "force-dynamic";

export default async function AdminPlansPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const { data } = await supabase
    .from("plans")
    .select("id, code, name, name_ar, price_egp, currency, billing_period_months, max_loyalty_programs, max_branches, is_active, is_public")
    .order("sort_order", { ascending: true });

  return (
    <AdminPlansClient
      locale={locale}
      plans={(data || []).map((p) => ({ ...p, price_egp: Number(p.price_egp) })) as AdminPlanRow[]}
    />
  );
}
