/**
 * Centralized Arabic & English localization helpers for loyalty rewards,
 * program statuses, subscription statuses, and ledger entries.
 *
 * Intentionally dependency-free so client & server components can import it
 * without pulling heavy QR/ZXing/Zod libraries into unrelated bundles.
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

  // Fixed EGP discounts: "fixed_discount 50", "discount 50 egp", "خصم 50 جنيه"
  const fixedMatch =
    raw.match(/(?:fixed_discount|discount|خصم)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:egp|ج\.م|جنيه|le)\b/i) ||
    (lower.startsWith("fixed_discount") ? raw.match(/(\d+(?:\.\d+)?)/) : null);
  if (fixedMatch && !raw.includes("%")) {
    const amt = fixedMatch[1];
    return locale === "ar" ? `خصم ${amt} ج.م` : `${amt} EGP discount`;
  }

  // Percentage discounts: "discount %15", "discount 15%", "percentage_discount 15", "15% off", "خصم %15"
  const pctMatch =
    raw.match(/(?:percentage_discount|discount|خصم)\s*[:\-]?\s*%\s*(\d+(?:\.\d+)?)/i) ||
    raw.match(/(?:percentage_discount|discount|خصم)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*%/i) ||
    (lower.includes("percentage_discount") ? raw.match(/(\d+(?:\.\d+)?)/) : null) ||
    raw.match(/^%?\s*(\d+(?:\.\d+)?)\s*%\s*(?:discount|off|خصم)?$/i) ||
    raw.match(/^(\d+(?:\.\d+)?)\s*%\s+off$/i);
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
  if (lower === "bogo" || lower === "buy_one_get_one") {
    return locale === "ar" ? "اشترِ واحد واحصل على الثاني مجاناً" : "Buy 1 Get 1 Free";
  }

  // Fix reversed Arabic percentage like "%15" -> "15%"
  return raw.replace(/%(\d+(?:\.\d+)?)/g, "$1%");
}

export function formatLocalizedProgramStatus(status: string, locale: "ar" | "en"): string {
  if (locale !== "ar") return status;
  switch (status) {
    case "PUBLISHED":
      return "منشور";
    case "DRAFT":
      return "مسودة";
    case "PAUSED":
      return "متوقف مؤقتاً";
    case "ARCHIVED":
      return "مؤرشف";
    default:
      return status;
  }
}

export function formatLocalizedSubscriptionStatus(status: string, locale: "ar" | "en"): string {
  if (locale !== "ar") return status;
  switch (status) {
    case "ACTIVE":
      return "نشط";
    case "TRIAL":
      return "تجريبي";
    case "EXPIRED":
      return "منتهي";
    case "SUSPENDED":
      return "معلق";
    case "UNPAID":
      return "بانتظار التفعيل";
    case "PENDING_VERIFICATION":
      return "قيد المراجعة";
    case "CORRECTION_REQUIRED":
      return "يتطلب تعديل";
    case "CANCELLED":
      return "ملغي";
    default:
      return status;
  }
}

export function formatLocalizedRewardStatus(status: string, locale: "ar" | "en"): string {
  if (locale !== "ar") return status;
  switch (status) {
    case "AVAILABLE":
      return "جاهزة للاستبدال";
    case "REDEEMED":
      return "تم الاستبدال";
    case "EXPIRED":
      return "منتهية";
    case "VOIDED":
      return "ملغاة";
    default:
      return status;
  }
}

export function formatLocalizedCustomerStatus(status: string, locale: "ar" | "en"): string {
  if (locale !== "ar") return status;
  switch (status) {
    case "ACTIVE":
      return "نشط";
    case "ANONYMIZED":
      return "مجهول الهوية";
    case "SUSPENDED":
      return "موقوف";
    default:
      return status;
  }
}

export function formatLocalizedLedgerEntryType(
  entryType: string,
  locale: "ar" | "en",
  isPoints = false,
): string {
  if (locale !== "ar") {
    switch (entryType) {
      case "WELCOME_STAMP":
        return "Welcome stamp";
      case "VISIT_STAMP":
        return isPoints ? "Points earned" : "Qualifying visit";
      case "CYCLE_RESET":
        return "Stamp cycle completed";
      case "REWARD_ISSUED":
        return "Reward unlocked";
      case "REWARD_REDEEMED":
        return "Reward redeemed";
      case "ADJUSTMENT":
        return "Balance adjustment";
      default:
        return entryType;
    }
  }
  switch (entryType) {
    case "WELCOME_STAMP":
      return "ختم ترحيبي";
    case "VISIT_STAMP":
      return isPoints ? "إضافة نقاط" : "زيارة مؤهلة";
    case "CYCLE_RESET":
      return "اكتمال دورة الأختام";
    case "REWARD_ISSUED":
      return "فتح مكافأة جديدة";
    case "REWARD_REDEEMED":
      return "استبدال مكافأة";
    case "ADJUSTMENT":
      return "تعديل رصيد";
    default:
      return entryType;
  }
}
