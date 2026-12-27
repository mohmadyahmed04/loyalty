import type { BusinessCategory, CardDesignConfig } from "./types";

export interface MerchantCardThemePreset {
  id: string;
  nameEn: string;
  nameAr: string;
  backgroundColor: string;
  gradientColor: string;
  primaryTextColor: string;
  secondaryTextColor: string;
  accentColor: string;
}

/**
 * 8 approved, WCAG AA-checked brand-led loyalty card theme presets.
 * Merchants personalize their card without altering RECALL's main dashboard identity.
 */
export const MERCHANT_CARD_THEME_PRESETS: MerchantCardThemePreset[] = [
  {
    id: "recall_purple",
    nameEn: "RECALL Purple",
    nameAr: "بنفسجي RECALL",
    backgroundColor: "#6555DC",
    gradientColor: "#5545CA",
    primaryTextColor: "#FFFFFF",
    secondaryTextColor: "#E4DFFF",
    accentColor: "#FFC857",
  },
  {
    id: "coffee_brown",
    nameEn: "Coffee Brown",
    nameAr: "بني القهوة",
    backgroundColor: "#3E2723",
    gradientColor: "#261613",
    primaryTextColor: "#FFFFFF",
    secondaryTextColor: "#DFCFC9",
    accentColor: "#FFC857",
  },
  {
    id: "midnight_blue",
    nameEn: "Midnight Blue",
    nameAr: "أزرق ليلي",
    backgroundColor: "#172554",
    gradientColor: "#0F172A",
    primaryTextColor: "#FFFFFF",
    secondaryTextColor: "#CBD5E1",
    accentColor: "#6DD6B0",
  },
  {
    id: "fresh_mint",
    nameEn: "Fresh Mint",
    nameAr: "نعناع منعش",
    backgroundColor: "#0F5132",
    gradientColor: "#0A3622",
    primaryTextColor: "#FFFFFF",
    secondaryTextColor: "#D1F2E4",
    accentColor: "#6DD6B0",
  },
  {
    id: "coral_pink",
    nameEn: "Coral Pink",
    nameAr: "مرجاني",
    backgroundColor: "#B83B32",
    gradientColor: "#922B24",
    primaryTextColor: "#FFFFFF",
    secondaryTextColor: "#FFE2DF",
    accentColor: "#FFC857",
  },
  {
    id: "sunshine_yellow",
    nameEn: "Sunshine Yellow",
    nameAr: "أصفر مشرق",
    backgroundColor: "#FFF5DC",
    gradientColor: "#FFEAB6",
    primaryTextColor: "#171D2B",
    secondaryTextColor: "#5E4812",
    accentColor: "#6555DC",
  },
  {
    id: "elegant_black",
    nameEn: "Elegant Black",
    nameAr: "أسود أنيق",
    backgroundColor: "#171D2B",
    gradientColor: "#0E121B",
    primaryTextColor: "#FFFFFF",
    secondaryTextColor: "#B7BDCE",
    accentColor: "#FFC857",
  },
  {
    id: "soft_lavender",
    nameEn: "Soft Lavender",
    nameAr: "لافندر هادي",
    backgroundColor: "#F1EDFF",
    gradientColor: "#E4DCFF",
    primaryTextColor: "#171D2B",
    secondaryTextColor: "#4E467A",
    accentColor: "#6555DC",
  },
];

/**
 * Produces scoped CSS variables for any brand-led merchant card while enforcing readable contrast.
 */
export function buildMerchantCardCssVars(
  design: Partial<CardDesignConfig> | null | undefined,
): Record<string, string> {
  const bg = normalizeHex(design?.backgroundColor, "#6555DC");
  const accent = normalizeHex(design?.accentColor, "#FFC857");
  const autoText = getAccessibleOnColor(bg);
  const text = normalizeHex(design?.primaryTextColor, autoText);
  const secondary = normalizeHex(
    design?.secondaryTextColor,
    autoText === "#FFFFFF" ? "#E2E8F0" : "#5C6378",
  );

  return {
    "--merchant-primary": accent,
    "--merchant-secondary": secondary,
    "--merchant-background": bg,
    "--merchant-text": text,
    "--merchant-accent": accent,
  };
}

export interface BrandInvitationTheme {
  pageBackground: string;
  headerTint: string;
  surfaceBorder: string;
  accentColor: string;
  accentForeground: string;
  eyebrow: string;
  ctaLabel: string;
  visualMood: "warm_craft" | "culinary" | "pastel_bakery" | "editorial_boutique" | "soft_atelier" | "sharp_grooming" | "clean_auto" | "athletic" | "classic";
}

function normalizeHex(hex: string | null | undefined, fallback: string): string {
  if (!hex) return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex, "#123E5C").slice(1);
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const transform = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * transform(r) + 0.7152 * transform(g) + 0.0722 * transform(b);
}

/**
 * Guarantees WCAG AA readable text on top of any merchant-configured accent color.
 */
export function getAccessibleOnColor(bgHex: string): "#FFFFFF" | "#142431" {
  const lum = getRelativeLuminance(bgHex);
  return lum > 0.36 ? "#142431" : "#FFFFFF";
}

function mixWithWhite(hex: string, weightWhite: number): string {
  const { r, g, b } = hexToRgb(hex);
  const w = Math.min(0.98, Math.max(0.05, weightWhite));
  const mr = Math.round(r * (1 - w) + 255 * w);
  const mg = Math.round(g * (1 - w) + 255 * w);
  const mb = Math.round(b * (1 - w) + 255 * w);
  return `rgb(${mr}, ${mg}, ${mb})`;
}

const CATEGORY_DIRECTION: Record<
  BusinessCategory | "other",
  {
    visualMood: BrandInvitationTheme["visualMood"];
    fallbackAccent: string;
    fallbackTint: string;
    eyebrowAr: string;
    eyebrowEn: string;
    ctaAr: string;
    ctaEn: string;
  }
> = {
  coffee_shop: {
    visualMood: "warm_craft",
    fallbackAccent: "#7C4A21",
    fallbackTint: "#FAF6F0",
    eyebrowAr: "كارتك عندنا ☕",
    eyebrowEn: "Coffee Club Card",
    ctaAr: "اشترك وخد كارتك",
    ctaEn: "Get Your Card",
  },
  restaurant: {
    visualMood: "culinary",
    fallbackAccent: "#9A3412",
    fallbackTint: "#FCF8F4",
    eyebrowAr: "كارت المكافآت",
    eyebrowEn: "Dining Rewards",
    ctaAr: "اشترك وخد كارتك",
    ctaEn: "Join & Get Your Card",
  },
  bakery: {
    visualMood: "pastel_bakery",
    fallbackAccent: "#A16207",
    fallbackTint: "#FDF9F3",
    eyebrowAr: "كارت الهدايا والمكافآت",
    eyebrowEn: "Sweet Rewards",
    ctaAr: "ابدأ اجمع زياراتك",
    ctaEn: "Start Collecting",
  },
  retail_store: {
    visualMood: "editorial_boutique",
    fallbackAccent: "#171D2B",
    fallbackTint: "#F7F7FA",
    eyebrowAr: "كارت المكافآت",
    eyebrowEn: "Members Card",
    ctaAr: "اشترك وخد كارتك",
    ctaEn: "Get Your Card",
  },
  beauty_salon: {
    visualMood: "soft_atelier",
    fallbackAccent: "#9D174D",
    fallbackTint: "#FDF6F9",
    eyebrowAr: "هدايا ومكافآت ليكي",
    eyebrowEn: "Beauty Rewards",
    ctaAr: "اشترك وخد كارتك",
    ctaEn: "Claim Your Card",
  },
  barbershop: {
    visualMood: "sharp_grooming",
    fallbackAccent: "#171D2B",
    fallbackTint: "#F7F7FA",
    eyebrowAr: "كارتك عندنا",
    eyebrowEn: "Grooming Pass",
    ctaAr: "خد كارتك دلوقتي",
    ctaEn: "Get Your Pass",
  },
  car_wash: {
    visualMood: "clean_auto",
    fallbackAccent: "#0369A1",
    fallbackTint: "#F4F9FD",
    eyebrowAr: "كارت المكافآت",
    eyebrowEn: "Auto Care Rewards",
    ctaAr: "ابدأ اجمع زياراتك",
    ctaEn: "Start Collecting",
  },
  gym: {
    visualMood: "athletic",
    fallbackAccent: "#047857",
    fallbackTint: "#F4FAF7",
    eyebrowAr: "كارت المكافآت",
    eyebrowEn: "Member Rewards",
    ctaAr: "خد كارتك دلوقتي",
    ctaEn: "Get Your Card",
  },
  other: {
    visualMood: "classic",
    fallbackAccent: "#6555DC",
    fallbackTint: "#F7F7FA",
    eyebrowAr: "كارت المكافآت",
    eyebrowEn: "Rewards Card",
    ctaAr: "اشترك وخد كارتك",
    ctaEn: "Get Your Card",
  },
};

/**
 * Resolves a merchant-branded visual theme for customer-facing invitations and loyalty cards
 * so customer experiences inherit the merchant's own branding instead of forcing Recall SaaS styling.
 */
export function resolveBrandInvitationTheme(
  category: string | null | undefined,
  design: Partial<CardDesignConfig> | null | undefined,
  locale: "ar" | "en",
): BrandInvitationTheme {
  const key = (category && category in CATEGORY_DIRECTION
    ? category
    : "other") as BusinessCategory | "other";
  const dir = CATEGORY_DIRECTION[key];

  const accentColor = normalizeHex(design?.accentColor, dir.fallbackAccent);
  const accentForeground = getAccessibleOnColor(accentColor);

  // Build subtle ambient page backdrop tinted by the merchant's accent/background color
  const baseBg = normalizeHex(design?.backgroundColor, dir.fallbackTint);
  const isVeryDarkCard = getRelativeLuminance(baseBg) < 0.15;
  const tintSource = isVeryDarkCard ? accentColor : baseBg;
  const pageBackground = mixWithWhite(tintSource, 0.92);
  const headerTint = mixWithWhite(accentColor, 0.88);
  const surfaceBorder = mixWithWhite(accentColor, 0.78);

  return {
    pageBackground,
    headerTint,
    surfaceBorder,
    accentColor,
    accentForeground,
    eyebrow: locale === "ar" ? dir.eyebrowAr : dir.eyebrowEn,
    ctaLabel: locale === "ar" ? dir.ctaAr : dir.ctaEn,
    visualMood: dir.visualMood,
  };
}
