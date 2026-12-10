import { requirePlatformAdmin } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLocale } from "@/lib/i18n/server";
import { computeRevenueAndCohortAnalytics } from "@/lib/retention/renewal-engine";
import { resolveRangeCutoffIso } from "@/lib/analytics/retention";
import {
  AdminRevenueClient,
  type RevenueByPlanRow,
} from "@/components/admin/admin-revenue-client";

export const dynamic = "force-dynamic";

export default async function AdminRevenuePage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const admin = createSupabaseAdminClient();
  const d7Iso = resolveRangeCutoffIso("7d") ?? "";

  const [
    orgsResult,
    { data: subs },
    { data: payments },
    { data: history },
    { data: pendingRenewals },
    { data: contacts },
    { data: changeRequests },
  ] = await Promise.all([
    admin
      .from("organizations")
      .select("id, is_test_account")
      .is("deleted_at", null)
      .then(async (r) => {
        if (r.error) {
          const fallback = await admin.from("organizations").select("id").is("deleted_at", null);
          return {
            data: (fallback.data || []).map((o) => ({ id: o.id, is_test_account: false })),
          };
        }
        return r;
      }),
    admin
      .from("subscriptions")
      .select("organization_id, plan_code, status, is_complimentary, starts_at, current_period_ends_at, plan:plans!subscriptions_plan_id_fkey(price_egp, billing_period_months)"),
    admin.from("payments").select("id, organization_id, amount, paid_at"),
    admin.from("subscription_history").select("organization_id, event_type, payment_id, created_at"),
    admin
      .from("payment_requests")
      .select("organization_id")
      .eq("purpose", "RENEWAL")
      .in("status", ["SUBMITTED", "CORRECTION_REQUIRED"]),
    admin
      .from("merchant_contact_history")
      .select("duration_minutes")
      .gte("contacted_at", d7Iso)
      .then((r) => r, () => ({ data: [] as { duration_minutes: number }[] })),
    admin
      .from("subscription_change_requests")
      .select("change_type, status")
      .then((r) => r, () => ({ data: [] as { change_type: string; status: string }[] })),
  ]);

  const orgs = orgsResult.data || [];
  const prodOrgIds = new Set(orgs.filter((o) => !o.is_test_account).map((o) => o.id));
  const pendingOrgSet = new Set((pendingRenewals || []).map((p) => p.organization_id));

  const subSnapshots = (subs || [])
    .filter((s) => prodOrgIds.has(s.organization_id))
    .map((s) => {
      const planObj = Array.isArray(s.plan) ? s.plan[0] : s.plan;
      const price = Number(planObj?.price_egp ?? 300);
      const months = Math.max(1, Number(planObj?.billing_period_months ?? 1));
      return {
        organizationId: s.organization_id,
        planCode: s.plan_code,
        status: s.status,
        isComplimentary: Boolean(s.is_complimentary),
        startsAt: s.starts_at,
        currentPeriodEndsAt: s.current_period_ends_at,
        monthlyPriceEgp: Math.round((price / months) * 100) / 100,
      };
    });

  const revenue = computeRevenueAndCohortAnalytics({
    subscriptions: subSnapshots,
    payments: (payments || [])
      .filter((p) => !p.organization_id || prodOrgIds.has(p.organization_id))
      .map((p) => ({
        id: p.id,
        organizationId: p.organization_id,
        amount: Number(p.amount ?? 0),
        paidAt: p.paid_at,
      })),
    history: (history || []).map((h) => ({
      organizationId: h.organization_id,
      eventType: h.event_type,
      paymentId: h.payment_id,
      createdAt: h.created_at,
    })),
    pendingRenewalOrgCount: pendingOrgSet.size,
  });

  const paidOrgsSet = new Set((payments || []).map((p) => p.organization_id).filter(Boolean));
  const nowIso = new Date().toISOString();
  const planMap = new Map<string, RevenueByPlanRow>();
  for (const s of subSnapshots) {
    const isActive =
      s.status === "ACTIVE" &&
      !s.isComplimentary &&
      paidOrgIdsCheck(paidOrgsSet, s.organizationId) &&
      (!s.currentPeriodEndsAt || s.currentPeriodEndsAt > nowIso);
    if (!isActive) continue;
    const cur = planMap.get(s.planCode) ?? {
      planCode: s.planCode,
      activePaidCount: 0,
      mrrEgp: 0,
    };
    cur.activePaidCount += 1;
    cur.mrrEgp += s.monthlyPriceEgp;
    planMap.set(s.planCode, cur);
  }

  const weeklyMinutes = (contacts || []).reduce(
    (sum, c) => sum + (c.duration_minutes || 0),
    0,
  );
  const weeklySupportHours = Math.round((weeklyMinutes / 60) * 10) / 10;

  const upgradeCount = (changeRequests || []).filter((c) => c.change_type === "UPGRADE").length;
  const downgradeCount = (changeRequests || []).filter((c) => c.change_type === "DOWNGRADE").length;
  const startMrr = revenue.activePaidMrrEgp + revenue.churnedMrrEgp;
  const grrPct = startMrr > 0 ? Math.round(((startMrr - revenue.churnedMrrEgp) / startMrr) * 1000) / 10 : null;
  const nrrPct = startMrr > 0 ? Math.round(((startMrr - revenue.churnedMrrEgp + revenue.reactivatedMrrEgp) / startMrr) * 1000) / 10 : null;

  return (
    <AdminRevenueClient
      locale={locale}
      revenue={revenue}
      byPlan={Array.from(planMap.values())}
      weeklySupportHours={weeklySupportHours}
      upgradeCount={upgradeCount}
      downgradeCount={downgradeCount}
      expansionMrrEgp={0}
      contractionMrrEgp={0}
      grrPct={grrPct}
      nrrPct={nrrPct}
    />
  );
}

function paidOrgIdsCheck(set: Set<string | null>, orgId: string): boolean {
  return set.has(orgId);
}
