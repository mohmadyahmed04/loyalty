import { resolveGuidanceForCategory } from "@/lib/loyalty/activation-guidance";
import type { HealthRiskLevel } from "./health-score";

export const CS_PIPELINE_STAGES = [
  "NEW_MERCHANT",
  "ONBOARDING",
  "FIRST_VALUE_ACHIEVED",
  "ADOPTION",
  "HEALTHY",
  "NEEDS_ATTENTION",
  "AT_RISK",
  "RENEWAL_DUE",
  "CHURNED",
  "WIN_BACK",
  "REACTIVATED",
] as const;

export type CsPipelineStage = (typeof CS_PIPELINE_STAGES)[number];

export const CS_STAGE_LABELS: Record<CsPipelineStage, { en: string; ar: string }> = {
  NEW_MERCHANT: { en: "New Merchant", ar: "تاجر جديد" },
  ONBOARDING: { en: "Onboarding", ar: "قيد التجهيز" },
  FIRST_VALUE_ACHIEVED: { en: "First Value Achieved", ar: "تحققت القيمة الأولى" },
  ADOPTION: { en: "Adoption", ar: "قيد الاعتماد التشغيلي" },
  HEALTHY: { en: "Healthy", ar: "سليم ومستقر" },
  NEEDS_ATTENTION: { en: "Needs Attention", ar: "يحتاج متابعة" },
  AT_RISK: { en: "At Risk", ar: "معرض للتسرب" },
  RENEWAL_DUE: { en: "Renewal Due", ar: "موعد التجديد قريب" },
  CHURNED: { en: "Churned", ar: "متوقف / منتهي" },
  WIN_BACK: { en: "Win-Back", ar: "محاولة استعادة" },
  REACTIVATED: { en: "Reactivated", ar: "تمت استعادته" },
};

export function deriveDefaultCsStage(input: {
  subscriptionStatus: string;
  daysUntilExpiry: number | null;
  hasPublishedProgram: boolean;
  totalCustomers: number;
  totalConfirmedVisits: number;
  returningCustomersCount: number;
  riskLevel: HealthRiskLevel;
}): CsPipelineStage {
  if (input.subscriptionStatus === "EXPIRED" || input.subscriptionStatus === "CANCELLED") {
    return "CHURNED";
  }
  if (
    input.subscriptionStatus === "ACTIVE" &&
    input.daysUntilExpiry !== null &&
    input.daysUntilExpiry <= 5
  ) {
    return "RENEWAL_DUE";
  }
  if (input.riskLevel === "AT_RISK") return "AT_RISK";
  if (input.riskLevel === "NEEDS_ATTENTION") return "NEEDS_ATTENTION";
  if (!input.hasPublishedProgram || input.totalCustomers === 0) {
    return input.subscriptionStatus === "ACTIVE" ? "ONBOARDING" : "NEW_MERCHANT";
  }
  if (input.totalConfirmedVisits >= 1 && input.returningCustomersCount === 0) {
    return "FIRST_VALUE_ACHIEVED";
  }
  if (input.returningCustomersCount >= 1 && input.riskLevel === "HEALTHY") {
    return "HEALTHY";
  }
  if (input.totalConfirmedVisits >= 1) {
    return "ADOPTION";
  }
  return "ONBOARDING";
}

// ============================================================================
// First 30-Day Customer Success Playbook (Category & Expiry Adjusted)
// ============================================================================

export interface PlaybookStep {
  key: string;
  timingLabelEn: string;
  timingLabelAr: string;
  targetDateIso: string | null;
  goalEn: string;
  goalAr: string;
  actionEn: string;
  actionAr: string;
}

export function buildThirtyDayPlaybook(input: {
  category: string;
  activatedAtIso: string | null;
  periodEndsAtIso: string | null;
}): PlaybookStep[] {
  const guidance = resolveGuidanceForCategory(input.category);
  const baseMs = input.activatedAtIso ? new Date(input.activatedAtIso).getTime() : Date.now();
  const addDays = (d: number) => new Date(baseMs + d * 86400_000).toISOString();

  // Adjust Day 14/21 review slightly for longer-cycle businesses (e.g. barbershop/retail)
  const strategyDay = guidance.expectedVisitCycleDays >= 21 ? 18 : 14;
  const riskReviewDay = guidance.expectedVisitCycleDays >= 21 ? 24 : 21;

  const expiryMs = input.periodEndsAtIso ? new Date(input.periodEndsAtIso).getTime() : null;
  const minus3dIso = expiryMs ? new Date(expiryMs - 3 * 86400_000).toISOString() : null;
  const postExpiryIso = expiryMs ? new Date(expiryMs + 2 * 86400_000).toISOString() : null;

  return [
    {
      key: "DAY_0",
      timingLabelEn: "Day 0",
      timingLabelAr: "اليوم ٠",
      targetDateIso: addDays(0),
      goalEn: "Setup & Program Configuration",
      goalAr: "تجهيز الهوية وضبط قواعد البرنامج",
      actionEn: `Confirm ${guidance.labelEn} template, ${guidance.recommendedStamps}-visit rule, and publish Program QR.`,
      actionAr: `تأكيد قالب ${guidance.labelAr} وقاعدة ${guidance.recommendedStamps} زيارات ونشر رمز QR.`,
    },
    {
      key: "DAY_1",
      timingLabelEn: "Day 1",
      timingLabelAr: "اليوم ١",
      targetDateIso: addDays(1),
      goalEn: "First Customer & Scanner Verification",
      goalAr: "تسجيل أول عميل وتجربة الماسح",
      actionEn: "Verify counter QR placement and test 1 customer scan with cashier.",
      actionAr: "التأكد من وضع رمز QR على الكاشير وتجربة مسح أول عميل مع الموظف.",
    },
    {
      key: "DAY_3",
      timingLabelEn: "Day 3",
      timingLabelAr: "اليوم ٣",
      targetDateIso: addDays(3),
      goalEn: "Operational Adoption",
      goalAr: "الانتظام التشغيلي اليومي",
      actionEn: "Check that staff are scanning every checkout without friction.",
      actionAr: "متابعة انتظام الكاشير في تسجيل الزيارات يومياً بدون تعطل.",
    },
    {
      key: "DAY_7",
      timingLabelEn: "Day 7",
      timingLabelAr: "اليوم ٧",
      targetDateIso: addDays(7),
      goalEn: "First Performance Review",
      goalAr: "مراجعة الأداء الأولى",
      actionEn: "Review week-1 enrollments & confirmed visits; address any counter drop-off.",
      actionAr: "مراجعة أعداد المسجلين والزيارات في الأسبوع الأول وحل أي عوائق.",
    },
    {
      key: "DAY_14",
      timingLabelEn: `Day ${strategyDay} (Category-Adjusted)`,
      timingLabelAr: `اليوم ${strategyDay}`,
      targetDateIso: addDays(strategyDay),
      goalEn: "Loyalty Strategy Optimization",
      goalAr: "تحسين استراتيجية المكافآت",
      actionEn: `Evaluate early repeat trend against ~${guidance.expectedVisitCycleDays}d revisit cycle.`,
      actionAr: `تقييم عودة العملاء مقارنة بدورة الزيارة المتوقعة (~${guidance.expectedVisitCycleDays} يوم).`,
    },
    {
      key: "DAY_21",
      timingLabelEn: `Day ${riskReviewDay} (Category-Adjusted)`,
      timingLabelAr: `اليوم ${riskReviewDay}`,
      targetDateIso: addDays(riskReviewDay),
      goalEn: "Satisfaction & Renewal Risk Review",
      goalAr: "قياس الرضا ومراجعة مخاطر التجديد",
      actionEn: "Collect owner feedback (NPS) and resolve any open operational concerns.",
      actionAr: "أخذ تقييم صاحب النشاط وحل أي ملاحظات قبل أسبوع التجديد.",
    },
    {
      key: "EXPIRY_MINUS_3D",
      timingLabelEn: "3 Days Before Expiration",
      timingLabelAr: "قبل الانتهاء بـ ٣ أيام",
      targetDateIso: minus3dIso,
      goalEn: "Value Report & Renewal Discussion",
      goalAr: "مشاركة تقرير القيمة ومناقشة التجديد",
      actionEn: "Walk owner through Monthly Value Report & share InstaPay 300 EGP renewal steps.",
      actionAr: "مراجعة تقرير القيمة الشهري مع التاجر وإرسال خطوات التجديد (٣٠٠ ج.م إنستاباي).",
    },
    {
      key: "POST_EXPIRY",
      timingLabelEn: "After Expiration (+2d)",
      timingLabelAr: "بعد الانتهاء بيومين",
      targetDateIso: postExpiryIso,
      goalEn: "Reason Collection & Win-Back Assessment",
      goalAr: "معرفة سبب التوقف وتقييم الاستعادة",
      actionEn: "Record churn reason respectfully and assess whether a win-back follow-up fits.",
      actionAr: "معرفة سبب عدم التجديد وتوثيقه وتقييم إمكانية استعادة الحساب.",
    },
  ];
}

// ============================================================================
// Manual Egyptian Arabic Communication Toolkit (Copy & Confirm Sent)
// ============================================================================

export interface ManualCommTemplate {
  key:
    | "onboarding_assist"
    | "first_customer_followup"
    | "scanner_training"
    | "reward_review"
    | "renewal_reminder"
    | "churn_feedback";
  titleEn: string;
  titleAr: string;
  bodyAr: string;
}

export const EGYPTIAN_ARABIC_TEMPLATES: ManualCommTemplate[] = [
  {
    key: "onboarding_assist",
    titleEn: "Onboarding Assistance",
    titleAr: "مساعدة استكمال التجهيز",
    bodyAr:
      "أهلاً بحضرتك يا فندم، معاك فريق ريكول (Recall). لاحظنا إن بطاقة الولاء لسه متنشرتش — تحب نساعدك في دقيقتين نضبط القالب ورمز الـ QR علشان تبدأ تستقبل عملاءك النهاردة؟",
  },
  {
    key: "first_customer_followup",
    titleEn: "First Customer Follow-Up",
    titleAr: "متابعة تسجيل أول عميل",
    bodyAr:
      "صباح الخير يا فندم! مبروك نشر برنامج الولاء على ريكول. علشان يبدأ العملاء يسجلوا بسرعة، أهم خطوة تحط ستاند الـ QR جنب الكاشير مباشرة. هل جربتم تسجيل أول عميل؟",
  },
  {
    key: "scanner_training",
    titleEn: "Scanner Training",
    titleAr: "تدريب الكاشير على الماسح",
    bodyAr:
      "أهلاً يا فندم، حابين نتطمن إن الكاشير شغال بسلاسة على ماسح ريكول. المسح بياخد ثانيتين بس من الموبايل أو التابلت. لو تحب نعمل مكالمة سريعة ٣ دقايق مع الموظف نشرحله الخطوات، إحنا جاهزين.",
  },
  {
    key: "reward_review",
    titleEn: "Reward Configuration Review",
    titleAr: "مراجعة إعدادات المكافأة",
    bodyAr:
      "أهلاً بحضرتك! عدى أسبوعين على تشغيل برنامج الولاء. لو حاسس إن عدد الزيارات المطلوبة للمكافأة محتاج تعديل علشان العملاء يرجعوا أسرع، نقدر نراجعه سوا بدون ما يضيع تقدم العملاء الحاليين.",
  },
  {
    key: "renewal_reminder",
    titleEn: "Renewal Reminder",
    titleAr: "تذكير بتجديد الاشتراك",
    bodyAr:
      "أهلاً يا فندم، اشتراك حضرتك في ريكول فاضل عليه ٣ أيام وينتهي. بيانات عملائك وأختامهم محفوظة بالكامل، وتقدر تجدد بـ ٣٠٠ جنيه عبر إنستاباي على 01122380962 وترفع الإيصال من صفحة الاشتراك في ثواني.",
  },
  {
    key: "churn_feedback",
    titleEn: "Churn Feedback Request",
    titleAr: "استطلاع سبب التوقف",
    bodyAr:
      "أهلاً بحضرتك يا فندم، لاحظنا إن الاشتراك انتهى وماتجددش. يهمنا جداً نعرف رأيك بصراحة: هل واجهت أي صعوبة في الاستخدام أو كانت التجربة مش مناسبة لطبيعة شغلك؟ رأيك هيساعدنا نحسن الخدمة.",
  },
];

// ============================================================================
// Capacity Management Hypothesis (10 Pilot Merchants, ~3 Support Hours/Week)
// ============================================================================

export const CS_CAPACITY_HYPOTHESIS = {
  targetPilotMerchants: 10,
  targetWeeklySupportMinutes: 180, // ~3 hours/week
  estimatedMinutesPerOpenTask: 15,
} as const;

export interface CsCapacityMetrics {
  activeMerchantsCount: number;
  targetPilotMerchants: number;
  weeklySupportMinutesLogged: number;
  targetWeeklySupportMinutes: number;
  avgSupportMinutesPerMerchant: number;
  openTasksCount: number;
  estimatedOpenTaskWorkloadMinutes: number;
  utilizationPct: number;
  isHypothesisNote: string;
}

export function computeCsCapacityMetrics(input: {
  activeMerchantsCount: number;
  weeklySupportMinutesLogged: number;
  openTasksCount: number;
}): CsCapacityMetrics {
  const avgSupportMinutesPerMerchant =
    input.activeMerchantsCount > 0
      ? Math.round((input.weeklySupportMinutesLogged / input.activeMerchantsCount) * 10) / 10
      : 0;
  const estimatedOpenTaskWorkloadMinutes =
    input.openTasksCount * CS_CAPACITY_HYPOTHESIS.estimatedMinutesPerOpenTask;
  const totalEstimatedMinutes =
    input.weeklySupportMinutesLogged + estimatedOpenTaskWorkloadMinutes;
  const utilizationPct = Math.round(
    (totalEstimatedMinutes / CS_CAPACITY_HYPOTHESIS.targetWeeklySupportMinutes) * 100,
  );

  return {
    activeMerchantsCount: input.activeMerchantsCount,
    targetPilotMerchants: CS_CAPACITY_HYPOTHESIS.targetPilotMerchants,
    weeklySupportMinutesLogged: input.weeklySupportMinutesLogged,
    targetWeeklySupportMinutes: CS_CAPACITY_HYPOTHESIS.targetWeeklySupportMinutes,
    avgSupportMinutesPerMerchant,
    openTasksCount: input.openTasksCount,
    estimatedOpenTaskWorkloadMinutes,
    utilizationPct,
    isHypothesisNote:
      "Operational hypothesis: calibrated for 10 pilot merchants at ~3 support hours (180 min) per week.",
  };
}
