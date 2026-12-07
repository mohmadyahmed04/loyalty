import { z } from "zod";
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

export const loyaltyOfferConfigSchema = z.object({
  programName: z.string().trim().min(2, "Program name is required").max(80),
  offerTitle: z.string().trim().min(2, "Offer headline is required").max(100),
  rewardTitle: z.string().trim().min(2, "Reward title is required").max(80),
  rewardDescription: z.string().trim().min(4, "Reward description is required").max(240),
  requiredVisits: z.coerce.number().int().min(2, "Minimum 2 visits").max(30, "Maximum 30 visits"),
  stampsPerVisit: z.coerce.number().int().min(1, "Minimum 1 stamp").max(10, "Maximum 10 stamps"),
  minimumPurchaseAmount: z
    .union([z.coerce.number().min(0).max(100000), z.null(), z.literal("")])
    .transform((val) => (val === "" || val === null ? null : Number(val))),
  termsAndConditions: z.string().trim().max(1000).default(""),
  rewardExpirationDays: z
    .union([z.coerce.number().int().min(1).max(3650), z.null(), z.literal("")])
    .transform((val) => (val === "" || val === null ? null : Number(val))),
  welcomeStamp: z.boolean().default(false),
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
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().max(80).optional().default(""),
  phone: z.string().trim().min(6, "Valid phone number is required").max(32),
  privacyConsent: z.literal(true, {
    error: "Privacy consent is required to join",
  }),
  marketingConsent: z.boolean().optional().default(false),
});

export const staffInviteSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
  branchId: z.string().uuid().optional().nullable(),
});

export function buildHumanReadableOfferSummary(
  offer: Pick<
    z.infer<typeof loyaltyOfferConfigSchema>,
    "requiredVisits" | "stampsPerVisit" | "rewardTitle" | "minimumPurchaseAmount" | "welcomeStamp"
  >,
  locale: "en" | "ar" = "en",
): string {
  const totalStamps = offer.requiredVisits;
  if (locale === "ar") {
    const base = `اجمع ${totalStamps} أختام واحصل على ${offer.rewardTitle}.`;
    const minSpend =
      offer.minimumPurchaseAmount && offer.minimumPurchaseAmount > 0
        ? ` (الحد الأدنى للشراء ${offer.minimumPurchaseAmount})`
        : "";
    const welcome = offer.welcomeStamp ? " يشمل ختم ترحيبي مجاني عند التسجيل." : "";
    return `${base}${minSpend}${welcome}`;
  }

  const base = `Collect ${totalStamps} stamp${totalStamps === 1 ? "" : "s"} and receive ${offer.rewardTitle}.`;
  const minSpend =
    offer.minimumPurchaseAmount && offer.minimumPurchaseAmount > 0
      ? ` Minimum spend ${offer.minimumPurchaseAmount} per qualifying visit.`
      : "";
  const welcome = offer.welcomeStamp ? " Includes 1 bonus welcome stamp on signup." : "";
  return `${base}${minSpend}${welcome}`;
}

export function extractRulesFingerprint(offer: z.infer<typeof loyaltyOfferConfigSchema>): string {
  return JSON.stringify({
    requiredVisits: offer.requiredVisits,
    stampsPerVisit: offer.stampsPerVisit,
    rewardTitle: offer.rewardTitle.trim(),
    rewardDescription: offer.rewardDescription.trim(),
    minimumPurchaseAmount: offer.minimumPurchaseAmount ?? null,
    rewardExpirationDays: offer.rewardExpirationDays ?? null,
    welcomeStamp: Boolean(offer.welcomeStamp),
    termsAndConditions: (offer.termsAndConditions ?? "").trim(),
  });
}
