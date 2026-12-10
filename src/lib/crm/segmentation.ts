import { resolveGuidanceForCategory } from "@/lib/loyalty/activation-guidance";

export type CustomerSegmentKey =
  | "NEW"
  | "RETURNING"
  | "LOYAL"
  | "APPROACHING_REWARD"
  | "REWARD_READY"
  | "POTENTIALLY_INACTIVE"
  | "INSUFFICIENT_DATA";

export const CUSTOMER_SEGMENT_LABELS: Record<
  CustomerSegmentKey,
  { en: string; ar: string }
> = {
  REWARD_READY: { en: "Reward Ready", ar: "مكافأة متاحة" },
  APPROACHING_REWARD: { en: "Approaching Reward", ar: "قريب من المكافأة" },
  LOYAL: { en: "Loyal (4+ Visits)", ar: "عميل دائم (+٤ زيارات)" },
  RETURNING: { en: "Returning (2–3 Visits)", ar: "عميل عائد (٢-٣ زيارات)" },
  NEW: { en: "New Customer", ar: "عميل جديد" },
  POTENTIALLY_INACTIVE: { en: "Potentially Inactive", ar: "خمول محتمل" },
  INSUFFICIENT_DATA: { en: "Insufficient Data", ar: "بيانات غير كافية" },
};

export interface ClassifyCustomerInput {
  category: string;
  enrolledAt: string;
  totalVisits: number;
  currentStamps: number;
  requiredStamps: number;
  stampsPerVisit: number;
  lastVisitAt: string | null;
  availableRewardsCount: number;
  nowMs?: number;
}

export interface CustomerClassification {
  segment: CustomerSegmentKey;
  inactivityThresholdDays: number;
  isLimitationNote: string | null;
}

export function classifyCustomerSegment(
  input: ClassifyCustomerInput,
): CustomerClassification {
  const nowMs = input.nowMs ?? Date.now();
  const guidance = resolveGuidanceForCategory(input.category);
  const inactivityThresholdDays = Math.max(21, guidance.expectedVisitCycleDays * 2);

  if (input.availableRewardsCount > 0) {
    return { segment: "REWARD_READY", inactivityThresholdDays, isLimitationNote: null };
  }

  const req = Math.max(2, input.requiredStamps || 6);
  const step = Math.max(1, input.stampsPerVisit || 1);
  if (input.currentStamps > 0 && input.currentStamps < req && input.currentStamps + step >= req) {
    return { segment: "APPROACHING_REWARD", inactivityThresholdDays, isLimitationNote: null };
  }

  if (input.lastVisitAt) {
    const daysSinceLast = (nowMs - new Date(input.lastVisitAt).getTime()) / 86400_000;
    if (daysSinceLast > inactivityThresholdDays) {
      return { segment: "POTENTIALLY_INACTIVE", inactivityThresholdDays, isLimitationNote: null };
    }
  }

  if (input.totalVisits >= 4) {
    return { segment: "LOYAL", inactivityThresholdDays, isLimitationNote: null };
  }
  if (input.totalVisits >= 2) {
    return { segment: "RETURNING", inactivityThresholdDays, isLimitationNote: null };
  }

  const daysSinceEnroll = (nowMs - new Date(input.enrolledAt).getTime()) / 86400_000;
  if (input.totalVisits === 0 && daysSinceEnroll > inactivityThresholdDays) {
    return {
      segment: "INSUFFICIENT_DATA",
      inactivityThresholdDays,
      isLimitationNote: "Enrolled with no recorded visits yet.",
    };
  }

  return { segment: "NEW", inactivityThresholdDays, isLimitationNote: null };
}
