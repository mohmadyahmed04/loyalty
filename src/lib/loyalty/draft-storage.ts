import type {
  BusinessCategory,
  PointsEarningMode,
  ProgramType,
  StampIconKey,
} from "@/lib/loyalty/types";

export const PUBLIC_CARD_DRAFT_STORAGE_KEY = "recall_public_card_draft_v1";

export interface PublicCardDraft {
  templateSlug: string;
  businessName: string;
  category: BusinessCategory;
  programType: ProgramType;
  pointsEarningMode: PointsEarningMode;
  pointsPerUnit: number;
  egpPerPoint: number;
  logoDataUrl: string | null;
  backgroundStart: string;
  backgroundEnd: string;
  primaryColor: string;
  accentColor: string;
  textColor: string;
  stampIcon: StampIconKey;
  rewardTitle: string;
  requiredVisits: number;
  updatedAt: string;
}

export function savePublicCardDraft(draft: PublicCardDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PUBLIC_CARD_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore quota/storage errors
  }
}

export function loadPublicCardDraft(): PublicCardDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PUBLIC_CARD_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PublicCardDraft>;
    if (!parsed || typeof parsed.businessName !== "string") return null;
    const programType: ProgramType = parsed.programType === "POINTS" ? "POINTS" : "VISITS";
    const maxRequired = programType === "POINTS" ? 100000 : 30;
    return {
      templateSlug: parsed.templateSlug || "minimal-coffee",
      businessName: parsed.businessName,
      category: parsed.category || "coffee_shop",
      programType,
      pointsEarningMode:
        parsed.pointsEarningMode === "FIXED_PER_VISIT" ? "FIXED_PER_VISIT" : "PER_PURCHASE",
      pointsPerUnit: Math.max(1, Number(parsed.pointsPerUnit || 1)),
      egpPerPoint: Math.max(1, Number(parsed.egpPerPoint || 10)),
      logoDataUrl: typeof parsed.logoDataUrl === "string" ? parsed.logoDataUrl : null,
      backgroundStart: parsed.backgroundStart || "#FAF7F2",
      backgroundEnd: parsed.backgroundEnd || "#EFE7DA",
      primaryColor: parsed.primaryColor || "#854D0E",
      accentColor: parsed.accentColor || "#854D0E",
      textColor: parsed.textColor || "#1C1917",
      stampIcon: parsed.stampIcon || "coffee",
      rewardTitle: parsed.rewardTitle || "مشروب مجاني",
      requiredVisits: Math.min(maxRequired, Math.max(2, Number(parsed.requiredVisits || 8))),
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearPublicCardDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PUBLIC_CARD_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
