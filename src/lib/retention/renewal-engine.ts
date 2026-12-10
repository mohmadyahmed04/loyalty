export type RenewalTimelineState =
  | "7D_BEFORE"
  | "3D_BEFORE"
  | "1D_BEFORE"
  | "EXPIRATION_DAY"
  | "3D_AFTER"
  | "7D_AFTER"
  | "NOT_DUE"
  | "NOT_APPLICABLE";

export interface RenewalTimelineInfo {
  state: RenewalTimelineState;
  daysDelta: number | null; // positive = days remaining, negative = days past expiry
  labelEn: string;
  labelAr: string;
  urgency: "normal" | "soon" | "urgent" | "expired";
}

export function computeRenewalTimeline(input: {
  status: string;
  currentPeriodEndsAt: string | null;
  nowMs?: number;
}): RenewalTimelineInfo {
  const nowMs = input.nowMs ?? Date.now();
  if (!input.currentPeriodEndsAt || input.status === "UNPAID" || input.status === "PENDING_PAYMENT") {
    return {
      state: "NOT_APPLICABLE",
      daysDelta: null,
      labelEn: "Not Yet Activated",
      labelAr: "لم يتم التفعيل بعد",
      urgency: "normal",
    };
  }

  const endMs = new Date(input.currentPeriodEndsAt).getTime();
  if (!Number.isFinite(endMs)) {
    return {
      state: "NOT_APPLICABLE",
      daysDelta: null,
      labelEn: "Unknown Expiry",
      labelAr: "تاريخ انتهاء غير محدد",
      urgency: "normal",
    };
  }

  const diffDays = (endMs - nowMs) / 86400_000;

  if (diffDays > 7) {
    return {
      state: "NOT_DUE",
      daysDelta: Math.ceil(diffDays),
      labelEn: `${Math.ceil(diffDays)} days remaining`,
      labelAr: `متبقي ${Math.ceil(diffDays)} يوم`,
      urgency: "normal",
    };
  }
  if (diffDays > 3) {
    return {
      state: "7D_BEFORE",
      daysDelta: Math.ceil(diffDays),
      labelEn: "7 Days Before Expiration",
      labelAr: "قبل الانتهاء بـ ٧ أيام",
      urgency: "soon",
    };
  }
  if (diffDays > 1) {
    return {
      state: "3D_BEFORE",
      daysDelta: Math.ceil(diffDays),
      labelEn: "3 Days Before Expiration",
      labelAr: "قبل الانتهاء بـ ٣ أيام",
      urgency: "urgent",
    };
  }
  if (diffDays > 0) {
    return {
      state: "1D_BEFORE",
      daysDelta: 1,
      labelEn: "1 Day Before Expiration",
      labelAr: "قبل الانتهاء بيوم واحد",
      urgency: "urgent",
    };
  }
  if (diffDays > -1) {
    return {
      state: "EXPIRATION_DAY",
      daysDelta: 0,
      labelEn: "Expiration Date (Due Today)",
      labelAr: "تاريخ الانتهاء (اليوم)",
      urgency: "expired",
    };
  }
  if (diffDays >= -3) {
    return {
      state: "3D_AFTER",
      daysDelta: Math.floor(diffDays),
      labelEn: "Within 3 Days After Expiration",
      labelAr: "خلال ٣ أيام بعد الانتهاء",
      urgency: "expired",
    };
  }
  return {
    state: "7D_AFTER",
    daysDelta: Math.floor(diffDays),
    labelEn: "4+ Days After Expiration",
    labelAr: "بعد الانتهاء بـ ٤+ أيام",
    urgency: "expired",
  };
}

// ============================================================================
// 12 Churn Reasons & Matched Win-Back Playbooks
// ============================================================================

export const CHURN_REASON_CODES = [
  "PRICE",
  "INSUFFICIENT_VALUE",
  "LOW_PARTICIPATION",
  "STAFF_DIFFICULTY",
  "TECHNICAL_PROBLEMS",
  "WEAK_OFFER",
  "BUSINESS_CLOSURE",
  "SEASONAL_INACTIVITY",
  "PAYMENT_DIFFICULTY",
  "COMPETITOR_SWITCH",
  "OTHER",
  "UNKNOWN",
] as const;

export type ChurnReasonCode = (typeof CHURN_REASON_CODES)[number];

export const CHURN_REASON_LABELS: Record<ChurnReasonCode, { en: string; ar: string }> = {
  PRICE: { en: "Price (300 EGP/mo)", ar: "السعر (٣٠٠ ج.م/شهر)" },
  INSUFFICIENT_VALUE: { en: "Insufficient Perceived Value", ar: "عدم وضوح العائد أو القيمة" },
  LOW_PARTICIPATION: { en: "Low Customer Participation", ar: "ضعف إقبال العملاء على التسجيل" },
  STAFF_DIFFICULTY: { en: "Staff Adoption Difficulty", ar: "صعوبة استخدام الموظفين للماسح" },
  TECHNICAL_PROBLEMS: { en: "Technical Problems", ar: "مشاكل تقنية" },
  WEAK_OFFER: { en: "Weak Loyalty Offer", ar: "ضعف جاذبية المكافأة" },
  BUSINESS_CLOSURE: { en: "Business Closure", ar: "إغلاق النشاط التجاري" },
  SEASONAL_INACTIVITY: { en: "Seasonal Inactivity", ar: "توقف موسمي مؤقت" },
  PAYMENT_DIFFICULTY: { en: "Payment / InstaPay Difficulty", ar: "صعوبة في الدفع أو التحويل" },
  COMPETITOR_SWITCH: { en: "Switched to Competitor", ar: "الانتقال لمنافس آخر" },
  OTHER: { en: "Other", ar: "سبب آخر" },
  UNKNOWN: { en: "Unknown", ar: "غير معروف" },
};

export interface WinBackPlaybook {
  key: string;
  titleEn: string;
  actionEn: string;
  actionAr: string;
}

export function getWinBackPlaybookForReason(reason: ChurnReasonCode): WinBackPlaybook {
  switch (reason) {
    case "PRICE":
    case "INSUFFICIENT_VALUE":
      return {
        key: "ECONOMICS_AND_USAGE_REVIEW",
        titleEn: "Economics & Actual Usage Review",
        actionEn:
          "Review the merchant's actual recorded visits, returning customers, and unit economics without promising unsupported ROI or auto-granting discounts.",
        actionAr:
          "مراجعة الزيارات الفعلية والعملاء العائدين واقتصاديات المكافأة مع التاجر بدون وعود غير موثقة أو خصومات تلقائية.",
      };
    case "LOW_PARTICIPATION":
    case "STAFF_DIFFICULTY":
      return {
        key: "SETUP_AND_TRAINING_REVIEW",
        titleEn: "Short Setup & Cashier Training Review",
        actionEn:
          "Offer a 5-minute counter QR placement check and staff scanner walkthrough.",
        actionAr:
          "عرض مراجعة سريعة (٥ دقائق) لوضع رمز QR وتدريب الكاشير على الماسح.",
      };
    case "WEAK_OFFER":
      return {
        key: "STRATEGY_AND_CADENCE_REVIEW",
        titleEn: "Reward Strategy & Revisit Frequency Review",
        actionEn:
          "Review stamp threshold and reward attractiveness against business revisit frequency.",
        actionAr:
          "مراجعة عدد الزيارات المطلوبة ونوع المكافأة مقارنة بمعدل عودة العملاء.",
      };
    case "TECHNICAL_PROBLEMS":
      return {
        key: "TECHNICAL_ISSUE_RESOLUTION",
        titleEn: "Resolve Verified Technical Issue",
        actionEn:
          "Resolve the verified issue, document the fix, and confirm scanner/card readiness.",
        actionAr:
          "حل المشكلة التقنية الموثقة وتوثيق النتيجة والتأكد من جاهزية النظام.",
      };
    case "SEASONAL_INACTIVITY":
      return {
        key: "SEASONAL_FOLLOWUP",
        titleEn: "Schedule Seasonal Re-Opening Follow-Up",
        actionEn:
          "Preserve all customer data and schedule an internal follow-up for the expected reopening date.",
        actionAr:
          "الحفاظ على بيانات العملاء وجدولة متابعة داخلية مع بداية الموسم الجديد.",
      };
    case "PAYMENT_DIFFICULTY":
      return {
        key: "INSTAPAY_GUIDED_RENEWAL",
        titleEn: "Guided InstaPay Renewal Walkthrough",
        actionEn:
          "Share clear step-by-step InstaPay transfer instructions to 01122380962.",
        actionAr:
          "توضيح خطوات التحويل عبر إنستاباي إلى 01122380962 ورفع الإيصال.",
      };
    case "BUSINESS_CLOSURE":
      return {
        key: "RESPECTFUL_CLOSE",
        titleEn: "Respectful Closure (No Win-Back Push)",
        actionEn: "Mark closed respectfully and preserve historical records.",
        actionAr: "إغلاق المتابعة باحترام وحفظ السجلات التاريخية.",
      };
    default:
      return {
        key: "DISCOVERY_CHECKIN",
        titleEn: "Founder Discovery Check-In",
        actionEn: "Conduct a brief founder check-in call to understand blocker and next steps.",
        actionAr: "مكالمة قصيرة لفهم التحدي وتحديد الخطوة المناسبة.",
      };
  }
}

// ============================================================================
// Cohort Retention & Revenue Analytics (Paid vs Complimentary vs Pending)
// ============================================================================

export interface SubscriptionSnapshotForAnalytics {
  organizationId: string;
  status: string;
  isComplimentary: boolean;
  startsAt: string | null;
  currentPeriodEndsAt: string | null;
  monthlyPriceEgp: number;
}

export interface PaymentRowForAnalytics {
  id: string;
  organizationId: string | null;
  amount: number;
  paidAt: string;
}

export interface HistoryRowForAnalytics {
  organizationId: string;
  eventType: string;
  paymentId: string | null;
  createdAt: string;
}

export interface CohortRetentionRow {
  cohortMonth: string; // YYYY-MM
  cohortSize: number;
  month2Eligible: boolean;
  month2RetainedCount: number;
  month2RetentionPct: number | null;
  month3Eligible: boolean;
  month3RetainedCount: number;
  month3RetentionPct: number | null;
}

export interface RevenueRetentionOutput {
  activePaidSubscriptions: number;
  complimentarySubscriptions: number;
  pendingRenewalRequests: number;
  eligibleForRenewalCount: number;
  verifiedSuccessfulRenewalsCount: number;
  firstRenewalEligibleCount: number;
  firstRenewalConvertedCount: number;
  firstRenewalRatePct: number | null;
  monthlyPaidChurnCount: number;
  monthlyPaidChurnRatePct: number | null;
  activePaidMrrEgp: number;
  churnedMrrEgp: number;
  reactivatedMrrEgp: number;
  actualCollectedRevenueEgp: number;
  cohorts: CohortRetentionRow[];
}

export function computeRevenueAndCohortAnalytics(input: {
  subscriptions: SubscriptionSnapshotForAnalytics[];
  payments: PaymentRowForAnalytics[];
  history: HistoryRowForAnalytics[];
  pendingRenewalOrgCount: number;
  nowMs?: number;
}): RevenueRetentionOutput {
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const d30Iso = new Date(nowMs - 30 * 86400_000).toISOString();

  const paymentsByOrg = new Map<string, PaymentRowForAnalytics[]>();
  let actualCollectedRevenueEgp = 0;

  for (const p of input.payments) {
    actualCollectedRevenueEgp += Number(p.amount ?? 0);
    if (p.organizationId) {
      const arr = paymentsByOrg.get(p.organizationId) ?? [];
      arr.push(p);
      paymentsByOrg.set(p.organizationId, arr);
    }
  }

  let activePaidSubscriptions = 0;
  let complimentarySubscriptions = 0;
  let activePaidMrrEgp = 0;
  let churnedMrrEgp = 0;
  let monthlyPaidChurnCount = 0;
  let eligibleForRenewalCount = 0;

  for (const s of input.subscriptions) {
    const orgPayments = paymentsByOrg.get(s.organizationId) ?? [];
    const hasPaid = orgPayments.length > 0;
    const isActiveWindow =
      s.status === "ACTIVE" && (!s.currentPeriodEndsAt || s.currentPeriodEndsAt > nowIso);

    if (s.isComplimentary && isActiveWindow) {
      complimentarySubscriptions += 1;
      continue;
    }

    if (isActiveWindow && hasPaid) {
      activePaidSubscriptions += 1;
      activePaidMrrEgp += s.monthlyPriceEgp;
    }

    if (hasPaid && (s.status === "EXPIRED" || s.status === "CANCELLED")) {
      monthlyPaidChurnCount += 1;
      churnedMrrEgp += s.monthlyPriceEgp;
    }

    // Eligible for renewal: has paid and either expired/due within observation window or already renewed
    const hasRenewalHistory = input.history.some(
      (h) =>
        h.organizationId === s.organizationId &&
        (h.eventType === "RENEWED" || h.eventType === "EARLY_RENEWAL_EXTENDED"),
    );
    const periodEndedOrDue =
      s.currentPeriodEndsAt !== null && s.currentPeriodEndsAt <= nowIso;

    if (hasPaid && (periodEndedOrDue || hasRenewalHistory || s.status === "EXPIRED")) {
      eligibleForRenewalCount += 1;
    }
  }

  const verifiedSuccessfulRenewalsCount = input.history.filter(
    (h) =>
      (h.eventType === "RENEWED" || h.eventType === "EARLY_RENEWAL_EXTENDED") &&
      h.paymentId !== null,
  ).length;

  // First renewal rate across eligible paid organizations (at least 1st cycle completed or renewed)
  let firstRenewalEligibleCount = 0;
  let firstRenewalConvertedCount = 0;

  for (const s of input.subscriptions) {
    if (s.isComplimentary) continue;
    const orgPayments = (paymentsByOrg.get(s.organizationId) ?? []).sort((a, b) =>
      a.paidAt.localeCompare(b.paidAt),
    );
    if (orgPayments.length === 0) continue;

    const firstPaidMs = new Date(orgPayments[0].paidAt).getTime();
    const firstCycleMatured = nowMs - firstPaidMs >= 30 * 86400_000 || orgPayments.length >= 2;
    if (firstCycleMatured) {
      firstRenewalEligibleCount += 1;
      if (orgPayments.length >= 2) {
        firstRenewalConvertedCount += 1;
      }
    }
  }

  const firstRenewalRatePct =
    firstRenewalEligibleCount > 0
      ? Math.round((firstRenewalConvertedCount / firstRenewalEligibleCount) * 1000) / 10
      : null;

  const paidDenominator = activePaidSubscriptions + monthlyPaidChurnCount;
  const monthlyPaidChurnRatePct =
    paidDenominator > 0
      ? Math.round((monthlyPaidChurnCount / paidDenominator) * 1000) / 10
      : null;

  // Reactivated MRR: RESTORED or RENEWED after EXPIRED in last 30d with confirmed payment
  const reactivatedOrgs = new Set(
    input.history
      .filter(
        (h) =>
          h.createdAt >= d30Iso &&
          (h.eventType === "RESTORED" || h.eventType === "RENEWED") &&
          h.paymentId !== null,
      )
      .map((h) => h.organizationId),
  );
  const reactivatedMrrEgp = input.subscriptions
    .filter((s) => reactivatedOrgs.has(s.organizationId) && !s.isComplimentary)
    .reduce((sum, s) => sum + s.monthlyPriceEgp, 0);

  // Month 2 & Month 3 Cohort Retention (by first paid month YYYY-MM)
  const cohortMap = new Map<
    string,
    { orgIds: string[]; firstPaidMsMap: Map<string, number>; paymentCountMap: Map<string, number> }
  >();

  for (const s of input.subscriptions) {
    if (s.isComplimentary) continue;
    const orgPayments = (paymentsByOrg.get(s.organizationId) ?? []).sort((a, b) =>
      a.paidAt.localeCompare(b.paidAt),
    );
    if (orgPayments.length === 0) continue;
    const monthKey = orgPayments[0].paidAt.slice(0, 7);
    const entry = cohortMap.get(monthKey) ?? {
      orgIds: [] as string[],
      firstPaidMsMap: new Map<string, number>(),
      paymentCountMap: new Map<string, number>(),
    };
    entry.orgIds.push(s.organizationId);
    entry.firstPaidMsMap.set(s.organizationId, new Date(orgPayments[0].paidAt).getTime());
    entry.paymentCountMap.set(s.organizationId, orgPayments.length);
    cohortMap.set(monthKey, entry);
  }

  const cohorts: CohortRetentionRow[] = Array.from(cohortMap.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([cohortMonth, entry]) => {
      const oldestStartMs = Math.min(...Array.from(entry.firstPaidMsMap.values()));
      const ageDays = (nowMs - oldestStartMs) / 86400_000;
      const month2Eligible = ageDays >= 30;
      const month3Eligible = ageDays >= 60;

      const m2Retained = month2Eligible
        ? entry.orgIds.filter((id) => (entry.paymentCountMap.get(id) ?? 0) >= 2).length
        : 0;
      const m3Retained = month3Eligible
        ? entry.orgIds.filter((id) => (entry.paymentCountMap.get(id) ?? 0) >= 3).length
        : 0;

      return {
        cohortMonth,
        cohortSize: entry.orgIds.length,
        month2Eligible,
        month2RetainedCount: m2Retained,
        month2RetentionPct: month2Eligible
          ? Math.round((m2Retained / entry.orgIds.length) * 1000) / 10
          : null,
        month3Eligible,
        month3RetainedCount: m3Retained,
        month3RetentionPct: month3Eligible
          ? Math.round((m3Retained / entry.orgIds.length) * 1000) / 10
          : null,
      };
    });

  return {
    activePaidSubscriptions,
    complimentarySubscriptions,
    pendingRenewalRequests: input.pendingRenewalOrgCount,
    eligibleForRenewalCount,
    verifiedSuccessfulRenewalsCount,
    firstRenewalEligibleCount,
    firstRenewalConvertedCount,
    firstRenewalRatePct,
    monthlyPaidChurnCount,
    monthlyPaidChurnRatePct,
    activePaidMrrEgp: Math.round(activePaidMrrEgp * 100) / 100,
    churnedMrrEgp: Math.round(churnedMrrEgp * 100) / 100,
    reactivatedMrrEgp: Math.round(reactivatedMrrEgp * 100) / 100,
    actualCollectedRevenueEgp: Math.round(actualCollectedRevenueEgp * 100) / 100,
    cohorts,
  };
}
