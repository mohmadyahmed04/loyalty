import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { evaluateAllMerchantsHealthServer } from "./health-server";
import {
  computeCsCapacityMetrics,
  deriveDefaultCsStage,
  type CsCapacityMetrics,
  type CsPipelineStage,
} from "./cs-playbook";
import type { MerchantHealthEvaluation } from "./health-score";

export interface CsOverviewMetrics {
  // Verified Financial Metrics
  activePayingMerchants: number;
  collectedRevenueEgp: number;
  monthlyRecurringRevenueEgp: number;
  upcomingRenewals7d: number;
  recentlyChurnedMerchants: number;
  // Operational & CS Metrics
  newlyActivatedMerchants7d: number;
  awaitingFirstValueMerchants: number;
  incompleteOnboardingMerchants: number;
  healthyMerchants: number;
  atRiskMerchants: number;
  insufficientHealthDataMerchants: number;
  overdueFollowUps: number;
  openCriticalIssues: number;
}

export interface CsMerchantProfileView {
  organizationId: string;
  organizationName: string;
  category: string;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  subscriptionStatus: string;
  activatedAt: string | null;
  periodEndsAt: string | null;
  csStage: CsPipelineStage;
  assignedOwnerId: string | null;
  nextFollowUpAt: string | null;
  lastInteractionAt: string | null;
  notes: string | null;
  milestonesCompleted: number;
  totalCustomers: number;
  totalVisits: number;
  returningCustomers: number;
  rewardsEarned: number;
  rewardsRedeemed: number;
  openSupportIssues: number;
  evaluation: MerchantHealthEvaluation;
  nextRecommendedAction: string;
}

export interface CsQueueItem {
  id: string;
  queueCategoryRank: number; // 1..7 prioritized order
  queueCategoryLabel: string;
  organizationId: string;
  organizationName: string;
  triggerRule: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "OPEN" | "IN_PROGRESS" | "COMPLETED" | "DISMISSED";
  recommendedIntervention: string;
  assignedTo: string | null;
  dueAt: string | null;
  createdAt: string;
}

export interface CsInteractionLogRow {
  id: string;
  organizationId: string;
  organizationName: string;
  channel: string;
  direction: string;
  templateKey: string | null;
  summary: string;
  outcome: string;
  durationMinutes: number;
  confirmedSent: boolean;
  contactedAt: string;
}

export async function getCustomerSuccessCommandCenterData(adminUserId: string): Promise<{
  evaluatedAt: string;
  overview: CsOverviewMetrics;
  capacity: CsCapacityMetrics;
  profiles: CsMerchantProfileView[];
  actionQueue: CsQueueItem[];
  interactions: CsInteractionLogRow[];
}> {
  const admin = createSupabaseAdminClient();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const d7Iso = new Date(nowMs - 7 * 86400_000).toISOString();
  const plus7Iso = new Date(nowMs + 7 * 86400_000).toISOString();

  const [
    healthRes,
    { data: orgs },
    { data: subs },
    { data: payments },
    { data: owners },
    { data: milestones },
    { data: accounts },
    { data: rewards },
    { data: csProfiles },
    { data: tasks },
    { data: contacts },
    { data: feedbackRows },
  ] = await Promise.all([
    evaluateAllMerchantsHealthServer(adminUserId),
    admin
      .from("organizations")
      .select("id, name, category, phone_e164, created_at, is_test_account")
      .is("deleted_at", null),
    admin
      .from("subscriptions")
      .select("organization_id, status, starts_at, current_period_ends_at, is_complimentary, plan:plans!subscriptions_plan_id_fkey(price_egp, billing_period_months)"),
    admin.from("payments").select("organization_id, amount, paid_at"),
    admin
      .from("organization_memberships")
      .select("organization_id, user_id")
      .eq("role", "OWNER")
      .eq("status", "ACTIVE"),
    admin
      .from("merchant_onboarding_milestones")
      .select("organization_id, milestone_key")
      .then((r) => r, () => ({ data: [] as { organization_id: string; milestone_key: string }[] })),
    admin.from("loyalty_accounts").select("organization_id, total_visits"),
    admin.from("rewards").select("organization_id, status"),
    admin
      .from("merchant_cs_profiles")
      .select("organization_id, cs_stage, assigned_owner_id, next_follow_up_at, last_interaction_at, notes")
      .then((r) => r, () => ({
        data: [] as {
          organization_id: string;
          cs_stage: CsPipelineStage;
          assigned_owner_id: string | null;
          next_follow_up_at: string | null;
          last_interaction_at: string | null;
          notes: string | null;
        }[],
      })),
    admin
      .from("cs_tasks")
      .select("id, organization_id, trigger_rule, priority, status, recommended_intervention, assigned_to, due_at, created_at")
      .order("created_at", { ascending: false })
      .limit(100)
      .then((r) => r, () => ({ data: [] })),
    admin
      .from("merchant_contact_history")
      .select("id, organization_id, channel, direction, template_key, summary, outcome, duration_minutes, confirmed_sent, contacted_at")
      .order("contacted_at", { ascending: false })
      .limit(100)
      .then((r) => r, () => ({ data: [] })),
    admin
      .from("merchant_feedback")
      .select("organization_id, is_critical_issue, status")
      .neq("status", "RESOLVED")
      .then((r) => r, () => ({
        data: [] as { organization_id: string; is_critical_issue: boolean; status: string }[],
      })),
  ]);

  const prodOrgs = (orgs || []).filter((o) => !o.is_test_account);
  const orgNameMap = new Map(prodOrgs.map((o) => [o.id, o.name]));
  const subByOrg = new Map((subs || []).map((s) => [s.organization_id, s]));
  const csByOrg = new Map((csProfiles || []).map((c) => [c.organization_id, c]));

  const ownerUids = Array.from(new Set((owners || []).map((o) => o.user_id).filter(Boolean)));
  const { data: userProfiles } = ownerUids.length
    ? await admin
        .from("profiles")
        .select("user_id, full_name, email, phone_e164")
        .in("user_id", ownerUids)
    : { data: [] };
  const profileMap = new Map((userProfiles || []).map((p) => [p.user_id, p]));
  const ownerByOrg = new Map<string, { name: string | null; email: string | null; phone: string | null }>();
  for (const m of owners || []) {
    if (!ownerByOrg.has(m.organization_id)) {
      const p = profileMap.get(m.user_id);
      ownerByOrg.set(m.organization_id, {
        name: p?.full_name ?? null,
        email: p?.email ?? null,
        phone: p?.phone_e164 ?? null,
      });
    }
  }

  const milestoneCountByOrg = new Map<string, number>();
  for (const ms of milestones || []) {
    milestoneCountByOrg.set(ms.organization_id, (milestoneCountByOrg.get(ms.organization_id) || 0) + 1);
  }

  const accStatsByOrg = new Map<string, { totalCust: number; returning: number; visits: number }>();
  for (const a of accounts || []) {
    const cur = accStatsByOrg.get(a.organization_id) ?? { totalCust: 0, returning: 0, visits: 0 };
    cur.totalCust += 1;
    cur.visits += a.total_visits ?? 0;
    if ((a.total_visits ?? 0) >= 2) cur.returning += 1;
    accStatsByOrg.set(a.organization_id, cur);
  }

  const rewardStatsByOrg = new Map<string, { earned: number; redeemed: number }>();
  for (const r of rewards || []) {
    const cur = rewardStatsByOrg.get(r.organization_id) ?? { earned: 0, redeemed: 0 };
    cur.earned += 1;
    if (r.status === "REDEEMED") cur.redeemed += 1;
    rewardStatsByOrg.set(r.organization_id, cur);
  }

  const openIssuesByOrg = new Map<string, { total: number; critical: number }>();
  for (const f of feedbackRows || []) {
    const cur = openIssuesByOrg.get(f.organization_id) ?? { total: 0, critical: 0 };
    cur.total += 1;
    if (f.is_critical_issue) cur.critical += 1;
    openIssuesByOrg.set(f.organization_id, cur);
  }

  // Verified Financial Metrics
  const paidOrgIds = new Set((payments || []).map((p) => p.organization_id).filter(Boolean));
  let activePayingMerchants = 0;
  let monthlyRecurringRevenueEgp = 0;
  let upcomingRenewals7d = 0;
  let recentlyChurnedMerchants = 0;
  let newlyActivatedMerchants7d = 0;

  for (const org of prodOrgs) {
    const sub = subByOrg.get(org.id);
    if (!sub) continue;
    const isActive =
      sub.status === "ACTIVE" &&
      (!sub.current_period_ends_at || sub.current_period_ends_at > nowIso);

    if (isActive && paidOrgIds.has(org.id) && !sub.is_complimentary) {
      activePayingMerchants += 1;
      const planObj = Array.isArray(sub.plan) ? sub.plan[0] : sub.plan;
      const price = Number(planObj?.price_egp ?? 300);
      const months = Math.max(1, Number(planObj?.billing_period_months ?? 1));
      monthlyRecurringRevenueEgp += Math.round((price / months) * 100) / 100;
    }

    if (
      isActive &&
      sub.current_period_ends_at &&
      sub.current_period_ends_at <= plus7Iso
    ) {
      upcomingRenewals7d += 1;
    }

    if (sub.status === "EXPIRED" || sub.status === "CANCELLED") {
      recentlyChurnedMerchants += 1;
    }

    if (sub.starts_at && sub.starts_at >= d7Iso) {
      newlyActivatedMerchants7d += 1;
    }
  }

  const collectedRevenueEgp = (payments || []).reduce(
    (sum, p) => sum + Number(p.amount ?? 0),
    0,
  );

  // Build Merchant Success Profiles
  const profiles: CsMerchantProfileView[] = healthRes.rows.map((hr) => {
    const sub = subByOrg.get(hr.organizationId);
    const cs = csByOrg.get(hr.organizationId);
    const owner = ownerByOrg.get(hr.organizationId);
    const acc = accStatsByOrg.get(hr.organizationId) ?? {
      totalCust: 0,
      returning: 0,
      visits: 0,
    };
    const rew = rewardStatsByOrg.get(hr.organizationId) ?? { earned: 0, redeemed: 0 };
    const iss = openIssuesByOrg.get(hr.organizationId) ?? { total: 0, critical: 0 };

    const daysUntilExpiry =
      sub?.current_period_ends_at
        ? (new Date(sub.current_period_ends_at).getTime() - nowMs) / 86400_000
        : null;

    const derivedStage = deriveDefaultCsStage({
      subscriptionStatus: hr.subscriptionStatus,
      daysUntilExpiry,
      hasPublishedProgram: hr.evaluation.breakdown.programPublishedScore > 0,
      totalCustomers: acc.totalCust,
      totalConfirmedVisits: acc.visits,
      returningCustomersCount: acc.returning,
      riskLevel: hr.evaluation.riskLevel,
    });

    const nextAction =
      hr.evaluation.warnings[0]?.recommendedIntervention ??
      (acc.visits === 0
        ? "Guide merchant to publish Program QR and record first visit."
        : "Monitor repeat visit cadence and prepare monthly value summary.");

    return {
      organizationId: hr.organizationId,
      organizationName: hr.organizationName,
      category: hr.category,
      ownerName: owner?.name ?? null,
      ownerEmail: owner?.email ?? null,
      ownerPhone: owner?.phone ?? null,
      subscriptionStatus: hr.subscriptionStatus,
      activatedAt: sub?.starts_at ?? null,
      periodEndsAt: hr.periodEndsAt,
      csStage: cs?.cs_stage ?? derivedStage,
      assignedOwnerId: cs?.assigned_owner_id ?? null,
      nextFollowUpAt: cs?.next_follow_up_at ?? null,
      lastInteractionAt: cs?.last_interaction_at ?? null,
      notes: cs?.notes ?? null,
      milestonesCompleted: milestoneCountByOrg.get(hr.organizationId) ?? 0,
      totalCustomers: acc.totalCust,
      totalVisits: acc.visits,
      returningCustomers: acc.returning,
      rewardsEarned: rew.earned,
      rewardsRedeemed: rew.redeemed,
      openSupportIssues: iss.total,
      evaluation: hr.evaluation,
      nextRecommendedAction: nextAction,
    };
  });

  // Operational & CS Overview counts
  const awaitingFirstValueMerchants = profiles.filter(
    (p) => p.subscriptionStatus === "ACTIVE" && p.totalVisits === 0,
  ).length;
  const incompleteOnboardingMerchants = profiles.filter(
    (p) => p.evaluation.breakdown.programPublishedScore === 0,
  ).length;
  const healthyMerchants = profiles.filter(
    (p) => p.evaluation.riskLevel === "HEALTHY",
  ).length;
  const atRiskMerchants = profiles.filter(
    (p) => p.evaluation.riskLevel === "AT_RISK",
  ).length;
  const insufficientHealthDataMerchants = profiles.filter(
    (p) => p.evaluation.riskLevel === "INSUFFICIENT_DATA",
  ).length;
  const overdueFollowUps = profiles.filter(
    (p) => p.nextFollowUpAt !== null && p.nextFollowUpAt < nowIso,
  ).length;
  const openCriticalIssues = Array.from(openIssuesByOrg.values()).reduce(
    (s, x) => s + x.critical,
    0,
  );

  // Prioritized Daily Action Queue (1..7)
  const queueRuleRank = (rule: string): { rank: number; label: string } => {
    switch (rule) {
      case "CRITICAL_SUPPORT_ISSUE":
        return { rank: 1, label: "1. Critical Operational Issue" };
      case "NO_PROGRAM_PUBLISHED":
        return { rank: 2, label: "2. Blocked During Onboarding" };
      case "NO_FIRST_CUSTOMER":
        return { rank: 3, label: "3. No First Customer Activity" };
      case "SCANNER_INTERRUPTION":
      case "NO_REPEAT_VISITS":
      case "NEGATIVE_FEEDBACK":
        return { rank: 4, label: "4. At-Risk Merchant" };
      case "SUBSCRIPTION_EXPIRING":
        return { rank: 5, label: "5. Upcoming Renewal" };
      case "SUBSCRIPTION_EXPIRED":
        return { rank: 7, label: "7. Win-Back Opportunity" };
      default:
        return { rank: 6, label: "6. Follow-Up / Manual Task" };
    }
  };

  const actionQueue: CsQueueItem[] = (tasks || []).map((t) => {
    const rk = queueRuleRank(t.trigger_rule);
    return {
      id: t.id,
      queueCategoryRank: rk.rank,
      queueCategoryLabel: rk.label,
      organizationId: t.organization_id,
      organizationName: orgNameMap.get(t.organization_id) ?? t.organization_id,
      triggerRule: t.trigger_rule,
      priority: t.priority,
      status: t.status,
      recommendedIntervention: t.recommended_intervention,
      assignedTo: t.assigned_to,
      dueAt: t.due_at,
      createdAt: t.created_at,
    };
  });

  actionQueue.sort((a, b) => {
    const aOpen = a.status === "OPEN" || a.status === "IN_PROGRESS" ? 0 : 1;
    const bOpen = b.status === "OPEN" || b.status === "IN_PROGRESS" ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    if (a.queueCategoryRank !== b.queueCategoryRank) {
      return a.queueCategoryRank - b.queueCategoryRank;
    }
    return a.createdAt.localeCompare(b.createdAt);
  });

  const interactions: CsInteractionLogRow[] = (contacts || []).map((c) => ({
    id: c.id,
    organizationId: c.organization_id,
    organizationName: orgNameMap.get(c.organization_id) ?? c.organization_id,
    channel: c.channel,
    direction: c.direction,
    templateKey: c.template_key,
    summary: c.summary,
    outcome: c.outcome,
    durationMinutes: c.duration_minutes,
    confirmedSent: c.confirmed_sent,
    contactedAt: c.contacted_at,
  }));

  const weeklySupportMinutesLogged = interactions
    .filter((i) => i.contactedAt >= d7Iso)
    .reduce((sum, i) => sum + (i.durationMinutes || 0), 0);

  const openTasksCount = actionQueue.filter(
    (q) => q.status === "OPEN" || q.status === "IN_PROGRESS",
  ).length;

  const capacity = computeCsCapacityMetrics({
    activeMerchantsCount: activePayingMerchants,
    weeklySupportMinutesLogged,
    openTasksCount,
  });

  return {
    evaluatedAt: healthRes.evaluatedAt,
    overview: {
      activePayingMerchants,
      collectedRevenueEgp,
      monthlyRecurringRevenueEgp,
      upcomingRenewals7d,
      recentlyChurnedMerchants,
      newlyActivatedMerchants7d,
      awaitingFirstValueMerchants,
      incompleteOnboardingMerchants,
      healthyMerchants,
      atRiskMerchants,
      insufficientHealthDataMerchants,
      overdueFollowUps,
      openCriticalIssues,
    },
    capacity,
    profiles,
    actionQueue,
    interactions,
  };
}
