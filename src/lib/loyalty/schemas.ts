import { z } from "zod";
import { formatLocalizedRewardText } from "@/lib/loyalty/localization";
import {
  BUSINESS_CATEGORIES,
  CARD_FONT_OPTIONS,
  CARD_LAYOUT_OPTIONS,
  CARD_RADIUS_OPTIONS,
  EMPTY_STAMP_STYLES,
  FILLED_STAMP_STYLES,
  GRADIENT_DIRECTIONS,
  STAMP_ICONS,
} from "./types";

const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Must be a valid 6-digit hex color");

function isSafeAssetUrl(value: string): boolean {
  // Reject whitespace, quotes, angle brackets, backslashes, and parens so CSS url(...) / HTML attributes stay safe
  if (/[\s"'<>\\()]/.test(value)) {
    return false;
  }
  // Allow same-origin asset paths such as /api/assets/<orgId>/<file>, but reject protocol-relative // urls
  if (value.startsWith("/")) {
    return !value.startsWith("//");
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const nullableAssetUrlSchema = z
  .union([z.string(), z.null()])
  .transform((val) => {
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine((val) => val === null || isSafeAssetUrl(val), {
    message: "Invalid asset URL",
  });

export const cardDesignConfigSchema = z.object({
  businessName: z.string().trim().min(1, "Business name is required").max(80),
  logoUrl: nullableAssetUrlSchema,
  cardTitle: z.string().trim().min(1, "Card title is required").max(60),
  backgroundColor: hexColorSchema,
  gradientEnabled: z.boolean().default(true),
  gradientColor: hexColorSchema,
  gradientDirection: z.enum(GRADIENT_DIRECTIONS).default("to_br"),
  backgroundImageUrl: nullableAssetUrlSchema,
  backgroundOverlayOpacity: z.number().min(0).max(0.85).default(0.25),
  primaryTextColor: hexColorSchema,
  secondaryTextColor: hexColorSchema,
  accentColor: hexColorSchema,
  stampIcon: z.enum(STAMP_ICONS),
  filledStampStyle: z.enum(FILLED_STAMP_STYLES).default("solid"),
  emptyStampStyle: z.enum(EMPTY_STAMP_STYLES).default("dashed"),
  rewardIcon: z.enum(STAMP_ICONS).default("gift"),
  cardRadius: z.enum(CARD_RADIUS_OPTIONS).default("xl"),
  cardLayout: z.enum(CARD_LAYOUT_OPTIONS).default("classic_grid"),
  fontFamily: z.enum(CARD_FONT_OPTIONS).default("plus_jakarta"),
  welcomeMessage: z.string().trim().max(120).default(""),
  rewardBadgeText: z.string().trim().max(80).default(""),
});

export const loyaltyOfferConfigSchema = z
  .object({
    programName: z.string().trim().min(2, "Program name is required").max(80),
    offerTitle: z.string().trim().min(2, "Offer headline is required").max(100),
    rewardTitle: z.string().trim().min(2, "Reward title is required").max(80),
    rewardDescription: z.string().trim().min(4, "Reward description is required").max(240),
    programType: z.enum(["VISITS", "POINTS"]).default("VISITS"),
    pointsEarningMode: z.enum(["PER_PURCHASE", "FIXED_PER_VISIT"]).default("PER_PURCHASE"),
    pointsPerUnit: z.coerce.number().int().min(1).max(1000).default(1),
    egpPerPoint: z.coerce.number().int().min(1).max(10000).default(10),
    requiredVisits: z.coerce.number().int().min(2, "Minimum 2 required").max(100000, "Maximum 100,000"),
    stampsPerVisit: z.coerce.number().int().min(1, "Minimum 1 stamp").max(10, "Maximum 10 stamps"),
    minimumPurchaseAmount: z
      .union([z.coerce.number().min(0).max(100000), z.null(), z.literal("")])
      .transform((val) => (val === "" || val === null ? null : Number(val))),
    termsAndConditions: z.string().trim().max(1000).default(""),
    rewardExpirationDays: z
      .union([z.coerce.number().int().min(1).max(3650), z.null(), z.literal("")])
      .transform((val) => (val === "" || val === null ? null : Number(val))),
    welcomeStamp: z.boolean().default(false),
    visitCooldownMinutes: z.coerce.number().int().min(0).max(43200).default(0),
  })
  .superRefine((val, ctx) => {
    if (val.programType === "VISITS" && val.requiredVisits > 30) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["requiredVisits"],
        message: "Maximum 30 visits for stamp programs",
      });
    }
  });

export const businessIdentitySchema = z.object({
  name: z.string().trim().min(2, "Business name must be at least 2 characters").max(120),
  category: z.enum(BUSINESS_CATEGORIES),
  address: z.string().trim().max(240).optional().default(""),
  phone: z.string().trim().max(32).optional().default(""),
  preferredLanguage: z.enum(["en", "ar"]).default("en"),
  logoUrl: nullableAssetUrlSchema.optional().default(null),
  logoStoragePath: z.string().trim().max(300).nullable().optional().default(null),
});

export const customerEnrollmentSchema = z.object({
  slug: z.string().trim().min(2).max(120),
  firstName: z.string().trim().min(1, "الاسم الأول مطلوب").max(80),
  lastName: z.string().trim().max(80).optional().default(""),
  phone: z.string().trim().min(6, "يرجى إدخال رقم موبايل صحيح").max(32),
  recoveryPin: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, "الرمز السري للاسترجاع يجب أن يكون من ٤ إلى ٦ أرقام")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  privacyConsent: z.literal(true, {
    error: "الموافقة على حفظ البيانات مطلوبة لإصدار بطاقتك",
  }),
  marketingConsent: z.boolean().optional().default(false),
  idempotencyKey: z
    .string()
    .trim()
    .min(8)
    .max(120)
    .regex(/^[A-Za-z0-9:_-]+$/)
    .optional(),
});

export const customerRecoverySchema = z
  .object({
    slug: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(6, "يرجى إدخال رقم موبايل صحيح").max(32),
    pin: z
      .string()
      .trim()
      .regex(/^\d{4,6}$/, "الرمز السري يجب أن يكون من ٤ إلى ٦ أرقام")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    recoveryCode: z
      .string()
      .trim()
      .min(6, "رمز الاسترجاع غير صالح")
      .max(32)
      .optional()
      .or(z.literal("").transform(() => undefined)),
  })
  .refine((v) => Boolean(v.pin || v.recoveryCode), {
    message: "أدخل الرمز السري (PIN) أو رمز الاسترجاع من الكاشير",
  });

export const cardSecurityActionSchema = z.discriminatedUnion("action", [
  z.object({
    token: z.string().trim().min(16).max(200),
    action: z.literal("set_pin"),
    pin: z.string().trim().regex(/^\d{4,6}$/, "الرمز السري يجب أن يكون من ٤ إلى ٦ أرقام"),
  }),
  z.object({
    token: z.string().trim().min(16).max(200),
    action: z.literal("generate_backup_code"),
  }),
  z.object({
    token: z.string().trim().min(16).max(200),
    action: z.literal("rotate_link"),
  }),
]);

export const staffInviteSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
  branchId: z.string().uuid().optional().nullable(),
});

export const merchantApplicationSchema = z.object({
  planCode: z.string().trim().regex(/^[a-z0-9_]{2,40}$/).default("starter"),
  ownerName: z.string().trim().min(2, "Owner name is required").max(120),
  businessName: z.string().trim().min(2, "Business name is required").max(120),
  businessCategory: z.enum(BUSINESS_CATEGORIES),
  email: z.string().trim().email("Enter a valid business email").max(160),
  phone: z.string().trim().min(6, "Enter a valid phone number").max(32),
});

export const paymentRequestSchema = z.object({
  purpose: z.enum(["INITIAL_SUBSCRIPTION", "RENEWAL", "PLAN_CHANGE"]),
  applicationId: z.string().uuid().optional().nullable(),
  planCode: z.string().trim().regex(/^[a-z0-9_]{2,40}$/).default("starter"),
  senderName: z.string().trim().min(2, "Sender name is required").max(120),
  transactionReference: z
    .string()
    .trim()
    .min(3, "InstaPay reference number is required")
    .max(120),
  transferDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format for transfer date"),
});

export const adminPaymentReviewSchema = z
  .object({
    paymentRequestId: z.string().uuid(),
    decision: z.enum(["APPROVE", "REJECT", "REVIEW_LATER", "REQUEST_CORRECTION"]),
    reason: z.string().trim().max(500).optional().default(""),
    verifiedBankTxId: z.string().trim().max(120).optional().default(""),
  })
  .refine(
    (v) =>
      v.decision === "APPROVE" ||
      v.decision === "REVIEW_LATER" ||
      v.reason.trim().length >= 3,
    { message: "A clear reason is required when rejecting or requesting correction." },
  );

export const adminPlanUpsertSchema = z.object({
  code: z.string().trim().regex(/^[a-z0-9_]{2,40}$/),
  name: z.string().trim().min(2).max(80),
  nameAr: z.string().trim().min(2).max(80),
  priceEgp: z.coerce.number().min(0).max(1000000),
  billingPeriodMonths: z.coerce.number().int().min(1).max(36),
  maxLoyaltyPrograms: z.coerce.number().int().min(1).max(100),
  maxBranches: z.coerce.number().int().min(1).max(100),
  isActive: z.boolean().default(true),
  isPublic: z.boolean().default(true),
});

export const instapayConfigSchema = z.object({
  payment_method: z.literal("INSTAPAY").default("INSTAPAY"),
  transfer_type: z.enum(["MOBILE_NUMBER", "IPA"]).default("MOBILE_NUMBER"),
  recipient_phone: z
    .string()
    .trim()
    .regex(/^01[0125]\d{8}$/, "Enter a valid Egyptian mobile number (e.g. 01122380962)"),
  recipient_ipa: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .optional()
    .default(null)
    .transform((v) => (v && v.length > 0 ? v : null)),
  ipa_enabled: z.boolean().default(false),
  recipient_name: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .optional()
    .default(null)
    .transform((v) => (v && v.length > 0 ? v : null)),
  enabled_payment_methods: z.array(z.enum(["INSTAPAY"])).min(1).default(["INSTAPAY"]),
  starter_price_egp: z.coerce.number().min(1).max(100000).optional(),
  bank_name: z.string().trim().max(80).optional().default("InstaPay Egypt"),
  instructions_en: z.string().trim().max(1000).optional().default(""),
  instructions_ar: z.string().trim().max(1000).optional().default(""),
});

export const merchantInviteCompleteSchema = z.object({
  token: z.string().trim().min(16).max(200),
  fullName: z.string().trim().min(2).max(120).optional().default(""),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  preferredLanguage: z.enum(["en", "ar"]).default("en"),
});

export function buildHumanReadableOfferSummary(
  offer: Pick<
    z.infer<typeof loyaltyOfferConfigSchema>,
    "requiredVisits" | "stampsPerVisit" | "rewardTitle" | "minimumPurchaseAmount" | "welcomeStamp"
  > & {
    programType?: "VISITS" | "POINTS";
    pointsEarningMode?: "PER_PURCHASE" | "FIXED_PER_VISIT";
    pointsPerUnit?: number;
    egpPerPoint?: number;
  },
  locale: "en" | "ar" = "en",
): string {
  const totalStamps = offer.requiredVisits;
  const isPoints = offer.programType === "POINTS";
  const rewardText = formatLocalizedRewardText(offer.rewardTitle, locale);

  if (isPoints) {
    const pts = offer.pointsPerUnit || 1;
    const egp = offer.egpPerPoint || 10;
    if (locale === "ar") {
      const earnRule =
        offer.pointsEarningMode === "FIXED_PER_VISIT"
          ? `اكسب ${pts} نقطة في كل زيارة`
          : `اكسب ${pts} نقطة لكل ${egp} جنيه`;
      const minSpend =
        offer.minimumPurchaseAmount && offer.minimumPurchaseAmount > 0
          ? ` (الحد الأدنى للشراء ${offer.minimumPurchaseAmount})`
          : "";
      return `${earnRule}، واجمع ${totalStamps} نقطة واحصل على ${rewardText}.${minSpend}`;
    }

    const earnRule =
      offer.pointsEarningMode === "FIXED_PER_VISIT"
        ? `Earn ${pts} point${pts === 1 ? "" : "s"} per visit`
        : `Earn ${pts} point${pts === 1 ? "" : "s"} per ${egp} EGP`;
    const minSpend =
      offer.minimumPurchaseAmount && offer.minimumPurchaseAmount > 0
        ? ` Minimum spend ${offer.minimumPurchaseAmount} per qualifying visit.`
        : "";
    return `${earnRule} and collect ${totalStamps} points to unlock ${rewardText}.${minSpend}`;
  }

  if (locale === "ar") {
    const base = `اجمع ${totalStamps} أختام واحصل على ${rewardText}.`;
    const minSpend =
      offer.minimumPurchaseAmount && offer.minimumPurchaseAmount > 0
        ? ` (الحد الأدنى للشراء ${offer.minimumPurchaseAmount})`
        : "";
    const welcome = offer.welcomeStamp ? " يشمل ختم ترحيبي مجاني عند التسجيل." : "";
    return `${base}${minSpend}${welcome}`;
  }

  const base = `Collect ${totalStamps} stamp${totalStamps === 1 ? "" : "s"} and receive ${rewardText}.`;
  const minSpend =
    offer.minimumPurchaseAmount && offer.minimumPurchaseAmount > 0
      ? ` Minimum spend ${offer.minimumPurchaseAmount} per qualifying visit.`
      : "";
  const welcome = offer.welcomeStamp ? " Includes 1 bonus welcome stamp on signup." : "";
  return `${base}${minSpend}${welcome}`;
}

export function extractRulesFingerprint(offer: z.infer<typeof loyaltyOfferConfigSchema>): string {
  const payload: Record<string, unknown> = {
    requiredVisits: offer.requiredVisits,
    stampsPerVisit: offer.stampsPerVisit,
    rewardTitle: offer.rewardTitle.trim(),
    rewardDescription: offer.rewardDescription.trim(),
    minimumPurchaseAmount: offer.minimumPurchaseAmount ?? null,
    rewardExpirationDays: offer.rewardExpirationDays ?? null,
    welcomeStamp: Boolean(offer.welcomeStamp),
    termsAndConditions: (offer.termsAndConditions ?? "").trim(),
  };
  if (offer.visitCooldownMinutes && offer.visitCooldownMinutes > 0) {
    payload.visitCooldownMinutes = offer.visitCooldownMinutes;
  }
  return JSON.stringify(payload);
}
