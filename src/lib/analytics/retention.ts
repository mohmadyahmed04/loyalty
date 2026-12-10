import { resolveGuidanceForCategory } from "@/lib/loyalty/activation-guidance";

export type RetentionRangeKey = "7d" | "30d" | "90d" | "all";

export interface RawCustomerRow {
  id: string;
  first_name?: string;
  last_name?: string | null;
  phone_masked?: string;
  status: string;
  marketing_consent?: boolean;
  created_at: string;
}

export interface RawAccountRow {
  id: string;
  customer_id: string;
  program_id: string;
  current_stamps: number;
  lifetime_stamps: number;
  total_visits: number;
  last_visit_at: string | null;
  created_at: string;
}

export interface RawVisitRow {
  id: string;
  loyalty_account_id: string;
  customer_id: string;
  status: string;
  stamps_awarded: number;
  purchase_amount: number | null;
  visited_at: string;
}

export interface RawRewardRow {
  id: string;
  customer_id: string;
  loyalty_account_id: string;
  status: string;
  earned_at: string;
  redeemed_at: string | null;
  expires_at: string | null;
}

export interface ProgramRuleSummary {
  requiredStamps: number;
  stampsPerVisit: number;
  publishedAt: string | null;
}

export interface RetentionMetricsOutput {
  range: RetentionRangeKey;
  inactivityThresholdDays: number;
  expectedVisitCycleDays: number;
  matureCohortAgeDays: number;
  // 13 Core Metrics
  totalRegisteredCustomers: number;
  newCustomersInPeriod: number;
  customersWithQualifyingVisitsInPeriod: number;
  returningCustomers: number;
  firstToSecondVisitConversionPct: number | null;
  matureCohortSize: number;
  repeatVisitRatePct: number;
  averageVisitFrequency: number;
  averageDaysBetweenVisits: number | null;
  customersEligibleForRewards: number;
  customersOneVisitAway: number;
  rewardsEarnedInPeriod: number;
  rewardsRedeemedInPeriod: number;
  potentiallyInactiveCustomers: number;
  // Supporting counts
  confirmedVisitsInPeriod: number;
  totalConfirmedVisitsAllTime: number;
  visitsThisWeek: number;
  visitsPriorWeek: number;
  weeklyVisitDeltaPct: number | null;
  recordedPurchaseAmountSumInPeriod: number | null;
  visitsWithPurchaseAmountCount: number;
}

export interface CustomerSegmentSummary {
  key: "one_visit_away" | "reward_ready" | "mature_one_timers" | "potentially_inactive" | "loyal_repeaters";
  labelEn: string;
  labelAr: string;
  count: number;
  customerIds: string[];
}

export interface ActionInsight {
  id: string;
  severity: "info" | "opportunity" | "attention";
  whatHappenedEn: string;
  whatHappenedAr: string;
  whyItMattersEn: string;
  whyItMattersAr: string;
  recommendedActionEn: string;
  recommendedActionAr: string;
  segmentKey: CustomerSegmentSummary["key"] | "all_customers";
  supportingDataEn: string;
  supportingDataAr: string;
}

export function resolveRangeCutoffIso(range: RetentionRangeKey, nowMs = Date.now()): string | null {
  if (range === "7d") return new Date(nowMs - 7 * 86400_000).toISOString();
  if (range === "30d") return new Date(nowMs - 30 * 86400_000).toISOString();
  if (range === "90d") return new Date(nowMs - 90 * 86400_000).toISOString();
  return null;
}

export function computeRetentionAnalytics(input: {
  category: string;
  range: RetentionRangeKey;
  customers: RawCustomerRow[];
  accounts: RawAccountRow[];
  visits: RawVisitRow[];
  rewards: RawRewardRow[];
  programRule: ProgramRuleSummary;
  nowMs?: number;
}): {
  metrics: RetentionMetricsOutput;
  segments: CustomerSegmentSummary[];
  insights: ActionInsight[];
} {
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cutoffIso = resolveRangeCutoffIso(input.range, nowMs);

  const guidance = resolveGuidanceForCategory(input.category);
  const expectedVisitCycleDays = guidance.expectedVisitCycleDays;
  // Never label customers inactive merely for missing 7 days: minimum 21 days or 2x business cycle
  const inactivityThresholdDays = Math.max(21, expectedVisitCycleDays * 2);
  const matureCohortAgeDays = Math.max(14, expectedVisitCycleDays);

  const inactiveCutoffMs = nowMs - inactivityThresholdDays * 86400_000;
  const matureCutoffMs = nowMs - matureCohortAgeDays * 86400_000;
  const week1CutoffMs = nowMs - 7 * 86400_000;
  const week2CutoffMs = nowMs - 14 * 86400_000;

  // 1. Authoritative non-anonymized customers
  const validCustomers = input.customers.filter((c) => c.status !== "ANONYMIZED");
  const validCustomerIds = new Set(validCustomers.map((c) => c.id));
  const totalRegisteredCustomers = validCustomers.length;

  const newCustomersInPeriod = cutoffIso
    ? validCustomers.filter((c) => c.created_at >= cutoffIso).length
    : totalRegisteredCustomers;

  // 2. Authoritative CONFIRMED visits only (exclude VOIDED or anonymized customers)
  const confirmedVisits = input.visits.filter(
    (v) => v.status === "CONFIRMED" && validCustomerIds.has(v.customer_id),
  );
  const confirmedVisitsInPeriodList = cutoffIso
    ? confirmedVisits.filter((v) => v.visited_at >= cutoffIso)
    : confirmedVisits;

  const customersWithQualifyingVisitsInPeriod = new Set(
    confirmedVisitsInPeriodList.map((v) => v.customer_id),
  ).size;

  // Group confirmed visits by customer_id sorted chronologically
  const visitsByCustomer = new Map<string, number[]>();
  let visitsThisWeek = 0;
  let visitsPriorWeek = 0;
  let purchaseAmountSum = 0;
  let visitsWithPurchaseAmountCount = 0;

  for (const v of confirmedVisits) {
    const ts = new Date(v.visited_at).getTime();
    if (!Number.isFinite(ts)) continue;
    const arr = visitsByCustomer.get(v.customer_id) ?? [];
    arr.push(ts);
    visitsByCustomer.set(v.customer_id, arr);

    if (ts >= week1CutoffMs) {
      visitsThisWeek += 1;
    } else if (ts >= week2CutoffMs && ts < week1CutoffMs) {
      visitsPriorWeek += 1;
    }
  }

  for (const v of confirmedVisitsInPeriodList) {
    if (typeof v.purchase_amount === "number" && Number.isFinite(v.purchase_amount)) {
      purchaseAmountSum += v.purchase_amount;
      visitsWithPurchaseAmountCount += 1;
    }
  }

  const weeklyVisitDeltaPct =
    visitsPriorWeek > 0
      ? Math.round(((visitsThisWeek - visitsPriorWeek) / visitsPriorWeek) * 100)
      : visitsThisWeek > 0
        ? 100
        : null;

  // 3. Returning customers, 1st-to-2nd conversion (mature cohorts), inter-visit interval
  let customersWithAnyVisit = 0;
  let returningCustomers = 0;
  let matureCohortSize = 0;
  let matureCohortConverted = 0;
  let totalInterVisitDays = 0;
  let totalInterVisitGaps = 0;

  const loyalRepeaterIds: string[] = [];
  const matureOneTimerIds: string[] = [];
  const potentiallyInactiveIds: string[] = [];

  for (const [customerId, timestamps] of visitsByCustomer.entries()) {
    timestamps.sort((a, b) => a - b);
    customersWithAnyVisit += 1;
    const firstTs = timestamps[0];
    const lastTs = timestamps[timestamps.length - 1];

    if (timestamps.length >= 2) {
      returningCustomers += 1;
      loyalRepeaterIds.push(customerId);
      for (let i = 1; i < timestamps.length; i++) {
        const gapDays = (timestamps[i] - timestamps[i - 1]) / 86400_000;
        if (gapDays >= 0) {
          totalInterVisitDays += gapDays;
          totalInterVisitGaps += 1;
        }
      }
    }

    // Mature cohort: first qualifying visit occurred at least matureCohortAgeDays ago
    if (firstTs <= matureCutoffMs) {
      matureCohortSize += 1;
      if (timestamps.length >= 2) {
        matureCohortConverted += 1;
      } else {
        matureOneTimerIds.push(customerId);
      }
    }

    if (lastTs < inactiveCutoffMs) {
      potentiallyInactiveIds.push(customerId);
    }
  }

  const firstToSecondVisitConversionPct =
    matureCohortSize > 0
      ? Math.round((matureCohortConverted / matureCohortSize) * 1000) / 10
      : null;

  // Distinguish enrollment from qualifying first visit: denominator is customers with >= 1 qualifying visit
  const repeatVisitRatePct =
    customersWithAnyVisit > 0
      ? Math.round((returningCustomers / customersWithAnyVisit) * 1000) / 10
      : 0;

  const averageVisitFrequency =
    customersWithAnyVisit > 0
      ? Math.round((confirmedVisits.length / customersWithAnyVisit) * 10) / 10
      : 0;

  const averageDaysBetweenVisits =
    totalInterVisitGaps > 0
      ? Math.round((totalInterVisitDays / totalInterVisitGaps) * 10) / 10
      : null;

  // 4. Rewards metrics & segments
  const availableRewardCustomerIds = new Set<string>();
  let rewardsEarnedInPeriod = 0;
  let rewardsRedeemedInPeriod = 0;

  for (const r of input.rewards) {
    if (!validCustomerIds.has(r.customer_id)) continue;
    if (r.status === "AVAILABLE" && (!r.expires_at || r.expires_at > nowIso)) {
      availableRewardCustomerIds.add(r.customer_id);
    }
    if (!cutoffIso || r.earned_at >= cutoffIso) {
      rewardsEarnedInPeriod += 1;
    }
    if (r.status === "REDEEMED" && r.redeemed_at && (!cutoffIso || r.redeemed_at >= cutoffIso)) {
      rewardsRedeemedInPeriod += 1;
    }
  }

  // 5. Customers one qualifying visit away from reward
  const oneVisitAwayIds: string[] = [];
  const req = Math.max(2, input.programRule.requiredStamps || 6);
  const perVisit = Math.max(1, input.programRule.stampsPerVisit || 1);

  for (const acc of input.accounts) {
    if (!validCustomerIds.has(acc.customer_id)) continue;
    if (acc.current_stamps < req && acc.current_stamps + perVisit >= req) {
      oneVisitAwayIds.push(acc.customer_id);
    }
  }

  const metrics: RetentionMetricsOutput = {
    range: input.range,
    inactivityThresholdDays,
    expectedVisitCycleDays,
    matureCohortAgeDays,
    totalRegisteredCustomers,
    newCustomersInPeriod,
    customersWithQualifyingVisitsInPeriod,
    returningCustomers,
    firstToSecondVisitConversionPct,
    matureCohortSize,
    repeatVisitRatePct,
    averageVisitFrequency,
    averageDaysBetweenVisits,
    customersEligibleForRewards: availableRewardCustomerIds.size,
    customersOneVisitAway: oneVisitAwayIds.length,
    rewardsEarnedInPeriod,
    rewardsRedeemedInPeriod,
    potentiallyInactiveCustomers: potentiallyInactiveIds.length,
    confirmedVisitsInPeriod: confirmedVisitsInPeriodList.length,
    totalConfirmedVisitsAllTime: confirmedVisits.length,
    visitsThisWeek,
    visitsPriorWeek,
    weeklyVisitDeltaPct,
    recordedPurchaseAmountSumInPeriod:
      visitsWithPurchaseAmountCount > 0 ? Math.round(purchaseAmountSum * 100) / 100 : null,
    visitsWithPurchaseAmountCount,
  };

  const segments: CustomerSegmentSummary[] = [
    {
      key: "one_visit_away",
      labelEn: "1 Visit Away from Reward",
      labelAr: "على بُعد زيارة واحدة من المكافأة",
      count: oneVisitAwayIds.length,
      customerIds: oneVisitAwayIds,
    },
    {
      key: "reward_ready",
      labelEn: "Eligible for Reward",
      labelAr: "لديهم مكافأة جاهزة للاستبدال",
      count: availableRewardCustomerIds.size,
      customerIds: Array.from(availableRewardCustomerIds),
    },
    {
      key: "mature_one_timers",
      labelEn: `1-Visit Customers (>${matureCohortAgeDays}d ago)`,
      labelAr: `زيارة واحدة فقط (منذ +${matureCohortAgeDays} يوم)`,
      count: matureOneTimerIds.length,
      customerIds: matureOneTimerIds,
    },
    {
      key: "potentially_inactive",
      labelEn: `Potentially Inactive (>${inactivityThresholdDays}d)`,
      labelAr: `خمول محتمل (+${inactivityThresholdDays} يوم)`,
      count: potentiallyInactiveIds.length,
      customerIds: potentiallyInactiveIds,
    },
    {
      key: "loyal_repeaters",
      labelEn: "Returning Customers (2+ Visits)",
      labelAr: "عملاء عائدون (زيارتان فأكثر)",
      count: loyalRepeaterIds.length,
      customerIds: loyalRepeaterIds,
    },
  ];

  const insights = generateDeterministicInsights(metrics, input.programRule, nowMs);

  return { metrics, segments, insights };
}

function generateDeterministicInsights(
  m: RetentionMetricsOutput,
  rule: ProgramRuleSummary,
  nowMs: number,
): ActionInsight[] {
  const insights: ActionInsight[] = [];

  if (m.customersOneVisitAway > 0) {
    insights.push({
      id: "approaching-reward",
      severity: "opportunity",
      whatHappenedEn: `${m.customersOneVisitAway} customer(s) are 1 qualifying visit away from earning a reward.`,
      whatHappenedAr: `${m.customersOneVisitAway} عميل على بُعد زيارة واحدة فقط من استحقاق المكافأة.`,
      whyItMattersEn: "Customers close to a reward have strong motivation to return soon.",
      whyItMattersAr: "العملاء القريبون من المكافأة لديهم دافع قوي للعودة قريباً.",
      recommendedActionEn: "Remind staff to mention their remaining 1 stamp when they visit or check their card.",
      recommendedActionAr: "نبّه الموظفين بتذكير هؤلاء العملاء عند زيارتهم بأنهم على بُعد ختم واحد من المكافأة.",
      segmentKey: "one_visit_away",
      supportingDataEn: `${m.customersOneVisitAway} active account(s) at ${rule.requiredStamps - rule.stampsPerVisit}+ stamps`,
      supportingDataAr: `${m.customersOneVisitAway} حساب نشط وصل لما قبل المكافأة مباشرة`,
    });
  }

  if (m.customersEligibleForRewards > 0) {
    insights.push({
      id: "unredeemed-rewards",
      severity: "attention",
      whatHappenedEn: `${m.customersEligibleForRewards} customer(s) have an available reward waiting to be redeemed.`,
      whatHappenedAr: `${m.customersEligibleForRewards} عميل لديهم مكافأة متاحة ولم يتم استبدالها بعد.`,
      whyItMattersEn: "Redeeming earned rewards reinforces trust in your loyalty program and drives repeat visits.",
      whyItMattersAr: "استبدال المكافآت المكتسبة يعزز ثقة العميل في البرنامج ويشجعه على الاستمرار.",
      recommendedActionEn: "Train cashiers to check the 'Available Rewards' badge when scanning cards.",
      recommendedActionAr: "درّب الكاشير على ملاحظة شارة المكافأة المتاحة عند مسح كارت العميل وتقديمها فوراً.",
      segmentKey: "reward_ready",
      supportingDataEn: `${m.customersEligibleForRewards} customer(s) with AVAILABLE rewards`,
      supportingDataAr: `${m.customersEligibleForRewards} عميل لديهم مكافآت متاحة`,
    });
  }

  if (m.matureCohortSize >= 3 && (m.firstToSecondVisitConversionPct ?? 100) < 35) {
    insights.push({
      id: "low-second-visit-conversion",
      severity: "attention",
      whatHappenedEn: `Only ${m.firstToSecondVisitConversionPct}% of mature first-time visitors returned for a 2nd visit.`,
      whatHappenedAr: `${m.firstToSecondVisitConversionPct}% فقط من العملاء الأوائل (بعد +${m.matureCohortAgeDays} يوم) عادوا لزيارة ثانية.`,
      whyItMattersEn: "The jump from visit #1 to visit #2 is the most critical retention habit.",
      whyItMattersAr: "الانتقال من الزيارة الأولى للثانية هو أهم مؤشر لبناء عادة العودة.",
      recommendedActionEn: "Consider enabling the Welcome Stamp or lowering required visits slightly for faster early wins.",
      recommendedActionAr: "جرّب تفعيل ختم الترحيب أو تقليل عدد الزيارات المطلوبة قليلاً لتسريع أول مكافأة.",
      segmentKey: "mature_one_timers",
      supportingDataEn: `${m.matureCohortSize} mature customers observed (>= ${m.matureCohortAgeDays}d)`,
      supportingDataAr: `تم رصد ${m.matureCohortSize} عميل مكتمل المدة (>= ${m.matureCohortAgeDays} يوم)`,
    });
  }

  if (m.weeklyVisitDeltaPct !== null && m.visitsPriorWeek >= 3 && m.weeklyVisitDeltaPct <= -25) {
    insights.push({
      id: "weekly-visit-drop",
      severity: "attention",
      whatHappenedEn: `Confirmed visits dropped ${Math.abs(m.weeklyVisitDeltaPct)}% this week (${m.visitsThisWeek} vs ${m.visitsPriorWeek} last week).`,
      whatHappenedAr: `انخفضت الزيارات المؤكدة بنسبة ${Math.abs(m.weeklyVisitDeltaPct)}% هذا الأسبوع (${m.visitsThisWeek} مقابل ${m.visitsPriorWeek}).`,
      whyItMattersEn: "Sudden drops often indicate missed QR scans at the counter rather than fewer shoppers.",
      whyItMattersAr: "الانخفاض المفاجئ غالباً ما يشير إلى عدم انتظام مسح الكود عند الكاشير.",
      recommendedActionEn: "Verify the Program QR stand is visible at checkout and remind cashiers to scan every visit.",
      recommendedActionAr: "تأكد من وضوح رمز QR على الكاشير وذكّر الموظفين بمسح كارت كل عميل.",
      segmentKey: "all_customers",
      supportingDataEn: `7d: ${m.visitsThisWeek} visits | Prior 7d: ${m.visitsPriorWeek} visits`,
      supportingDataAr: `آخر ٧ أيام: ${m.visitsThisWeek} زيارة | الأسبوع السابق: ${m.visitsPriorWeek} زيارة`,
    });
  }

  if (rule.publishedAt) {
    const daysLive = (nowMs - new Date(rule.publishedAt).getTime()) / 86400_000;
    if (daysLive >= 7 && m.totalConfirmedVisitsAllTime < 5) {
      insights.push({
        id: "low-operational-usage",
        severity: "info",
        whatHappenedEn: `Program has been live for ${Math.floor(daysLive)} days with ${m.totalConfirmedVisitsAllTime} confirmed visit(s).`,
        whatHappenedAr: `البرنامج منشور منذ ${Math.floor(daysLive)} يوم وسجّل ${m.totalConfirmedVisitsAllTime} زيارة مؤكدة فقط.`,
        whyItMattersEn: "Consistent counter scanning is required before retention metrics become meaningful.",
        whyItMattersAr: "الانتظام في تسجيل الزيارات عند الكاشير ضروري لظهور نتائج احتفاظ دقيقة.",
        recommendedActionEn: "Run a quick 2-minute cashier check and invite your next 10 regular customers to scan.",
        recommendedActionAr: "راجع خطوات المسح مع الكاشير في دقيقتين وادعُ أول ١٠ عملاء دائمين للتسجيل.",
        segmentKey: "all_customers",
        supportingDataEn: `${m.totalRegisteredCustomers} registered | ${m.totalConfirmedVisitsAllTime} visits`,
        supportingDataAr: `${m.totalRegisteredCustomers} عميل مسجل | ${m.totalConfirmedVisitsAllTime} زيارة`,
      });
    }
  }

  return insights;
}
