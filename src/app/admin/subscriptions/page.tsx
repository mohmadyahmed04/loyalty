import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { AdminSubscriptionsClient } from "@/components/admin/admin-subscriptions-client";

export const dynamic = "force-dynamic";

export default async function AdminSubscriptionsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const { data: subs } = await supabase
    .from("subscriptions")
    .select(
      "id, organization_id, plan_code, status, trial_ends_at, current_period_ends_at, organization:organizations(name)",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <AdminSubscriptionsClient
      locale={locale}
      subscriptions={(subs || []).map((s) => {
        const orgObj = Array.isArray(s.organization) ? s.organization[0] : s.organization;
        return {
          id: s.id,
          organization_id: s.organization_id,
          organization_name: orgObj?.name || s.organization_id,
          plan_code: s.plan_code,
          status: s.status as "TRIAL" | "ACTIVE" | "EXPIRED" | "SUSPENDED",
          trial_ends_at: s.trial_ends_at,
          current_period_ends_at: s.current_period_ends_at,
        };
      })}
    />
  );
}
