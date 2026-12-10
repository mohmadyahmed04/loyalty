import {
  resolveGuidanceForCategory,
  type BusinessSubCategory,
} from "./activation-guidance";
import { calculateRewardEconomics, type RewardEconomicsOutput } from "../analytics/roi";

export type LoyaltyObjective =
  | "increase_repeat_visits"
  | "encourage_retention"
  | "increase_frequency"
  | "reward_loyal_customers";

export type ExistingLoyaltyProgramType =
  | "none"
  | "paper_cards"
  | "manual_discounts"
  | "other_app";

export interface StrategyQuestionnaireInput {
  category: BusinessSubCategory;
  avgBillEgp: number | null;
  contributionMarginPct: number | null;
  revisitIntervalDays: number | null;
  rewardCostEgp: number | null;
  currentProgram: ExistingLoyaltyProgramType;
  objective: LoyaltyObjective;
}

export interface LoyaltyStrategyRecommendation {
  recommendedTemplateSlug: string;
  programNameEn: string;
  programNameAr: string;
  offerTitleEn: string;
  offerTitleAr: string;
  rewardTitleEn: string;
  rewardTitleAr: string;
  rewardDescriptionEn: string;
  rewardDescriptionAr: string;
  requiredVisits: number;
  stampsPerVisit: 1;
  rationaleEn: string;
  rationaleAr: string;
  economics: RewardEconomicsOutput;
  disclaimerEn: string;
  disclaimerAr: string;
}

/**
 * Deterministic rule-based Loyalty Strategy Recommendation Engine.
 * Produces an editable starting suggestion (never overrides existing rules
 * or claims guaranteed profit).
 */
export function recommendLoyaltyStrategy(
  input: StrategyQuestionnaireInput,
): LoyaltyStrategyRecommendation {
  const guidance = resolveGuidanceForCategory(input.category);
  let requiredVisits = guidance.recommendedStamps;

  // 1. Adjust threshold by revisit frequency
  const revisitDays = input.revisitIntervalDays ?? guidance.expectedVisitCycleDays;
  if (revisitDays <= 5) {
    // High-frequency (e.g., daily cafe / bakery): 5-6 visits keeps reward within ~1 month
    requiredVisits = Math.max(5, Math.min(7, requiredVisits));
  } else if (revisitDays >= 25) {
    // Low-frequency (e.g., barber, beauty, clothing, shoes, perfume): 3-4 visits avoids discouragement
    requiredVisits = Math.max(3, Math.min(4, requiredVisits));
  }

  // 2. Adjust threshold by objective
  if (input.objective === "increase_frequency" && requiredVisits > 4) {
    requiredVisits = Math.max(4, requiredVisits - 1);
  } else if (input.objective === "reward_loyal_customers" && requiredVisits < 8) {
    requiredVisits = Math.min(8, requiredVisits + 1);
  }

  // 3. Guard unit economics if financial inputs were provided
  if (
    input.avgBillEgp !== null &&
    input.avgBillEgp > 0 &&
    input.contributionMarginPct !== null &&
    input.contributionMarginPct > 0 &&
    input.rewardCostEgp !== null &&
    input.rewardCostEgp > 0
  ) {
    const contributionPerVisit = input.avgBillEgp * (input.contributionMarginPct / 100);
    if (contributionPerVisit > 0) {
      // Ensure reward cost per visit <= 40% of contribution per visit when feasible (capped at 12 visits)
      const minSafeVisits = Math.ceil(input.rewardCostEgp / (contributionPerVisit * 0.4));
      if (minSafeVisits > requiredVisits) {
        requiredVisits = Math.min(12, Math.max(requiredVisits, minSafeVisits));
      }
    }
  }

  const offerTitleEn = `Complete ${requiredVisits} visits, get ${guidance.rewardExampleEn}`;
  const offerTitleAr = `اكمل ${requiredVisits} زيارات واحصل على ${guidance.rewardExampleAr}`;

  const economics = calculateRewardEconomics({
    avgBillEgp: input.avgBillEgp,
    contributionMarginPct: input.contributionMarginPct,
    rewardCostEgp: input.rewardCostEgp,
    requiredVisits,
    assumedAdditionalPurchases: 15,
    subscriptionCostEgp: 300,
  });

  const rationaleEn = `Starting suggestion for ${guidance.labelEn}: ${requiredVisits} visits balances customer motivation with a ~${revisitDays}-day revisit cycle.`;
  const rationaleAr = `اقتراح مبدئي لنشاط ${guidance.labelAr}: ${requiredVisits} زيارات يحقق توازناً بين تحفيز العميل ومعدل عودته (~${revisitDays} يوم).`;

  return {
    recommendedTemplateSlug: guidance.recommendedTemplateSlug,
    programNameEn: guidance.programNameEn,
    programNameAr: guidance.programNameAr,
    offerTitleEn,
    offerTitleAr,
    rewardTitleEn: guidance.rewardExampleEn,
    rewardTitleAr: guidance.rewardExampleAr,
    rewardDescriptionEn: `Earn 1 stamp per qualifying visit. Redeem after ${requiredVisits} stamps.`,
    rewardDescriptionAr: `احصل على ختم واحد في كل زيارة مؤهلة، واستبدل مكافأتك عند إتمام ${requiredVisits} أختام.`,
    requiredVisits,
    stampsPerVisit: 1,
    rationaleEn,
    rationaleAr,
    economics,
    disclaimerEn:
      "Starting suggestion only — adjust visits and reward freely based on your margins.",
    disclaimerAr:
      "هذا مجرد اقتراح مبدئي قابل للتعديل بالكامل حسب هوامش ربح نشاطك.",
  };
}
