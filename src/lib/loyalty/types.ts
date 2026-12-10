export const BUSINESS_CATEGORIES = [
  "coffee_shop",
  "restaurant",
  "bakery",
  "barbershop",
  "beauty_salon",
  "car_wash",
  "gym",
  "retail_store",
  "other",
] as const;

export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

export const STAMP_ICONS = [
  "coffee",
  "star",
  "heart",
  "gift",
  "scissors",
  "car",
  "burger",
  "pizza",
  "dumbbell",
  "check",
] as const;

export type StampIconKey = (typeof STAMP_ICONS)[number];

export const FILLED_STAMP_STYLES = ["solid", "ring", "badge", "glow"] as const;
export type FilledStampStyle = (typeof FILLED_STAMP_STYLES)[number];

export const EMPTY_STAMP_STYLES = ["dashed", "outline", "subtle"] as const;
export type EmptyStampStyle = (typeof EMPTY_STAMP_STYLES)[number];

export const CARD_RADIUS_OPTIONS = ["sm", "md", "lg", "xl", "2xl"] as const;
export type CardRadiusOption = (typeof CARD_RADIUS_OPTIONS)[number];

export const CARD_LAYOUT_OPTIONS = [
  "classic_grid",
  "minimal_row",
  "editorial_split",
  "compact_badge",
] as const;
export type CardLayoutOption = (typeof CARD_LAYOUT_OPTIONS)[number];

export const CARD_FONT_OPTIONS = [
  "plus_jakarta",
  "inter",
  "dm_sans",
  "playfair",
  "cairo",
  "ibm_plex_arabic",
] as const;
export type CardFontOption = (typeof CARD_FONT_OPTIONS)[number];

export const GRADIENT_DIRECTIONS = ["to_br", "to_r", "to_b"] as const;
export type GradientDirection = (typeof GRADIENT_DIRECTIONS)[number];

export const PREVIEW_STATES = [
  "new_customer",
  "partial",
  "one_remaining",
  "reward_ready",
  "reward_redeemed",
] as const;
export type PreviewCardState = (typeof PREVIEW_STATES)[number];

export const PROGRAM_STATUSES = ["DRAFT", "PUBLISHED", "PAUSED", "ARCHIVED"] as const;
export type ProgramStatus = (typeof PROGRAM_STATUSES)[number];

export const WALLET_CHANNELS = ["WEB", "APPLE_WALLET", "GOOGLE_WALLET"] as const;
export type WalletChannel = (typeof WALLET_CHANNELS)[number];

export interface CardDesignConfig {
  businessName: string;
  logoUrl: string | null;
  cardTitle: string;
  backgroundColor: string;
  gradientEnabled: boolean;
  gradientColor: string;
  gradientDirection: GradientDirection;
  backgroundImageUrl: string | null;
  backgroundOverlayOpacity: number;
  primaryTextColor: string;
  secondaryTextColor: string;
  accentColor: string;
  stampIcon: StampIconKey;
  filledStampStyle: FilledStampStyle;
  emptyStampStyle: EmptyStampStyle;
  rewardIcon: StampIconKey;
  cardRadius: CardRadiusOption;
  cardLayout: CardLayoutOption;
  fontFamily: CardFontOption;
  welcomeMessage: string;
  rewardBadgeText: string;
}

export const PROGRAM_TYPES = ["VISITS", "POINTS"] as const;
export type ProgramType = (typeof PROGRAM_TYPES)[number];

export const POINTS_EARNING_MODES = ["PER_PURCHASE", "FIXED_PER_VISIT"] as const;
export type PointsEarningMode = (typeof POINTS_EARNING_MODES)[number];

export interface LoyaltyOfferConfig {
  programName: string;
  offerTitle: string;
  rewardTitle: string;
  rewardDescription: string;
  programType?: ProgramType;
  pointsEarningMode?: PointsEarningMode;
  pointsPerUnit?: number;
  egpPerPoint?: number;
  requiredVisits: number;
  stampsPerVisit: number;
  minimumPurchaseAmount: number | null;
  termsAndConditions: string;
  rewardExpirationDays: number | null;
  welcomeStamp: boolean;
  visitCooldownMinutes?: number;
}

export interface CardTemplateDefinition {
  id?: string;
  slug: string;
  name: string;
  nameAr: string;
  category: BusinessCategory;
  description: string;
  descriptionAr: string;
  sortOrder: number;
  defaultDesignConfig: CardDesignConfig;
  defaultOfferConfig: LoyaltyOfferConfig;
}
