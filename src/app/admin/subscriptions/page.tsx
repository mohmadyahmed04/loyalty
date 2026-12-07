import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  AdminSubscriptionsClient,
  type SubHistoryRow,
  type SubRow,
} from "@/components/admin/admin-subscriptions-client";

export const dynamic = "force-dynamic";

export default async function AdminSubscriptionsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const [{ data: subs }, { data: hist }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(
        "id, organization_id, plan_code, status, trial_starts_at, trial_ends_at, current_period_starts_at, current_period_ends_at, last_confirmed_payment_id, migration_review_status, organization:organizations(name)",
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("subscription_history")
      .select(
        "id, event_type, previous_status, new_status, period_ends_at, note, created_at, organization:organizations(name)",
      )
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const formattedSubs: SubRow[] = (subs || []).map((s) => {
    const orgObj = Array.isArray(s.organization) ? s.organization[0] : s.organization;
    return {
      id: s.id,
      organization_id: s.organization_id,
      organization_name: orgObj?.name || s.organization_id,
      plan_code: s.plan_code,
      status: s.status as SubRow["status"],
      starts_at: s.current_period_starts_at || s.trial_starts_at,
      trial_ends_at: s.trial_ends_at,
      current_period_ends_at: s.current_period_ends_at,
      last_confirmed_payment_id: s.last_confirmed_payment_id,
      migration_review_status: s.migration_review_status,
    };
  });

  const formattedHistory: SubHistoryRow[] = (hist || []).map((h) => {
    const orgObj = Array.isArray(h.organization) ? h.organization[0] : h.organization;
    return {
      id: h.id,
      organization_name: orgObj?.name || "Organization",
      event_type: h.event_type,
      previous_status: h.previous_status,
      new_status: h.new_status,
      period_ends_at: h.period_ends_at,
      note: h.note,
      created_at: h.created_at,
    };
  });

  return (
    <AdminSubscriptionsClient
      locale={locale}
      subscriptions={formattedSubs}
      history={formattedHistory}
    />
  );
}
