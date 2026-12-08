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
