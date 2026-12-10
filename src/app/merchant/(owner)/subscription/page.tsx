import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { resolveRangeCutoffIso } from "@/lib/analytics/retention";
import { MerchantSubscriptionClient } from "@/components/merchant/merchant-subscription-client";

export const dynamic = "force-dynamic";

export default async function MerchantSubscriptionPage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const orgId = auth.membership.organizationId;

  const d30Iso = resolveRangeCutoffIso("30d") ?? "";

  const [
    entitlements,
    { data: sub },
    { data: instapayData },
    { data: paymentRequests },
    { data: history },
    { data: notifications },
    { count: visits30dCount },
    { count: returningCount },
    { count: redeemed30dCount },
    { data: availablePlans },
  ] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("subscriptions")
      .select(
        "id, status, plan_code, starts_at, current_period_ends_at, trial_ends_at, last_confirmed_payment_id, plan:plans!subscriptions_plan_id_fkey(code, name, name_ar, price_egp, currency, billing_period_months, max_loyalty_programs)",
      )
      .eq("organization_id", orgId)
      .maybeSingle(),
    admin.rpc("get_public_billing_instructions"),
    supabase
      .from("payment_requests")
      .select(
        "id, purpose, expected_amount, currency, transaction_reference, transfer_date, status, rejection_reason, correction_note, created_at",
      )
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("subscription_history")
      .select("id, event_type, previous_status, new_status, period_ends_at, note, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("notifications")
      .select("id, type, title, body, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("visits")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "CONFIRMED")
      .gte("visited_at", d30Iso),
    supabase
      .from("loyalty_accounts")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .gte("total_visits", 2),
    supabase
      .from("rewards")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "REDEEMED")
      .gte("redeemed_at", d30Iso),
    admin
      .from("plans")
      .select("code, name, name_ar, price_egp, currency, billing_period_months")
      .eq("is_active", true)
      .eq("is_public", true)
      .order("sort_order", { ascending: true }),
  ]);

  const rawPlan = sub?.plan;
  const planObj = rawPlan ? (Array.isArray(rawPlan) ? rawPlan[0] : rawPlan) : null;

  return (
    <MerchantSubscriptionClient
      locale={locale}
      operational={entitlements.operational}
      activeProgramsCount={entitlements.activeProgramsCount}
      plan={{
        code: planObj?.code ?? "starter",
        name: planObj?.name ?? "Starter",
        name_ar: planObj?.name_ar ?? "الباقة الأساسية (Starter)",
        price_egp: Number(planObj?.price_egp ?? 300),
        currency: planObj?.currency ?? "EGP",
        billing_period_months: planObj?.billing_period_months ?? 1,
        max_loyalty_programs: planObj?.max_loyalty_programs ?? 1,
      }}
      subscription={
        sub
          ? {
              id: sub.id,
              status: sub.status,
              starts_at: sub.starts_at,
              current_period_ends_at: sub.current_period_ends_at,
              trial_ends_at: sub.trial_ends_at,
              last_confirmed_payment_id: sub.last_confirmed_payment_id,
            }
          : null
      }
      instapayConfig={(instapayData as Record<string, string> | null) ?? {}}
      paymentRequests={(paymentRequests || []).map((r) => ({
        ...r,
        expected_amount: Number(r.expected_amount),
      }))}
      history={history || []}
      notifications={notifications || []}
      valueSummary={{
        confirmedVisits30d: visits30dCount ?? 0,
        returningCustomers: returningCount ?? 0,
        rewardsRedeemed30d: redeemed30dCount ?? 0,
      }}
      availablePlans={(availablePlans || []).map((p) => ({
        ...p,
        price_egp: Number(p.price_egp),
      }))}
    />
  );
}
