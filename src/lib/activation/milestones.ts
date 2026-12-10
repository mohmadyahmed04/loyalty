import type { AppLocale } from "@/config/brand";

export const ACTIVATION_MILESTONE_KEYS = [
  "ACCOUNT_CREATED",
  "BUSINESS_PROFILE_COMPLETED",
  "PROGRAM_DRAFT_SAVED",
  "REWARD_CONFIGURED",
  "CARD_PREVIEW_COMPLETED",
  "SUBSCRIPTION_ACTIVATED",
  "PROGRAM_PUBLISHED",
  "ENROLLMENT_QR_GENERATED",
  "FIRST_CUSTOMER_REGISTERED",
  "FIRST_VALID_VISIT_RECORDED",
  "FIRST_RETURNING_CUSTOMER_RECORDED",
  "FIRST_REWARD_REDEEMED",
] as const;

export type ActivationMilestoneKey = (typeof ACTIVATION_MILESTONE_KEYS)[number];

export interface MilestoneDefinition {
  key: ActivationMilestoneKey;
  step: number;
  phase: "DRAFT_FREE" | "ACTIVATION_LIVE" | "FIRST_VALUE";
  requiresPaidSubscription: boolean;
  labelEn: string;
  labelAr: string;
  helpEn: string;
  helpAr: string;
}

export const MILESTONE_DEFINITIONS: MilestoneDefinition[] = [
  {
    key: "ACCOUNT_CREATED",
    step: 1,
    phase: "DRAFT_FREE",
    requiresPaidSubscription: false,
    labelEn: "Account Created",
    labelAr: "إنشاء الحساب",
    helpEn: "Your Recall merchant account is registered.",
    helpAr: "تم تسجيل حساب التاجر الخاص بك على ريكول.",
  },
  {
    key: "BUSINESS_PROFILE_COMPLETED",
    step: 2,
    phase: "DRAFT_FREE",
    requiresPaidSubscription: false,
    labelEn: "Business Profile Completed",
    labelAr: "استكمال ملف النشاط",
    helpEn: "Add your business name, category, and phone or logo.",
    helpAr: "أضف اسم نشاطك وتصنيفه ورقم الهاتف أو الشعار.",
  },
  {
    key: "PROGRAM_DRAFT_SAVED",
    step: 3,
    phase: "DRAFT_FREE",
    requiresPaidSubscription: false,
    labelEn: "Loyalty Card Draft Saved",
    labelAr: "حفظ مسودة البطاقة",
    helpEn: "Create your branded loyalty card draft from a template.",
    helpAr: "أنشئ مسودة بطاقة الولاء بهوية نشاطك من القوالب.",
  },
  {
    key: "REWARD_CONFIGURED",
    step: 4,
    phase: "DRAFT_FREE",
    requiresPaidSubscription: false,
    labelEn: "Reward Configured",
    labelAr: "ضبط المكافأة",
    helpEn: "Set the required visits and reward title for customers.",
    helpAr: "حدد عدد الزيارات المطلوبة وعنوان المكافأة للعملاء.",
  },
  {
    key: "CARD_PREVIEW_COMPLETED",
    step: 5,
    phase: "DRAFT_FREE",
    requiresPaidSubscription: false,
    labelEn: "Card Preview Completed",
    labelAr: "معاينة البطاقة",
    helpEn: "Preview your card in the Card Studio before going live.",
    helpAr: "عاين شكل البطاقة في الاستوديو قبل الإطلاق.",
  },
  {
    key: "SUBSCRIPTION_ACTIVATED",
    step: 6,
    phase: "ACTIVATION_LIVE",
    requiresPaidSubscription: true,
    labelEn: "Subscription Activated",
    labelAr: "تفعيل الاشتراك",
    helpEn: "Verify InstaPay payment (300 EGP/mo) via Super Admin.",
    helpAr: "تأكيد تحويل إنستاباي (٣٠٠ ج.م/شهر) وتفعيل الاشتراك.",
  },
  {
    key: "PROGRAM_PUBLISHED",
    step: 7,
    phase: "ACTIVATION_LIVE",
    requiresPaidSubscription: true,
    labelEn: "Program Published",
    labelAr: "نشر البرنامج",
    helpEn: "Publish your loyalty program to activate customer sign-ups.",
    helpAr: "انشر برنامج الولاء لتفعيل تسجيل العملاء.",
  },
  {
    key: "ENROLLMENT_QR_GENERATED",
    step: 8,
    phase: "ACTIVATION_LIVE",
    requiresPaidSubscription: true,
    labelEn: "Enrollment QR Generated",
    labelAr: "تجهيز رمز QR التسجيل",
    helpEn: "Download or print your counter QR code for customers.",
    helpAr: "نزّل أو اطبع رمز QR التسجيل لوضعه على الكاشير.",
  },
  {
    key: "FIRST_CUSTOMER_REGISTERED",
    step: 9,
    phase: "FIRST_VALUE",
    requiresPaidSubscription: true,
    labelEn: "First Real Customer Registered",
    labelAr: "تسجيل أول عميل حقيقي",
    helpEn: "Target: within 24 hours of publishing your program.",
    helpAr: "الهدف: خلال ٢٤ ساعة من نشر البرنامج.",
  },
  {
    key: "FIRST_VALID_VISIT_RECORDED",
    step: 10,
    phase: "FIRST_VALUE",
    requiresPaidSubscription: true,
    labelEn: "First Valid Visit Recorded",
    labelAr: "تسجيل أول زيارة مؤكدة",
    helpEn: "Scan a customer's personal QR at checkout to award stamps.",
    helpAr: "امسح رمز QR الخاص بالعميل عند الدفع لتسجيل أول ختم.",
  },
  {
    key: "FIRST_RETURNING_CUSTOMER_RECORDED",
    step: 11,
    phase: "FIRST_VALUE",
    requiresPaidSubscription: true,
    labelEn: "First Returning Customer",
    labelAr: "عودة أول عميل (زيارة ثانية)",
    helpEn: "A customer comes back for their 2nd confirmed visit.",
    helpAr: "عودة أحد العملاء لتسجيل زيارته الثانية المؤكدة.",
  },
  {
    key: "FIRST_REWARD_REDEEMED",
    step: 12,
    phase: "FIRST_VALUE",
    requiresPaidSubscription: true,
    labelEn: "First Reward Redeemed",
    labelAr: "استبدال أول مكافأة",
    helpEn: "Complete the full loyalty loop by redeeming a customer's reward.",
    helpAr: "إتمام دورة الولاء الأولى باستبدال مكافأة عميل.",
  },
];

export interface AchievedMilestoneRecord {
  milestone_key: ActivationMilestoneKey;
  achieved_at: string;
  source: string;
}

export interface ActivationSummary {
  completedCount: number;
  totalCount: number;
  percentComplete: number;
  remainingSetupSteps: number;
  isFullyActivated: boolean;
  isOperationallyLive: boolean;
  nextMilestone: MilestoneDefinition | null;
  nextActionHref: string;
  nextActionLabelEn: string;
  nextActionLabelAr: string;
  achievedMap: Record<string, AchievedMilestoneRecord>;
}

export function computeActivationSummary(input: {
  achieved: AchievedMilestoneRecord[];
  operational: boolean;
  firstProgramId: string | null;
  firstProgramSlug: string | null;
}): ActivationSummary {
  const achievedMap: Record<string, AchievedMilestoneRecord> = {};
  for (const row of input.achieved) {
    achievedMap[row.milestone_key] = row;
  }

  const completedCount = MILESTONE_DEFINITIONS.filter((m) => Boolean(achievedMap[m.key])).length;
  const totalCount = MILESTONE_DEFINITIONS.length;
  const percentComplete = Math.round((completedCount / totalCount) * 100);
  const nextMilestone = MILESTONE_DEFINITIONS.find((m) => !achievedMap[m.key]) ?? null;
  const remainingSetupSteps = MILESTONE_DEFINITIONS.slice(0, 8).filter(
    (m) => !achievedMap[m.key],
  ).length;

  let nextActionHref = "/merchant/onboarding";
  let nextActionLabelEn = "Continue Setup";
  let nextActionLabelAr = "متابعة الإعداد";

  if (nextMilestone) {
    switch (nextMilestone.key) {
      case "BUSINESS_PROFILE_COMPLETED":
        nextActionHref = "/merchant/settings";
        nextActionLabelEn = "Complete Business Profile";
        nextActionLabelAr = "استكمال بيانات النشاط";
        break;
      case "PROGRAM_DRAFT_SAVED":
        nextActionHref = "/merchant/cards/new";
        nextActionLabelEn = "Create Loyalty Card Draft";
        nextActionLabelAr = "إنشاء مسودة البطاقة";
        break;
      case "REWARD_CONFIGURED":
      case "CARD_PREVIEW_COMPLETED":
        nextActionHref = input.firstProgramId
          ? `/merchant/cards/${input.firstProgramId}/editor`
          : "/merchant/cards/new";
        nextActionLabelEn = "Customize & Preview Card";
        nextActionLabelAr = "تخصيص ومعاينة البطاقة";
        break;
      case "SUBSCRIPTION_ACTIVATED":
        nextActionHref = "/merchant/subscription";
        nextActionLabelEn = "Activate Subscription (300 EGP/mo)";
        nextActionLabelAr = "تفعيل الاشتراك (٣٠٠ ج.م/شهر)";
        break;
      case "PROGRAM_PUBLISHED":
      case "ENROLLMENT_QR_GENERATED":
        nextActionHref = input.firstProgramId
          ? `/merchant/cards/${input.firstProgramId}/editor`
          : "/merchant/cards";
        nextActionLabelEn = input.operational ? "Publish & Get QR Code" : "Activate to Publish";
        nextActionLabelAr = input.operational ? "نشر البطاقة وتحميل QR" : "فعّل الاشتراك للنشر";
        if (!input.operational) nextActionHref = "/merchant/subscription";
        break;
      case "FIRST_CUSTOMER_REGISTERED":
        nextActionHref = input.firstProgramId
          ? `/merchant/cards/${input.firstProgramId}/editor`
          : "/merchant/cards";
        nextActionLabelEn = "Share Counter QR Code";
        nextActionLabelAr = "مشاركة رمز QR التسجيل";
        break;
      case "FIRST_VALID_VISIT_RECORDED":
      case "FIRST_RETURNING_CUSTOMER_RECORDED":
      case "FIRST_REWARD_REDEEMED":
        nextActionHref = "/merchant/scanner";
        nextActionLabelEn = "Open Staff Scanner";
        nextActionLabelAr = "فتح ماسح الكاشير";
        break;
      default:
        break;
    }
  } else {
    nextActionHref = "/merchant/scanner";
    nextActionLabelEn = "Open Staff Scanner";
    nextActionLabelAr = "فتح ماسح الكاشير";
  }

  return {
    completedCount,
    totalCount,
    percentComplete,
    remainingSetupSteps,
    isFullyActivated: Boolean(achievedMap["FIRST_VALID_VISIT_RECORDED"]),
    isOperationallyLive: Boolean(achievedMap["PROGRAM_PUBLISHED"]),
    nextMilestone,
    nextActionHref,
    nextActionLabelEn,
    nextActionLabelAr,
    achievedMap,
  };
}

export function formatMilestoneLabel(key: ActivationMilestoneKey, locale: AppLocale): string {
  const found = MILESTONE_DEFINITIONS.find((m) => m.key === key);
  if (!found) return key;
  return locale === "ar" ? found.labelAr : found.labelEn;
}
