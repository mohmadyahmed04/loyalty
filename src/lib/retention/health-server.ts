import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  evaluateMerchantHealth,
  type MerchantHealthEvaluation,
} from "./health-score";

export interface AdminMerchantRiskRow {
  organizationId: string;
  organizationName: string;
  category: string;
  subscriptionStatus: string;
  periodEndsAt: string | null;
  evaluation: MerchantHealthEvaluation;
}

export async function evaluateAllMerchantsHealthServer(
  adminUserId?: string | null,
): Promise<{
  evaluatedAt: string;
  rows: AdminMerchantRiskRow[];
  openTasksCount: number;
}> {
  const admin = createSupabaseAdminClient();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const todayUtc = nowIso.slice(0, 10);
  const d14Iso = new Date(nowMs - 14 * 86400_000).toISOString();
  const d28Iso = new Date(nowMs - 28 * 86400_000).toISOString();

  const [
    { data: orgs },
    { data: subs },
    { data: pendingRenewals },
    { data: programs },
    { data: customers },
    { data: accounts },
    { data: visits },
    { data: engEvents },
    { data: feedbackRows },
  ] = await Promise.all([
    admin
      .from("organizations")
      .select("id, name, category, created_at, is_seasonally_closed, is_test_account")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("subscriptions")
      .select("organization_id, status, starts_at, current_period_ends_at"),
    admin
      .from("payment_requests")
      .select("organization_id, purpose, status")
      .eq("purpose", "RENEWAL")
      .in("status", ["SUBMITTED", "CORRECTION_REQUIRED"]),
    admin
      .from("loyalty_programs")
      .select("organization_id, status, published_at")
      .is("deleted_at", null)
      .neq("status", "ARCHIVED"),
    admin
      .from("customers")
      .select("organization_id, created_at")
      .is("deleted_at", null)
      .neq("status", "ANONYMIZED"),
    admin
      .from("loyalty_accounts")
      .select("organization_id, total_visits"),
    admin
      .from("visits")
      .select("organization_id, visited_at")
      .eq("status", "CONFIRMED"),
    admin
      .from("merchant_engagement_events")
      .select("organization_id, event_date")
      .gte("event_date", d14Iso.slice(0, 10))
      .then((r) => r, () => ({ data: [] as { organization_id: string; event_date: string }[] })),
    admin
      .from("merchant_feedback")
      .select("organization_id, score, is_critical_issue, status, created_at")
      .order("created_at", { ascending: false })
      .then((r) => r, () => ({
        data: [] as {
          organization_id: string;
          score: number | null;
          is_critical_issue: boolean;
          status: string;
          created_at: string;
        }[],
      })),
  ]);

  const prodOrgs = (orgs || []).filter((o) => !o.is_test_account);
  const subByOrg = new Map((subs || []).map((s) => [s.organization_id, s]));
  const renewalPendingOrgs = new Set((pendingRenewals || []).map((r) => r.organization_id));

  const publishedByOrg = new Map<string, string | null>();
  for (const p of programs || []) {
    if (p.status === "PUBLISHED") {
      publishedByOrg.set(p.organization_id, p.published_at);
    }
  }

  const custStatsByOrg = new Map<string, { count: number; firstAt: string | null }>();
  for (const c of customers || []) {
    const cur = custStatsByOrg.get(c.organization_id) ?? { count: 0, firstAt: null };
    cur.count += 1;
    if (!cur.firstAt || c.created_at < cur.firstAt) cur.firstAt = c.created_at;
    custStatsByOrg.set(c.organization_id, cur);
  }

  const returningByOrg = new Map<string, number>();
  for (const a of accounts || []) {
    if ((a.total_visits ?? 0) >= 2) {
      returningByOrg.set(a.organization_id, (returningByOrg.get(a.organization_id) || 0) + 1);
    }
  }

  const visitStatsByOrg = new Map<string, { total: number; last14: number; prior14: number }>();
  for (const v of visits || []) {
    const cur = visitStatsByOrg.get(v.organization_id) ?? { total: 0, last14: 0, prior14: 0 };
    cur.total += 1;
    if (v.visited_at >= d14Iso) cur.last14 += 1;
    else if (v.visited_at >= d28Iso && v.visited_at < d14Iso) cur.prior14 += 1;
    visitStatsByOrg.set(v.organization_id, cur);
  }

  const engCountByOrg = new Map<string, number>();
  for (const e of engEvents || []) {
    engCountByOrg.set(e.organization_id, (engCountByOrg.get(e.organization_id) || 0) + 1);
  }

  const feedbackByOrg = new Map<
    string,
    { latestScore: number | null; openCritical: boolean; openCount: number }
  >();
  for (const f of feedbackRows || []) {
    const cur = feedbackByOrg.get(f.organization_id) ?? {
      latestScore: null,
      openCritical: false,
      openCount: 0,
    };
    if (cur.latestScore === null && f.score !== null) {
      cur.latestScore = f.score;
    }
    if (f.status !== "RESOLVED") {
      cur.openCount += 1;
      if (f.is_critical_issue) cur.openCritical = true;
    }
    feedbackByOrg.set(f.organization_id, cur);
  }

  const rows: AdminMerchantRiskRow[] = [];

  for (const org of prodOrgs) {
    const sub = subByOrg.get(org.id);
    const pubAt = publishedByOrg.get(org.id);
    const cust = custStatsByOrg.get(org.id) ?? { count: 0, firstAt: null };
    const vis = visitStatsByOrg.get(org.id) ?? { total: 0, last14: 0, prior14: 0 };
    const fb = feedbackByOrg.get(org.id) ?? {
      latestScore: null,
      openCritical: false,
      openCount: 0,
    };

    const evaluation = evaluateMerchantHealth({
      organizationId: org.id,
      organizationName: org.name,
      category: org.category,
      accountCreatedAt: org.created_at,
      subscriptionStatus: sub?.status ?? "UNPAID",
      subscriptionActivatedAt: sub?.starts_at ?? null,
      subscriptionPeriodEndsAt: sub?.current_period_ends_at ?? null,
      hasPendingRenewalRequest: renewalPendingOrgs.has(org.id),
      isSeasonallyClosed: Boolean(org.is_seasonally_closed),
      hasPublishedProgram: publishedByOrg.has(org.id),
      programPublishedAt: pubAt ?? null,
      totalCustomers: cust.count,
      firstCustomerAt: cust.firstAt,
      visitsLast14Days: vis.last14,
      visitsPrior14Days: vis.prior14,
      totalConfirmedVisits: vis.total,
      returningCustomersCount: returningByOrg.get(org.id) ?? 0,
      engagementEventsLast14Days: engCountByOrg.get(org.id) ?? 0,
      latestFeedbackScore: fb.latestScore,
      hasOpenCriticalSupportIssue: fb.openCritical,
      openSupportIssuesCount: fb.openCount,
      nowMs,
    });

    rows.push({
      organizationId: org.id,
      organizationName: org.name,
      category: org.category,
      subscriptionStatus: sub?.status ?? "UNPAID",
      periodEndsAt: sub?.current_period_ends_at ?? null,
      evaluation,
    });

    // Best-effort snapshot & task persistence (non-blocking if migration 0013 pending)
    try {
      await admin.from("merchant_health_snapshots").upsert(
        {
          organization_id: org.id,
          snapshot_date: todayUtc,
          model_version: evaluation.modelVersion,
          health_score: evaluation.healthScore,
          risk_level: evaluation.riskLevel,
          confidence_level: evaluation.confidenceLevel,
          program_published_score: evaluation.breakdown.programPublishedScore,
          first_customer_score: evaluation.breakdown.firstCustomerScore,
          operational_usage_score: evaluation.breakdown.operationalUsageScore,
          returning_activity_score: evaluation.breakdown.returningActivityScore,
          engagement_score: evaluation.breakdown.engagementScore,
          feedback_support_score: evaluation.breakdown.feedbackSupportScore,
          breakdown: evaluation.breakdown,
          evaluated_at: nowIso,
        },
        { onConflict: "organization_id,snapshot_date" },
      );

      for (const w of evaluation.warnings) {
        const dueAt = new Date(nowMs + w.dueInDays * 86400_000).toISOString();
        await admin.from("cs_tasks").insert({
          organization_id: org.id,
          trigger_rule: w.rule,
          priority: w.priority,
          status: "OPEN",
          supporting_evidence: w.supportingEvidence,
          recommended_intervention: w.recommendedIntervention,
          assigned_to: adminUserId ?? null,
          due_at: dueAt,
        });
      }
    } catch {
      // Partial unique index uq_cs_tasks_open_rule intentionally rejects duplicates
    }
  }

  // Sort: AT_RISK first, then NEEDS_ATTENTION, INSUFFICIENT_DATA, HEALTHY
  const riskOrder: Record<string, number> = {
    AT_RISK: 0,
    NEEDS_ATTENTION: 1,
    INSUFFICIENT_DATA: 2,
    HEALTHY: 3,
  };
  rows.sort((a, b) => {
    const rDiff =
      (riskOrder[a.evaluation.riskLevel] ?? 9) - (riskOrder[b.evaluation.riskLevel] ?? 9);
    if (rDiff !== 0) return rDiff;
    return a.evaluation.healthScore - b.evaluation.healthScore;
  });

  let openTasksCount = 0;
  try {
    const { count } = await admin
      .from("cs_tasks")
      .select("id", { count: "exact", head: true })
      .in("status", ["OPEN", "IN_PROGRESS"]);
    openTasksCount = count ?? 0;
  } catch {
    openTasksCount = 0;
  }

  return { evaluatedAt: nowIso, rows, openTasksCount };
}
