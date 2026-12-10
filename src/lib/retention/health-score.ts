import { resolveGuidanceForCategory } from "@/lib/loyalty/activation-guidance";

export const HEALTH_SCORE_MODEL_V1 = {
  version: "v1.0.0",
  weights: {
    publishedProgram: 15,
    firstCustomer: 15,
    operationalUsage: 20,
    returningActivity: 25,
    engagement: 10,
    feedbackSupport: 15,
  },
  thresholds: {
    healthyMin: 80,
    needsAttentionMin: 50,
    onboardingPublishDeadlineDays: 3,
    firstCustomerDeadlineDays: 3,
    scannerInterruptionDays: 14,
    subscriptionExpiringDays: 5,
  },
} as const;

export type HealthRiskLevel =
  | "HEALTHY"
  | "NEEDS_ATTENTION"
  | "AT_RISK"
  | "INSUFFICIENT_DATA";

export type HealthConfidenceLevel = "HIGH" | "MEDIUM" | "LOW";

export type WarningRuleKey =
  | "NO_PROGRAM_PUBLISHED"
  | "NO_FIRST_CUSTOMER"
  | "SCANNER_INTERRUPTION"
  | "NO_REPEAT_VISITS"
  | "CRITICAL_SUPPORT_ISSUE"
  | "NEGATIVE_FEEDBACK"
  | "SUBSCRIPTION_EXPIRING"
  | "SUBSCRIPTION_EXPIRED";

export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface MerchantHealthInput {
  organizationId: string;
  organizationName: string;
  category: string;
  accountCreatedAt: string;
  subscriptionStatus: string;
  subscriptionActivatedAt: string | null;
  subscriptionPeriodEndsAt: string | null;
  hasPendingRenewalRequest: boolean;
  isSeasonallyClosed: boolean;
  hasPublishedProgram: boolean;
  programPublishedAt: string | null;
  totalCustomers: number;
  firstCustomerAt: string | null;
  visitsLast14Days: number;
  visitsPrior14Days: number;
  totalConfirmedVisits: number;
  returningCustomersCount: number;
  engagementEventsLast14Days: number;
  latestFeedbackScore: number | null; // 0..10 NPS or scaled CSAT
  hasOpenCriticalSupportIssue: boolean;
  openSupportIssuesCount: number;
  nowMs?: number;
}

export interface TriggeredWarning {
  rule: WarningRuleKey;
  priority: TaskPriority;
  dueInDays: number;
  supportingEvidence: Record<string, unknown>;
  recommendedIntervention: string;
}

export interface HealthScoreBreakdown {
  programPublishedScore: number; // 0..15
  firstCustomerScore: number; // 0..15
  operationalUsageScore: number; // 0..20
  returningActivityScore: number; // 0..25
  engagementScore: number; // 0..10
  feedbackSupportScore: number; // 0..15
  notes: string[];
}

export interface MerchantHealthEvaluation {
  organizationId: string;
  modelVersion: string;
  healthScore: number;
  riskLevel: HealthRiskLevel;
  confidenceLevel: HealthConfidenceLevel;
  isInsufficientData: boolean;
  hasCriticalOverride: boolean;
  breakdown: HealthScoreBreakdown;
  warnings: TriggeredWarning[];
}

function daysBetween(iso: string | null, nowMs: number): number | null {
  if (!iso) return null;
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return null;
  return (nowMs - ts) / 86400_000;
}

export function evaluateMerchantHealth(
  input: MerchantHealthInput,
  config = HEALTH_SCORE_MODEL_V1,
): MerchantHealthEvaluation {
  const nowMs = input.nowMs ?? Date.now();
  const guidance = resolveGuidanceForCategory(input.category);
  const expectedCycleDays = guidance.expectedVisitCycleDays;

  const accountAgeDays = Math.max(0, daysBetween(input.accountCreatedAt, nowMs) ?? 0);
  const subAgeDays = daysBetween(input.subscriptionActivatedAt, nowMs);
  const daysSincePublished = daysBetween(input.programPublishedAt, nowMs);
  const daysSinceFirstCustomer = daysBetween(input.firstCustomerAt, nowMs);

  const notes: string[] = [];

  // 1. Published Loyalty Program (15 pts)
  const programPublishedScore = input.hasPublishedProgram ? config.weights.publishedProgram : 0;

  // 2. First Real Customer Registered (15 pts)
  const firstCustomerScore = input.totalCustomers >= 1 ? config.weights.firstCustomer : 0;

  // 3. Consistent Operational Usage (20 pts)
  let operationalUsageScore = 0;
  if (input.isSeasonallyClosed) {
    operationalUsageScore = 15; // Neutral grace during seasonal closure
    notes.push("Seasonal closure active: operational usage score preserved.");
  } else if (input.visitsLast14Days >= 15) {
    operationalUsageScore = 20;
  } else if (input.visitsLast14Days >= 5) {
    operationalUsageScore = 14;
  } else if (input.visitsLast14Days >= 1) {
    operationalUsageScore = 8;
  } else if (subAgeDays !== null && subAgeDays < 7) {
    operationalUsageScore = 10; // Early grace period
    notes.push("New subscription (<7d): early grace applied to operational usage.");
  }

  // 4. Observed Returning Customer Activity (25 pts)
  // Lifecycle-aware: never penalize before expected customer revisit window
  const observationWindowDays = Math.max(14, expectedCycleDays);
  const withinRepeatGraceWindow =
    daysSinceFirstCustomer === null || daysSinceFirstCustomer < observationWindowDays;

  let returningActivityScore = 0;
  if (withinRepeatGraceWindow) {
    returningActivityScore = 15; // Neutral baseline until observation window completes
    notes.push(
      `Within ${observationWindowDays}-day revisit window: repeat-visit penalty withheld.`,
    );
  } else if (input.returningCustomersCount >= 5) {
    returningActivityScore = 25;
  } else if (input.returningCustomersCount >= 2) {
    returningActivityScore = 18;
  } else if (input.returningCustomersCount >= 1) {
    returningActivityScore = 12;
  }

  // 5. Merchant Dashboard / Value Report Engagement (10 pts)
  let engagementScore = 0;
  if (input.engagementEventsLast14Days >= 3) {
    engagementScore = 10;
  } else if (input.engagementEventsLast14Days >= 1) {
    engagementScore = 6;
  }

  // 6. Merchant Feedback & Unresolved Support Issues (15 pts)
  // Do NOT classify merchant as satisfied merely because no complaint was recorded
  let feedbackSupportScore = 8; // Neutral baseline when no feedback recorded & no open issues
  if (input.hasOpenCriticalSupportIssue) {
    feedbackSupportScore = 0;
    notes.push("Open critical support issue reduces feedback/support score to 0.");
  } else if (input.openSupportIssuesCount > 0) {
    feedbackSupportScore = 4;
  } else if (input.latestFeedbackScore !== null) {
    if (input.latestFeedbackScore >= 8) {
      feedbackSupportScore = 15; // Verified positive feedback
    } else if (input.latestFeedbackScore >= 6) {
      feedbackSupportScore = 10;
    } else {
      feedbackSupportScore = 3; // Negative feedback
    }
  } else {
    notes.push("No feedback recorded yet (neutral 8/15 assigned—not treated as satisfied).");
  }

  const healthScore =
    programPublishedScore +
    firstCustomerScore +
    operationalUsageScore +
    returningActivityScore +
    engagementScore +
    feedbackSupportScore;

  // Confidence & Insufficient-Data state
  const isVeryNewAccount =
    accountAgeDays < 7 &&
    input.totalConfirmedVisits === 0 &&
    !input.hasOpenCriticalSupportIssue &&
    input.subscriptionStatus !== "EXPIRED";

  let confidenceLevel: HealthConfidenceLevel = "HIGH";
  if (isVeryNewAccount || (withinRepeatGraceWindow && input.totalConfirmedVisits < 3)) {
    confidenceLevel = "LOW";
  } else if (input.latestFeedbackScore === null || input.totalCustomers < 5) {
    confidenceLevel = "MEDIUM";
  }

  // Early Churn Warning Rules (8 deterministic rules)
  const warnings: TriggeredWarning[] = [];

  if (
    !input.hasPublishedProgram &&
    subAgeDays !== null &&
    subAgeDays >= config.thresholds.onboardingPublishDeadlineDays
  ) {
    warnings.push({
      rule: "NO_PROGRAM_PUBLISHED",
      priority: "HIGH",
      dueInDays: 1,
      supportingEvidence: { subscriptionAgeDays: Math.floor(subAgeDays) },
      recommendedIntervention:
        "Contact merchant to complete Card Studio setup and publish their Program QR.",
    });
  }

  if (
    input.hasPublishedProgram &&
    input.totalCustomers === 0 &&
    daysSincePublished !== null &&
    daysSincePublished >= config.thresholds.firstCustomerDeadlineDays
  ) {
    warnings.push({
      rule: "NO_FIRST_CUSTOMER",
      priority: "HIGH",
      dueInDays: 1,
      supportingEvidence: { daysSincePublished: Math.floor(daysSincePublished) },
      recommendedIntervention:
        "Send counter QR placement guide and 2-sentence cashier enrollment script.",
    });
  }

  if (
    !input.isSeasonallyClosed &&
    input.hasPublishedProgram &&
    input.visitsPrior14Days >= 3 &&
    input.visitsLast14Days === 0
  ) {
    warnings.push({
      rule: "SCANNER_INTERRUPTION",
      priority: "HIGH",
      dueInDays: 1,
      supportingEvidence: {
        visitsPrior14Days: input.visitsPrior14Days,
        visitsLast14Days: input.visitsLast14Days,
      },
      recommendedIntervention:
        "Check if staff changed or scanner access broke—valid visits dropped to 0 over 14 days.",
    });
  }

  if (
    !withinRepeatGraceWindow &&
    input.totalCustomers >= 3 &&
    input.returningCustomersCount === 0
  ) {
    warnings.push({
      rule: "NO_REPEAT_VISITS",
      priority: "MEDIUM",
      dueInDays: 3,
      supportingEvidence: {
        totalCustomers: input.totalCustomers,
        observationWindowDays,
      },
      recommendedIntervention:
        "Review reward threshold attractiveness and remind cashiers to scan returning visitors.",
    });
  }

  if (input.hasOpenCriticalSupportIssue) {
    warnings.push({
      rule: "CRITICAL_SUPPORT_ISSUE",
      priority: "URGENT",
      dueInDays: 0,
      supportingEvidence: { openSupportIssuesCount: input.openSupportIssuesCount },
      recommendedIntervention:
        "Resolve open critical technical/support issue immediately (overrides score priority).",
    });
  }

  if (input.latestFeedbackScore !== null && input.latestFeedbackScore <= 5) {
    warnings.push({
      rule: "NEGATIVE_FEEDBACK",
      priority: "HIGH",
      dueInDays: 1,
      supportingEvidence: { latestFeedbackScore: input.latestFeedbackScore },
      recommendedIntervention:
        "Reach out to merchant owner to address low satisfaction score.",
    });
  }

  const daysUntilExpiry =
    input.subscriptionPeriodEndsAt !== null
      ? -(daysBetween(input.subscriptionPeriodEndsAt, nowMs) ?? 0)
      : null;

  if (
    input.subscriptionStatus === "ACTIVE" &&
    daysUntilExpiry !== null &&
    daysUntilExpiry >= 0 &&
    daysUntilExpiry <= config.thresholds.subscriptionExpiringDays &&
    !input.hasPendingRenewalRequest
  ) {
    warnings.push({
      rule: "SUBSCRIPTION_EXPIRING",
      priority: "URGENT",
      dueInDays: 1,
      supportingEvidence: { daysUntilExpiry: Math.ceil(daysUntilExpiry) },
      recommendedIntervention:
        "Send friendly InstaPay renewal reminder with 300 EGP transfer instructions.",
    });
  }

  if (input.subscriptionStatus === "EXPIRED") {
    warnings.push({
      rule: "SUBSCRIPTION_EXPIRED",
      priority: "URGENT",
      dueInDays: 1,
      supportingEvidence: { subscriptionPeriodEndsAt: input.subscriptionPeriodEndsAt },
      recommendedIntervention:
        "Run renewal/win-back outreach and record churn reason if merchant declines.",
    });
  }

  const hasCriticalOverride =
    input.hasOpenCriticalSupportIssue || input.subscriptionStatus === "EXPIRED";

  let riskLevel: HealthRiskLevel;
  if (isVeryNewAccount) {
    riskLevel = "INSUFFICIENT_DATA";
  } else if (hasCriticalOverride || healthScore < config.thresholds.needsAttentionMin) {
    riskLevel = "AT_RISK";
  } else if (healthScore >= config.thresholds.healthyMin) {
    riskLevel = "HEALTHY";
  } else {
    riskLevel = "NEEDS_ATTENTION";
  }

  return {
    organizationId: input.organizationId,
    modelVersion: config.version,
    healthScore,
    riskLevel,
    confidenceLevel,
    isInsufficientData: isVeryNewAccount,
    hasCriticalOverride,
    breakdown: {
      programPublishedScore,
      firstCustomerScore,
      operationalUsageScore,
      returningActivityScore,
      engagementScore,
      feedbackSupportScore,
      notes,
    },
    warnings,
  };
}
