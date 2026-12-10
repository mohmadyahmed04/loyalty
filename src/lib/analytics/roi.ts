export interface RoiCalculatorInput {
  avgPurchaseEgp: number;
  contributionMarginPct: number;
  estimatedExtraVisits: number;
  subscriptionCostEgp?: number;
}

export interface RoiCalculatorOutput {
  estimatedAdditionalRevenue: number;
  estimatedContribution: number;
  subscriptionCost: number;
  netContributionAfterSubscription: number;
  breakEvenVisits: number | null;
}

export function calculateRetentionRoi(input: RoiCalculatorInput): RoiCalculatorOutput {
  const avgPurchase = Math.max(0, Number.isFinite(input.avgPurchaseEgp) ? input.avgPurchaseEgp : 0);
  const marginPct = Math.min(
    100,
    Math.max(0, Number.isFinite(input.contributionMarginPct) ? input.contributionMarginPct : 0),
  );
  const extraVisits = Math.max(
    0,
    Math.round(Number.isFinite(input.estimatedExtraVisits) ? input.estimatedExtraVisits : 0),
  );
  const subscriptionCost = Math.max(0, input.subscriptionCostEgp ?? 300);

  const estimatedAdditionalRevenue = Math.round(avgPurchase * extraVisits * 100) / 100;
  const estimatedContribution =
    Math.round(estimatedAdditionalRevenue * (marginPct / 100) * 100) / 100;
  const netContributionAfterSubscription =
    Math.round((estimatedContribution - subscriptionCost) * 100) / 100;

  const contributionPerVisit = avgPurchase * (marginPct / 100);
  const breakEvenVisits =
    contributionPerVisit > 0 ? Math.ceil(subscriptionCost / contributionPerVisit) : null;

  return {
    estimatedAdditionalRevenue,
    estimatedContribution,
    subscriptionCost,
    netContributionAfterSubscription,
    breakEvenVisits,
  };
}

// ============================================================================
// Reward Economics Engine (Unit Economics + Cannibalization + Break-even)
// ============================================================================

export interface RewardEconomicsInput {
  /** Average customer bill in EGP (null/undefined if skipped by merchant) */
  avgBillEgp: number | null;
  /** Contribution margin % before loyalty rewards, 0..100 (null/undefined if skipped) */
  contributionMarginPct: number | null;
  /** Estimated fulfillment cost of one reward in EGP (null/undefined if skipped) */
  rewardCostEgp: number | null;
  /** Visits required to earn 1 reward (2..30) */
  requiredVisits: number;
  /** Assumed additional repeat purchases per month */
  assumedAdditionalPurchases: number;
  /** Monthly Recall subscription cost in EGP (default 300) */
  subscriptionCostEgp?: number;
  /**
   * Share (0..100%) of rewards issued to baseline customers who would have
   * returned anyway (optional cannibalization adjustment, default 0).
   */
  baselineReturnSharePct?: number;
}

export interface RewardEconomicsOutput {
  hasCompleteFinancialInputs: boolean;
  subscriptionCostEgp: number;
  contributionPerPurchaseEgp: number | null;
  expectedIncrementalRewardCostPerPurchaseEgp: number | null;
  cannibalizedRewardDragPerAdditionalPurchaseEgp: number;
  effectiveRewardCostPerAdditionalPurchaseEgp: number | null;
  netContributionPerAdditionalPurchaseEgp: number | null;
  breakEvenAdditionalPurchases: number | null;
  estimatedIncrementalMonthlyContributionEgp: number | null;
  isNegativeContribution: boolean;
  warningEn: string | null;
  warningAr: string | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calculateRewardEconomics(input: RewardEconomicsInput): RewardEconomicsOutput {
  const subscriptionCostEgp = Math.max(
    0,
    Number.isFinite(input.subscriptionCostEgp ?? 300) ? (input.subscriptionCostEgp ?? 300) : 300,
  );
  const requiredVisits = Math.min(30, Math.max(2, Math.round(input.requiredVisits || 5)));
  const assumedAdditionalPurchases = Math.max(
    0,
    Math.round(Number.isFinite(input.assumedAdditionalPurchases) ? input.assumedAdditionalPurchases : 0),
  );
  const baselineSharePct = Math.min(
    90,
    Math.max(0, Number.isFinite(input.baselineReturnSharePct ?? 0) ? (input.baselineReturnSharePct ?? 0) : 0),
  );

  const validBill =
    input.avgBillEgp !== null &&
    input.avgBillEgp !== undefined &&
    Number.isFinite(input.avgBillEgp) &&
    input.avgBillEgp > 0;
  const validMargin =
    input.contributionMarginPct !== null &&
    input.contributionMarginPct !== undefined &&
    Number.isFinite(input.contributionMarginPct) &&
    input.contributionMarginPct >= 0;
  const validRewardCost =
    input.rewardCostEgp !== null &&
    input.rewardCostEgp !== undefined &&
    Number.isFinite(input.rewardCostEgp) &&
    input.rewardCostEgp >= 0;

  if (!validBill || !validMargin || !validRewardCost) {
    return {
      hasCompleteFinancialInputs: false,
      subscriptionCostEgp,
      contributionPerPurchaseEgp: null,
      expectedIncrementalRewardCostPerPurchaseEgp: null,
      cannibalizedRewardDragPerAdditionalPurchaseEgp: 0,
      effectiveRewardCostPerAdditionalPurchaseEgp: null,
      netContributionPerAdditionalPurchaseEgp: null,
      breakEvenAdditionalPurchases: null,
      estimatedIncrementalMonthlyContributionEgp: null,
      isNegativeContribution: false,
      warningEn:
        "Financial fields were skipped or incomplete. Enter average bill, margin %, and reward cost to simulate unit economics.",
      warningAr:
        "لم يتم إدخال جميع الأرقام المالية. أدخل متوسط الفاتورة وهامش الربح وتكلفة المكافأة لمحاكاة الجدوى المالية.",
    };
  }

  const avgBill = input.avgBillEgp!;
  const marginPct = Math.min(100, input.contributionMarginPct!);
  const rewardCost = input.rewardCostEgp!;

  const contributionPerPurchaseEgp = round2(avgBill * (marginPct / 100));
  const expectedIncrementalRewardCostPerPurchaseEgp = round2(rewardCost / requiredVisits);

  // If baselineSharePct > 0, account for rewards granted to baseline repeaters
  const baselineRatio = baselineSharePct / 100;
  const cannibalizedRewardDragPerAdditionalPurchaseEgp =
    baselineRatio > 0
      ? round2(expectedIncrementalRewardCostPerPurchaseEgp * (baselineRatio / (1 - baselineRatio)))
      : 0;

  const effectiveRewardCostPerAdditionalPurchaseEgp = round2(
    expectedIncrementalRewardCostPerPurchaseEgp + cannibalizedRewardDragPerAdditionalPurchaseEgp,
  );

  const netContributionPerAdditionalPurchaseEgp = round2(
    contributionPerPurchaseEgp - effectiveRewardCostPerAdditionalPurchaseEgp,
  );

  const isNegativeContribution = netContributionPerAdditionalPurchaseEgp <= 0;

  const breakEvenAdditionalPurchases =
    netContributionPerAdditionalPurchaseEgp > 0
      ? Math.ceil(subscriptionCostEgp / netContributionPerAdditionalPurchaseEgp)
      : null;

  const estimatedIncrementalMonthlyContributionEgp = round2(
    assumedAdditionalPurchases * netContributionPerAdditionalPurchaseEgp - subscriptionCostEgp,
  );

  let warningEn: string | null = null;
  let warningAr: string | null = null;

  if (isNegativeContribution) {
    warningEn =
      "Warning: Reward cost per visit equals or exceeds your contribution per purchase. Increase required visits or lower reward cost to avoid negative unit economics.";
    warningAr =
      "تحذير: تكلفة المكافأة لكل زيارة تساوي أو تتجاوز صافي ربح الزيارة الواحدة. زِد عدد الزيارات المطلوبة أو خفّض تكلفة المكافأة لتجنب الخسارة.";
  } else if (breakEvenAdditionalPurchases !== null && breakEvenAdditionalPurchases > 40) {
    warningEn =
      `High break-even threshold (${breakEvenAdditionalPurchases} extra visits/month). Consider slightly increasing required visits or choosing a higher-margin reward.`;
    warningAr =
      `نقطة التعادل مرتفعة (${breakEvenAdditionalPurchases} زيارة إضافية شهرياً). فكر في زيادة عدد الزيارات المطلوبة أو اختيار مكافأة بتكلفة أقل.`;
  }

  return {
    hasCompleteFinancialInputs: true,
    subscriptionCostEgp,
    contributionPerPurchaseEgp,
    expectedIncrementalRewardCostPerPurchaseEgp,
    cannibalizedRewardDragPerAdditionalPurchaseEgp,
    effectiveRewardCostPerAdditionalPurchaseEgp,
    netContributionPerAdditionalPurchaseEgp,
    breakEvenAdditionalPurchases,
    estimatedIncrementalMonthlyContributionEgp,
    isNegativeContribution,
    warningEn,
    warningAr,
  };
}
