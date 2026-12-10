import { describe, expect, it } from "vitest";
import { calculateRewardEconomics } from "../src/lib/analytics/roi";
import { recommendLoyaltyStrategy } from "../src/lib/loyalty/strategy-engine";

describe("Loyalty Strategy & Reward Economics Engine", () => {
  it("calculates positive unit economics, break-even, and monthly contribution accurately", () => {
    // Avg bill 150 EGP, 60% margin => 90 EGP contribution/purchase
    // Reward cost 45 EGP / 5 visits => 9 EGP reward cost/purchase
    // Net contribution = 90 - 9 = 81 EGP/purchase
    // Break-even = ceil(300 / 81) = 4 additional purchases
    // Monthly (20 extra) = 20 * 81 - 300 = 1320 EGP
    const res = calculateRewardEconomics({
      avgBillEgp: 150,
      contributionMarginPct: 60,
      rewardCostEgp: 45,
      requiredVisits: 5,
      assumedAdditionalPurchases: 20,
      subscriptionCostEgp: 300,
      baselineReturnSharePct: 0,
    });

    expect(res.hasCompleteFinancialInputs).toBe(true);
    expect(res.contributionPerPurchaseEgp).toBe(90);
    expect(res.expectedIncrementalRewardCostPerPurchaseEgp).toBe(9);
    expect(res.netContributionPerAdditionalPurchaseEgp).toBe(81);
    expect(res.breakEvenAdditionalPurchases).toBe(4);
    expect(res.estimatedIncrementalMonthlyContributionEgp).toBe(1320);
    expect(res.isNegativeContribution).toBe(false);
    expect(res.warningEn).toBeNull();
  });

  it("accounts for baseline returner cannibalization when configured", () => {
    const res = calculateRewardEconomics({
      avgBillEgp: 100,
      contributionMarginPct: 50, // 50 EGP contribution
      rewardCostEgp: 50,
      requiredVisits: 5, // 10 EGP base reward cost/visit
      assumedAdditionalPurchases: 10,
      subscriptionCostEgp: 300,
      baselineReturnSharePct: 50, // +10 EGP drag => 20 EGP effective reward cost
    });

    expect(res.expectedIncrementalRewardCostPerPurchaseEgp).toBe(10);
    expect(res.cannibalizedRewardDragPerAdditionalPurchaseEgp).toBe(10);
    expect(res.effectiveRewardCostPerAdditionalPurchaseEgp).toBe(20);
    expect(res.netContributionPerAdditionalPurchaseEgp).toBe(30);
    expect(res.breakEvenAdditionalPurchases).toBe(10);
    expect(res.estimatedIncrementalMonthlyContributionEgp).toBe(0);
  });

  it("warns on negative or zero contribution and returns null break-even safely", () => {
    const res = calculateRewardEconomics({
      avgBillEgp: 50,
      contributionMarginPct: 20, // 10 EGP contribution
      rewardCostEgp: 60,
      requiredVisits: 4, // 15 EGP reward cost => -5 EGP net
      assumedAdditionalPurchases: 10,
      subscriptionCostEgp: 300,
    });

    expect(res.isNegativeContribution).toBe(true);
    expect(res.netContributionPerAdditionalPurchaseEgp).toBe(-5);
    expect(res.breakEvenAdditionalPurchases).toBeNull();
    expect(res.warningEn).toContain("Warning");
  });

  it("handles skipped/missing financial inputs safely without NaN", () => {
    const res = calculateRewardEconomics({
      avgBillEgp: null,
      contributionMarginPct: null,
      rewardCostEgp: null,
      requiredVisits: 6,
      assumedAdditionalPurchases: 10,
    });

    expect(res.hasCompleteFinancialInputs).toBe(false);
    expect(res.breakEvenAdditionalPurchases).toBeNull();
    expect(res.estimatedIncrementalMonthlyContributionEgp).toBeNull();
    expect(res.isNegativeContribution).toBe(false);
  });

  it("recommends sustainable visit thresholds based on category, revisit cycle, and margin", () => {
    const cafeRec = recommendLoyaltyStrategy({
      category: "coffee_shop",
      avgBillEgp: 100,
      contributionMarginPct: 60,
      revisitIntervalDays: 3,
      rewardCostEgp: 35,
      currentProgram: "none",
      objective: "increase_repeat_visits",
    });

    expect(cafeRec.requiredVisits).toBeGreaterThanOrEqual(5);
    expect(cafeRec.stampsPerVisit).toBe(1);

    const lowMarginRec = recommendLoyaltyStrategy({
      category: "barbershop",
      avgBillEgp: 100,
      contributionMarginPct: 20, // 20 EGP/visit => 40% cap = 8 EGP/visit
      revisitIntervalDays: 21,
      rewardCostEgp: 80, // needs >= 10 visits to protect margin
      currentProgram: "paper_cards",
      objective: "encourage_retention",
    });

    expect(lowMarginRec.requiredVisits).toBe(10);
  });
});
