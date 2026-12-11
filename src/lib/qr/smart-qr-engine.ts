import QRCode from "qrcode";
import {
  BinaryBitmap,
  DecodeHintType,
  BarcodeFormat,
  HybridBinarizer,
  QRCodeReader,
  RGBLuminanceSource,
} from "@zxing/library";
import type { BusinessCategory, CardDesignConfig, LoyaltyOfferConfig } from "@/lib/loyalty/types";

export type QrTemplateId =
  | "warm_cozy"
  | "premium_editorial"
  | "elegant_luxury"
  | "bold_playful"
  | "modern_automotive"
  | "minimal_professional";

export type QrModuleStyle = "square" | "rounded";
export type QrFinderStyle = "square" | "rounded" | "dots";

export type QrPreviewFormat =
  | "countertop"
  | "poster_a4"
  | "poster_a5"
  | "story_1080x1920"
  | "square_1080x1080"
  | "table_tent"
  | "standalone";

export type QrAttributionSource =
  | "default"
  | "counter"
  | "table"
  | "entrance"
  | "receipt"
  | "instagram"
  | "whatsapp";

export interface QrTemplateDefinition {
  id: QrTemplateId;
  nameEn: string;
  nameAr: string;
  industriesAr: string;
  headlineAr: string;
  headlineEn: string;
  posterBg: string;
  posterSurface: string;
  posterBorder: string;
  textColor: string;
  mutedColor: string;
  accentColor: string;
  qrFgDefault: string;
  qrBgDefault: string;
  moduleStyle: QrModuleStyle;
  finderStyle: QrFinderStyle;
  decorStyle: "warm_dots" | "editorial_frame" | "luxury_lines" | "playful_burst" | "auto_stripe" | "minimal_clean";
}

export const QR_TEMPLATES: QrTemplateDefinition[] = [
  {
    id: "warm_cozy",
    nameEn: "Warm & Cozy",
    nameAr: "دافئ وودود",
    industriesAr: "للكافيهات والمخابز والحلويات",
    headlineAr: "قهوتك الجاية ممكن تكون علينا.",
    headlineEn: "Your next coffee could be on us.",
    posterBg: "#FAF4EC",
    posterSurface: "#FFFFFF",
    posterBorder: "#E6D5C3",
    textColor: "#2C1E16",
    mutedColor: "#786254",
    accentColor: "#B4652A",
    qrFgDefault: "#2C1E16",
    qrBgDefault: "#FFFFFF",
    moduleStyle: "rounded",
    finderStyle: "rounded",
    decorStyle: "warm_dots",
  },
  {
    id: "premium_editorial",
    nameEn: "Premium Editorial",
    nameAr: "تحريري فاخر",
    industriesAr: "لمحلات الملابس والأحذية",
    headlineAr: "ستايلك المفضل.. بمكافآت خاصة.",
    headlineEn: "Your Style. Your Rewards.",
    posterBg: "#142431",
    posterSurface: "#FFFFFF",
    posterBorder: "#E4AD45",
    textColor: "#FFFFFF",
    mutedColor: "#CBD5E1",
    accentColor: "#E4AD45",
    qrFgDefault: "#142431",
    qrBgDefault: "#FFFFFF",
    moduleStyle: "square",
    finderStyle: "square",
    decorStyle: "editorial_frame",
  },
  {
    id: "elegant_luxury",
    nameEn: "Elegant Luxury",
    nameAr: "أنيق وراقي",
    industriesAr: "للعطور والتجميل والمجوهرات",
    headlineAr: "ذوقك يستحق المكافأة.",
    headlineEn: "Elegance deserves to be rewarded.",
    posterBg: "#1E1B24",
    posterSurface: "#FFFFFF",
    posterBorder: "#D4AF37",
    textColor: "#FAF7F2",
    mutedColor: "#D1C7B7",
    accentColor: "#D4AF37",
    qrFgDefault: "#1E1B24",
    qrBgDefault: "#FFFFFF",
    moduleStyle: "rounded",
    finderStyle: "dots",
    decorStyle: "luxury_lines",
  },
  {
    id: "bold_playful",
    nameEn: "Bold & Playful",
    nameAr: "جريء وحيوي",
    industriesAr: "للمطاعم والوجبات السريعة",
    headlineAr: "كل طلب بيقربك من مكافأتك.",
    headlineEn: "Every order brings you closer to your reward.",
    posterBg: "#FFF7ED",
    posterSurface: "#FFFFFF",
    posterBorder: "#FDBA74",
    textColor: "#142431",
    mutedColor: "#64748B",
    accentColor: "#EA580C",
    qrFgDefault: "#123E5C",
    qrBgDefault: "#FFFFFF",
    moduleStyle: "rounded",
    finderStyle: "rounded",
    decorStyle: "playful_burst",
  },
  {
    id: "modern_automotive",
    nameEn: "Modern Automotive",
    nameAr: "عصري وهندسي",
    industriesAr: "لمغاسل السيارات وخدمات السيارات",
    headlineAr: "كل غسلة ليها مكافأة.",
    headlineEn: "Every wash earns a reward.",
    posterBg: "#0F172A",
    posterSurface: "#FFFFFF",
    posterBorder: "#38BDF8",
    textColor: "#F8FAFC",
    mutedColor: "#94A3B8",
    accentColor: "#38BDF8",
    qrFgDefault: "#0F172A",
    qrBgDefault: "#FFFFFF",
    moduleStyle: "square",
    finderStyle: "rounded",
    decorStyle: "auto_stripe",
  },
  {
    id: "minimal_professional",
    nameEn: "Minimal Professional",
    nameAr: "بسيط واحترافي",
    industriesAr: "للحلاقين والصالونات والخدمات",
    headlineAr: "كل زيارة ليها قيمة.",
    headlineEn: "Every visit counts.",
    posterBg: "#F8F9FB",
    posterSurface: "#FFFFFF",
    posterBorder: "#CBD5E1",
    textColor: "#142431",
    mutedColor: "#64748B",
    accentColor: "#123E5C",
    qrFgDefault: "#123E5C",
    qrBgDefault: "#FFFFFF",
    moduleStyle: "square",
    finderStyle: "square",
    decorStyle: "minimal_clean",
  },
];

export const QR_CTA_OPTIONS = [
  { id: "join_ar", labelAr: "امسح الكود وانضم لنادينا.", labelEn: "امسح الكود وانضم لنادينا." },
  { id: "collect_ar", labelAr: "ابدأ تجمع مكافآتك.", labelEn: "ابدأ تجمع مكافآتك." },
  { id: "card_ar", labelAr: "احصل على بطاقة الولاء.", labelEn: "احصل على بطاقة الولاء." },
  { id: "start_ar", labelAr: "مكافأتك الجاية تبدأ من هنا.", labelEn: "مكافأتك الجاية تبدأ من هنا." },
  { id: "scan_en", labelAr: "Scan to Join.", labelEn: "Scan to Join." },
  { id: "club_en", labelAr: "Join the Club.", labelEn: "Join the Club." },
  { id: "earn_en", labelAr: "Scan & Earn.", labelEn: "Scan & Earn." },
] as const;

export const QR_SOURCE_OPTIONS: Array<{
  id: QrAttributionSource;
  labelAr: string;
  labelEn: string;
}> = [
  { id: "default", labelAr: "عام (بدون مصدر)", labelEn: "General (Default)" },
  { id: "counter", labelAr: "كاشير المحل", labelEn: "Cashier Counter" },
  { id: "table", labelAr: "ستاند الطاولات", labelEn: "Table Display" },
  { id: "entrance", labelAr: "مدخل المحل", labelEn: "Shop Entrance" },
  { id: "receipt", labelAr: "الفاتورة المطبوعة", labelEn: "Printed Receipt" },
  { id: "instagram", labelAr: "إنستجرام", labelEn: "Instagram" },
  { id: "whatsapp", labelAr: "واتساب", labelEn: "WhatsApp" },
];

export function getDefaultQrTemplateForCategory(category: BusinessCategory): QrTemplateId {
  switch (category) {
    case "coffee_shop":
    case "bakery":
      return "warm_cozy";
    case "restaurant":
      return "bold_playful";
    case "car_wash":
      return "modern_automotive";
    case "beauty_salon":
      return "elegant_luxury";
    case "retail_store":
      return "premium_editorial";
    case "barbershop":
    case "gym":
    case "other":
    default:
      return "minimal_professional";
  }
}

export type QrVisualStyleId = "classic" | "soft" | "minimal" | "elegant";

export const QR_VISUAL_STYLES: Array<{
  id: QrVisualStyleId;
  labelAr: string;
  labelEn: string;
  moduleStyle: QrModuleStyle;
  finderStyle: QrFinderStyle;
}> = [
  { id: "classic", labelAr: "كلاسيكي", labelEn: "Classic", moduleStyle: "square", finderStyle: "square" },
  { id: "soft", labelAr: "ناعم", labelEn: "Soft", moduleStyle: "rounded", finderStyle: "rounded" },
  { id: "minimal", labelAr: "بسيط", labelEn: "Minimal", moduleStyle: "square", finderStyle: "rounded" },
  { id: "elegant", labelAr: "أنيق", labelEn: "Elegant", moduleStyle: "rounded", finderStyle: "dots" },
];

/**
 * Normalizes raw/mixed reward strings (e.g. "discount %15", "free_product")
 * into clean, natural Arabic or English display text.
 */
export function formatLocalizedRewardText(
  rawReward: string | null | undefined,
  locale: "ar" | "en",
): string {
  const raw = (rawReward || "").trim();
  if (!raw) {
    return locale === "ar" ? "مكافأتك المجانية" : "your free reward";
  }

  const lower = raw.toLowerCase();

  // Handle fixed EGP discounts like "fixed_discount 50", "discount 50 egp", "خصم 50 جنيه"
  const fixedMatch = raw.match(
    /(?:fixed_discount|discount|خصم)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:egp|ج\.م|جنيه|le)\b/i,
  ) || (lower.startsWith("fixed_discount") ? raw.match(/(\d+(?:\.\d+)?)/) : null);
  if (fixedMatch && !raw.includes("%")) {
    const amt = fixedMatch[1];
    return locale === "ar" ? `خصم ${amt} ج.م` : `${amt} EGP discount`;
  }

  // Handle percentage discounts like "discount %15", "discount 15%", "percentage_discount 15", "خصم %15"
  const pctMatch =
    raw.match(/(?:percentage_discount|discount|خصم)\s*[:\-]?\s*%\s*(\d+(?:\.\d+)?)/i) ||
    raw.match(/(?:percentage_discount|discount|خصم)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*%/i) ||
    (lower.includes("percentage_discount") ? raw.match(/(\d+(?:\.\d+)?)/) : null) ||
    raw.match(/^%?\s*(\d+(?:\.\d+)?)\s*%\s*(?:discount|off|خصم)?$/i);
  if (pctMatch) {
    const pct = pctMatch[1];
    return locale === "ar" ? `خصم ${pct}%` : `a ${pct}% discount`;
  }

  if (lower === "free_product" || lower === "free product") {
    return locale === "ar" ? "منتج مجاني" : "a free product";
  }
  if (lower === "free_service" || lower === "free service") {
    return locale === "ar" ? "خدمة مجانية" : "a free service";
  }
  if (lower === "promo_credit" || lower === "promotional_credit" || lower === "credit") {
    return locale === "ar" ? "رصيد هدية" : "promotional credit";
  }

  // Fix reversed Arabic percentage like "%15" -> "15%"
  return raw.replace(/%(\d+(?:\.\d+)?)/g, "$1%");
}

export function buildSmartQrCopy(
  offer: Partial<LoyaltyOfferConfig> | null | undefined,
  locale: "ar" | "en",
): string {
  const isAr = locale === "ar";
  const programType = offer?.programType === "POINTS" ? "POINTS" : "VISITS";
  const hasReward = Boolean((offer?.rewardTitle || "").trim());
  const rewardText = formatLocalizedRewardText(offer?.rewardTitle, locale);

  if (programType === "POINTS") {
    const reqPts = Math.max(2, Number(offer?.requiredVisits || 100));
    const egpPerPt = Math.max(1, Number(offer?.egpPerPoint || 10));
    const ptsPerUnit = Math.max(1, Number(offer?.pointsPerUnit || 1));
    if (isAr) {
      return hasReward
        ? `اجمع ${ptsPerUnit} نقطة مع كل ${egpPerPt} ج.م واستبدل ${reqPts} نقطة واحصل على ${rewardText}.`
        : "اجمع نقاط مع مشترياتك واستبدلها بمكافآت.";
    }
    return hasReward
      ? `Earn ${ptsPerUnit} pt per ${egpPerPt} EGP and redeem ${reqPts} pts for ${rewardText}.`
      : "Earn points on your purchases and redeem them for rewards.";
  }

  const reqVisits = Math.max(2, Number(offer?.requiredVisits || 6));
  if (isAr) {
    return hasReward
      ? `أكمل ${reqVisits} زيارات مؤهلة واحصل على ${rewardText}.`
      : `أكمل ${reqVisits} زيارات مؤهلة واحصل على مكافأتك.`;
  }
  return hasReward
    ? `Complete ${reqVisits} qualifying visits and receive ${rewardText}.`
    : `Complete ${reqVisits} qualifying visits to unlock your reward.`;
}

export function buildEnrollmentUrlWithSource(
  baseUrl: string,
  slug: string,
  source: QrAttributionSource,
): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const path = `${cleanBase}/join/${encodeURIComponent(slug)}`;
  if (!source || source === "default") return path;
  return `${path}?src=${encodeURIComponent(source)}`;
}

// --- Contrast & Readability Guards ---

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

export function computeRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function computeContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = computeRelativeLuminance(fgHex);
  const l2 = computeRelativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface QrSafetyCheck {
  safe: boolean;
  contrastRatio: number;
  issues: string[];
}

export function evaluateQrDesignSafety(params: {
  qrForeground: string;
  qrBackground: string;
  showLogo: boolean;
  logoScalePct: number;
  quietZoneModules: number;
}): QrSafetyCheck {
  const issues: string[] = [];
  const contrastRatio = computeContrastRatio(params.qrForeground, params.qrBackground);
  if (contrastRatio < 4.5) {
    issues.push(
      `Low contrast (${contrastRatio.toFixed(1)}:1). Minimum 4.5:1 is required for reliable camera scanning.`,
    );
  }
  if (computeRelativeLuminance(params.qrForeground) > computeRelativeLuminance(params.qrBackground)) {
    issues.push("Inverted QR polarity (light foreground on dark background) reduces scanner compatibility.");
  }
  if (params.quietZoneModules < 4) {
    issues.push("Quiet zone must be at least 4 modules wide.");
  }
  if (params.showLogo && params.logoScalePct > 20) {
    issues.push("Center logo exceeds 20% safe coverage limit.");
  }
  return {
    safe: issues.length === 0,
    contrastRatio,
    issues,
  };
}

export interface BrandedQrOptions {
  url: string;
  foreground: string;
  background: string;
  moduleStyle: QrModuleStyle;
  finderStyle: QrFinderStyle;
  quietZoneModules?: number;
  showLogo?: boolean;
  logoScalePct?: number; // 12..20
  logoDataUrl?: string | null;
}

function isFinderModule(row: number, col: number, size: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= size - 7;
  const inBottomLeft = row >= size - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function isCenterLogoMask(row: number, col: number, size: number, logoScalePct: number): boolean {
  const ratio = Math.min(0.18, Math.max(0.1, logoScalePct / 100));
  const halfSpan = Math.max(1, Math.floor((size * ratio) / 2));
  const center = Math.floor(size / 2);
  return Math.abs(row - center) <= halfSpan && Math.abs(col - center) <= halfSpan;
}

export async function inlineImageAsDataUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  try {
    const res = await fetch(url, { mode: "cors", credentials: "same-origin" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function buildBrandedQrSvg(opts: BrandedQrOptions): string {
  const quiet = Math.max(4, opts.quietZoneModules ?? 4);
  const showLogo = Boolean(opts.showLogo && opts.logoDataUrl);
  const logoPct = Math.min(18, Math.max(12, opts.logoScalePct ?? 15));

  const qr = QRCode.create(opts.url, {
    errorCorrectionLevel: showLogo ? "H" : "M",
  });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const total = size + quiet * 2;
  const cell = 10;
  const viewBoxSize = total * cell;

  const paths: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!data[r * size + c]) continue;
      if (isFinderModule(r, c, size)) continue;
      if (showLogo && isCenterLogoMask(r, c, size, logoPct)) continue;

      const x = (c + quiet) * cell;
      const y = (r + quiet) * cell;
      if (opts.moduleStyle === "rounded") {
        const rad = cell * 0.36;
        paths.push(
          `<rect x="${x + 0.4}" y="${y + 0.4}" width="${cell - 0.8}" height="${cell - 0.8}" rx="${rad}" ry="${rad}" fill="${opts.foreground}" />`,
        );
      } else {
        paths.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${opts.foreground}" />`);
      }
    }
  }

  // Render crisp 7x7 finder patterns
  const finderOrigins: Array<[number, number]> = [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ];
  const finderSvgs = finderOrigins.map(([fr, fc]) => {
    const fx = (fc + quiet) * cell;
    const fy = (fr + quiet) * cell;
    const outer = 7 * cell;
    const innerBg = 5 * cell;
    const core = 3 * cell;
    const outerR = opts.finderStyle === "square" ? 0 : opts.finderStyle === "rounded" ? 10 : 18;
    const innerR = opts.finderStyle === "square" ? 0 : opts.finderStyle === "rounded" ? 6 : 12;
    const coreR = opts.finderStyle === "square" ? 0 : opts.finderStyle === "rounded" ? 4 : 15;
    return [
      `<rect x="${fx}" y="${fy}" width="${outer}" height="${outer}" rx="${outerR}" fill="${opts.foreground}" />`,
      `<rect x="${fx + cell}" y="${fy + cell}" width="${innerBg}" height="${innerBg}" rx="${innerR}" fill="${opts.background}" />`,
      `<rect x="${fx + 2 * cell}" y="${fy + 2 * cell}" width="${core}" height="${core}" rx="${coreR}" fill="${opts.foreground}" />`,
    ].join("");
  });

  let logoSvg = "";
  if (showLogo && opts.logoDataUrl) {
    const plateSize = Math.round(size * cell * (logoPct / 100));
    const pad = Math.round(cell * 0.7);
    const totalPlate = plateSize + pad * 2;
    const px = Math.round((viewBoxSize - totalPlate) / 2);
    const py = Math.round((viewBoxSize - totalPlate) / 2);
    const ix = px + pad;
    const iy = py + pad;
    const escapedUrl = opts.logoDataUrl.replace(/"/g, "&quot;");
    logoSvg = `
      <rect x="${px}" y="${py}" width="${totalPlate}" height="${totalPlate}" rx="${Math.round(totalPlate * 0.22)}" fill="${opts.background}" />
      <image href="${escapedUrl}" x="${ix}" y="${iy}" width="${plateSize}" height="${plateSize}" preserveAspectRatio="xMidYMid meet" />
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" width="${viewBoxSize}" height="${viewBoxSize}" shape-rendering="geometricPrecision">
    <rect width="${viewBoxSize}" height="${viewBoxSize}" fill="${opts.background}" />
    ${paths.join("")}
    ${finderSvgs.join("")}
    ${logoSvg}
  </svg>`;
}

export function decodeQrFromRgbaBuffer(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  try {
    const packed = new Int32Array(width * height);
    for (let i = 0, j = 0; j < packed.length; i += 4, j++) {
      packed[j] = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    }
    const source = new RGBLuminanceSource(packed, width, height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.TRY_HARDER, true);
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE]);
    const reader = new QRCodeReader();
    const result = reader.decode(bitmap, hints);
    return result.getText();
  } catch {
    return null;
  }
}

export function validateCompositeQrCanvas(
  canvas: HTMLCanvasElement,
  expectedUrl: string,
): { ok: boolean; decodedUrl: string | null } {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { ok: false, decodedUrl: null };
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const decoded = decodeQrFromRgbaBuffer(imgData.data, canvas.width, canvas.height);
  return {
    ok: decoded === expectedUrl,
    decodedUrl: decoded,
  };
}

export function inheritMerchantBrandPalette(
  template: QrTemplateDefinition,
  design: Partial<CardDesignConfig> | null | undefined,
): { qrFg: string; qrBg: string; accent: string } {
  const candidateAccent = design?.accentColor || template.accentColor;
  const candidateFg = design?.backgroundColor || template.qrFgDefault;
  const contrast = computeContrastRatio(candidateFg, "#FFFFFF");
  const safeFg =
    contrast >= 4.5 && computeRelativeLuminance(candidateFg) < 0.35
      ? candidateFg
      : template.qrFgDefault;
  return {
    qrFg: safeFg,
    qrBg: "#FFFFFF",
    accent: candidateAccent,
  };
}
