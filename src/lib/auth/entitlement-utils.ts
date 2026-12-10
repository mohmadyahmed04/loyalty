export type PlanFeatureKey =
  | "customer_database"
  | "csv_export"
  | "basic_analytics"
  | "recall_advisor"
  | "recall_insights"
  | "partner_coaching";

export type PlanFeatureMap = Record<PlanFeatureKey, boolean>;

export function resolvePlanFeatureFlags(input: {
  operational: boolean;
  planCode: string;
  rawFeatureFlags?: Record<string, unknown> | null;
}): PlanFeatureMap {
  if (!input.operational) {
    return {
      customer_database: true, // Read-only preserved
      csv_export: false,
      basic_analytics: false,
      recall_advisor: false,
      recall_insights: false,
      partner_coaching: false,
    };
  }

  const flags = input.rawFeatureFlags ?? {};
  const isGrowthOrHigher = input.planCode === "growth" || input.planCode === "partner";
  const isPartner = input.planCode === "partner";

  return {
    customer_database:
      typeof flags.customer_database === "boolean" ? flags.customer_database : true,
    csv_export:
      typeof flags.csv_export === "boolean" ? flags.csv_export : true,
    basic_analytics:
      typeof flags.basic_analytics === "boolean" ? flags.basic_analytics : true,
    recall_advisor:
      typeof flags.recall_advisor === "boolean" ? flags.recall_advisor : isGrowthOrHigher,
    recall_insights:
      typeof flags.recall_insights === "boolean" ? flags.recall_insights : isGrowthOrHigher,
    partner_coaching:
      typeof flags.partner_coaching === "boolean" ? flags.partner_coaching : isPartner,
  };
}

export function isSubscriptionActiveOrTrial(sub: {
  status: string;
  trial_ends_at?: string | null;
  current_period_ends_at?: string | null;
} | null): boolean {
  if (!sub) return false;
  const now = Date.now();
  if (sub.status === "ACTIVE") {
    if (!sub.current_period_ends_at) return true;
    return new Date(sub.current_period_ends_at).getTime() > now;
  }
  if (sub.status === "TRIAL") {
    if (!sub.trial_ends_at) return false;
    return new Date(sub.trial_ends_at).getTime() > now;
  }
  return false;
}
