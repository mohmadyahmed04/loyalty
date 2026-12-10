import { requirePlatformAdmin } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  computeRenewalTimeline,
  computeRevenueAndCohortAnalytics,
  type ChurnReasonCode,
} from "@/lib/retention/renewal-engine";
import {
  AdminRenewalsClient,
  type AdminChurnRecordView,
  type AdminRenewalQueueItem,
} from "@/components/admin/admin-renewals-client";

export const dynamic = "force-dynamic";

export default async function AdminRenewalsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const admin = createSupabaseAdminClient();

  const [
    { data: orgs },
    { data: subs },
    { data: payments },
    { data: history },
    { data: pendingRenewals },
    { data: churnRows },
    { data: winbackRows },
  ] = await Promise.all([
    admin.from("organizations").select("id, name, is_test_account").is("deleted_at", null),
    admin
      .from("subscriptions")
      .select(
        "id, organization_id, status, is_complimentary, starts_at, current_period_ends_at, plan:plans!subscriptions_plan_id_fkey(price_egp, billing_period_months)",
      ),
    admin.from("payments").select("id, organization_id, amount, paid_at"),
    admin
      .from("subscription_history")
      .select("organization_id, event_type, payment_id, created_at"),
    admin
      .from("payment_requests")
      .select("organization_id")
      .eq("purpose", "RENEWAL")
      .in("status", ["SUBMITTED", "CORRECTION_REQUIRED"]),
    admin
      .from("churn_records")
      .select("id, organization_id, subscription_id, churn_type, reason_code, notes, submitted_by_role, churned_at")
      .order("churned_at", { ascending: false })
      .limit(100)
      .then((r) => r, () => ({ data: [] })),
    admin
      .from("winback_attempts")
      .select("id, churn_record_id")
      .then((r) => r, () => ({ data: [] })),
  ]);

  const prodOrgs = (orgs || []).filter((o) => !o.is_test_account);
  const orgNameMap = new Map(prodOrgs.map((o) => [o.id, o.name]));
  const pendingOrgSet = new Set((pendingRenewals || []).map((p) => p.organization_id));

  const subSnapshots = (subs || [])
    .filter((s) => orgNameMap.has(s.organization_id))
    .map((s) => {
      const planObj = Array.isArray(s.plan) ? s.plan[0] : s.plan;
      const price = Number(planObj?.price_egp ?? 300);
      const months = Math.max(1, Number(planObj?.billing_period_months ?? 1));
      return {
        organizationId: s.organization_id,
        status: s.status,
        isComplimentary: Boolean(s.is_complimentary),
        startsAt: s.starts_at,
        currentPeriodEndsAt: s.current_period_ends_at,
        monthlyPriceEgp: Math.round((price / months) * 100) / 100,
      };
    });

  const revenue = computeRevenueAndCohortAnalytics({
    subscriptions: subSnapshots,
    payments: (payments || []).map((p) => ({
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

  const renewalQueue: AdminRenewalQueueItem[] = (subs || [])
    .filter((s) => orgNameMap.has(s.organization_id))
    .map((s) => ({
      organizationId: s.organization_id,
      organizationName: orgNameMap.get(s.organization_id) ?? s.organization_id,
      subscriptionId: s.id,
      status: s.status,
      isComplimentary: Boolean(s.is_complimentary),
      currentPeriodEndsAt: s.current_period_ends_at,
      hasPendingRenewalRequest: pendingOrgSet.has(s.organization_id),
      timeline: computeRenewalTimeline({
        status: s.status,
        currentPeriodEndsAt: s.current_period_ends_at,
      }),
    }));

  const attemptsByChurn = new Map<string, number>();
  for (const w of winbackRows || []) {
    attemptsByChurn.set(w.churn_record_id, (attemptsByChurn.get(w.churn_record_id) || 0) + 1);
  }

  const churnRecords: AdminChurnRecordView[] = (churnRows || []).map((c) => ({
    id: c.id,
    organizationId: c.organization_id,
    organizationName: orgNameMap.get(c.organization_id) ?? c.organization_id,
    subscriptionId: c.subscription_id,
    churnType: c.churn_type,
    reasonCode: c.reason_code as ChurnReasonCode,
    notes: c.notes,
    submittedByRole: c.submitted_by_role,
    churnedAt: c.churned_at,
    attemptsCount: attemptsByChurn.get(c.id) ?? 0,
  }));

  return (
    <AdminRenewalsClient
      locale={locale}
      revenue={revenue}
      renewalQueue={renewalQueue}
      churnRecords={churnRecords}
    />
  );
}
