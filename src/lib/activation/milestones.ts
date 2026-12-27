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
    labelAr: "عملت حسابك",
    helpEn: "Your RECALL merchant account is ready.",
    helpAr: "حسابك على RECALL جاهز.",
  },
  {
    key: "BUSINESS_PROFILE_COMPLETED",
    step: 2,
    phase: "DRAFT_FREE",
    requiresPaidSubscription: false,
    labelEn: "Business Details Added",
    labelAr: "بيانات محلك جاهزة",
    helpEn: "Add your business name, category, and phone or logo.",
    helpAr: "اكتب اسم محلك ونوع شغلك ورقمك أو اللوجو.",
  },
  {
    key: "PROGRAM_DRAFT_SAVED",
    step: 3,
    phase: "DRAFT_FREE",
    requiresPaidSubscription: false,
    labelEn: "Rewards Card Created",
    labelAr: "صمّمت كارت المكافآت",
    helpEn: "Create your branded rewards card from a ready template.",
    helpAr: "اختار شكل كارت المكافآت باسم محلك.",
  },
  {
    key: "REWARD_CONFIGURED",
    step: 4,
    phase: "DRAFT_FREE",
    requiresPaidSubscription: false,
    labelEn: "Reward Set",
    labelAr: "حدّدت الهدية",
    helpEn: "Choose how many visits earn the reward and what the gift is.",
    helpAr: "حدّد بعد كام زيارة الزبون ياخد هديته وإيه هي الهدية.",
  },
  {
    key: "CARD_PREVIEW_COMPLETED",
    step: 5,
    phase: "DRAFT_FREE",
    requiresPaidSubscription: false,
    labelEn: "Card Previewed",
    labelAr: "شفت شكل الكارت",
    helpEn: "Preview how customers will see their card before going live.",
    helpAr: "شوف الكارت زي ما هيظهر على موبايل زبونك قبل ما تشغّله.",
  },
  {
    key: "SUBSCRIPTION_ACTIVATED",
    step: 6,
    phase: "ACTIVATION_LIVE",
    requiresPaidSubscription: true,
    labelEn: "Subscription Active",
    labelAr: "شغّلت اشتراكك",
    helpEn: "Confirm your InstaPay transfer (300 EGP/mo) to go live.",
    helpAr: "أكّد تحويل InstaPay (٣٠٠ جنيه/شهر) عشان تشغّل البرنامج.",
  },
  {
    key: "PROGRAM_PUBLISHED",
    step: 7,
    phase: "ACTIVATION_LIVE",
    requiresPaidSubscription: true,
    labelEn: "Program Live",
    labelAr: "شغّلت البرنامج",
    helpEn: "Turn your rewards program on so customers can join.",
    helpAr: "شغّل برنامج المكافآت عشان زباينك يقدروا يشتركوا.",
  },
  {
    key: "ENROLLMENT_QR_GENERATED",
    step: 8,
    phase: "ACTIVATION_LIVE",
    requiresPaidSubscription: true,
    labelEn: "Join QR Ready",
    labelAr: "كود الاشتراك جاهز",
    helpEn: "Download or print your counter QR code for customers.",
    helpAr: "نزّل أو اطبع كود الاشتراك وحطه على الكاشير.",
  },
  {
    key: "FIRST_CUSTOMER_REGISTERED",
    step: 9,
    phase: "FIRST_VALUE",
    requiresPaidSubscription: true,
    labelEn: "First Customer Joined",
    labelAr: "أول زبون اشترك",
    helpEn: "Share your QR code at checkout to get your first member.",
    helpAr: "شارك الكود مع زباينك عشان يشترك أول زبون.",
  },
  {
    key: "FIRST_VALID_VISIT_RECORDED",
    step: 10,
    phase: "FIRST_VALUE",
    requiresPaidSubscription: true,
    labelEn: "First Visit Recorded",
    labelAr: "أول زيارة اتحسبت",
    helpEn: "Scan a customer's QR code at checkout to count their visit.",
    helpAr: "امسح كود الزبون عند الدفع عشان تتحسب أول زيارة.",
  },
  {
    key: "FIRST_RETURNING_CUSTOMER_RECORDED",
    step: 11,
    phase: "FIRST_VALUE",
    requiresPaidSubscription: true,
    labelEn: "First Returning Customer",
    labelAr: "أول زبون رجعلك تاني",
    helpEn: "A customer comes back for their 2nd visit.",
    helpAr: "أول زبون يرجعلك ويعمل زيارته التانية.",
  },
  {
    key: "FIRST_REWARD_REDEEMED",
    step: 12,
    phase: "FIRST_VALUE",
    requiresPaidSubscription: true,
    labelEn: "First Reward Claimed",
    labelAr: "أول هدية اتاخدت",
    helpEn: "Hand a customer their first earned reward.",
    helpAr: "أول زبون يكمل زياراته وياخد هديته.",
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
  let nextActionLabelAr = "كمّل الإعداد";

  if (nextMilestone) {
    switch (nextMilestone.key) {
      case "BUSINESS_PROFILE_COMPLETED":
        nextActionHref = "/merchant/settings";
        nextActionLabelEn = "Add Business Details";
        nextActionLabelAr = "كمّل بيانات محلك";
        break;
      case "PROGRAM_DRAFT_SAVED":
        nextActionHref = "/merchant/cards/new";
        nextActionLabelEn = "Create Your Program";
        nextActionLabelAr = "اعمل برنامجك";
        break;
      case "REWARD_CONFIGURED":
      case "CARD_PREVIEW_COMPLETED":
        nextActionHref = input.firstProgramId
          ? `/merchant/cards/${input.firstProgramId}/editor`
          : "/merchant/cards/new";
        nextActionLabelEn = "Customize Your Card";
        nextActionLabelAr = "ظبّط كارتك";
        break;
      case "SUBSCRIPTION_ACTIVATED":
        nextActionHref = "/merchant/subscription";
        nextActionLabelEn = "Activate Plan (300 EGP/mo)";
        nextActionLabelAr = "فعّل الاشتراك (٣٠٠ جنيه/شهر)";
        break;
      case "PROGRAM_PUBLISHED":
      case "ENROLLMENT_QR_GENERATED":
        nextActionHref = input.firstProgramId
          ? `/merchant/cards/${input.firstProgramId}/editor`
          : "/merchant/cards";
        nextActionLabelEn = input.operational ? "Activate & Get QR" : "Activate Plan First";
        nextActionLabelAr = input.operational ? "شغّل البرنامج وخد الكود" : "فعّل الاشتراك الأول";
        if (!input.operational) nextActionHref = "/merchant/subscription";
        break;
      case "FIRST_CUSTOMER_REGISTERED":
        nextActionHref = "/merchant/qr-studio";
        nextActionLabelEn = "Show Join QR Code";
        nextActionLabelAr = "اعرض كود الاشتراك";
        break;
      case "FIRST_VALID_VISIT_RECORDED":
      case "FIRST_RETURNING_CUSTOMER_RECORDED":
      case "FIRST_REWARD_REDEEMED":
        nextActionHref = "/merchant/scanner";
        nextActionLabelEn = "Scan Customer Code";
        nextActionLabelAr = "امسح كود زبون";
        break;
      default:
        break;
    }
  } else {
    nextActionHref = "/merchant/scanner";
    nextActionLabelEn = "Scan Customer Code";
    nextActionLabelAr = "امسح كود زبون";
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
