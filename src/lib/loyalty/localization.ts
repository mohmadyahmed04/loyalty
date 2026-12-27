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
    return locale === "ar" ? "هديتك المجانية" : "your free reward";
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
      return "شغّال";
    case "DRAFT":
      return "لسه ما اشتغلش";
    case "PAUSED":
      return "واقف دلوقتي";
    case "ARCHIVED":
      return "مؤرشف";
    default:
      return status;
  }
}

export function formatLocalizedSubscriptionStatus(status: string, locale: "ar" | "en"): string {
  if (locale !== "ar") {
    switch (status) {
      case "PENDING_PAYMENT":
        return "Payment Under Review";
      case "PENDING_ACTIVATION":
        return "Pending Activation";
      case "PENDING_VERIFICATION":
        return "Under Review";
      default:
        return status;
    }
  }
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
    case "PENDING_PAYMENT":
      return "بانتظار مراجعة الدفع";
    case "PENDING_ACTIVATION":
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

export function formatLocalizedPaymentStatus(status: string, locale: "ar" | "en"): string {
  switch (status) {
    case "UNPAID":
    case "AWAITING_PAYMENT":
      return locale === "ar" ? "في انتظار الدفع" : "Awaiting payment";
    case "SUBMITTED":
    case "PENDING_VERIFICATION":
    case "PENDING_PAYMENT":
      return locale === "ar" ? "قيد المراجعة" : "Under review";
    case "APPROVED":
      return locale === "ar" ? "تمت الموافقة" : "Approved";
    case "REJECTED":
      return locale === "ar" ? "مرفوض" : "Rejected";
    case "CORRECTION_REQUIRED":
      return locale === "ar" ? "مطلوب تعديل الإيصال" : "Correction required";
    default:
      return locale === "ar" ? "قيد المتابعة" : "Pending";
  }
}

export function formatLocalizedSubscriptionEvent(eventType: string, locale: "ar" | "en"): string {
  switch (eventType) {
    case "INITIAL_ACTIVATION":
    case "ACTIVATED":
      return locale === "ar" ? "تفعيل الاشتراك الأول" : "Initial activation";
    case "RENEWAL_APPROVED":
    case "RENEWED":
    case "EXTENDED":
      return locale === "ar" ? "تجديد الاشتراك" : "Subscription renewed";
    case "EARLY_RENEWAL":
      return locale === "ar" ? "تجديد مبكر" : "Early renewal";
    case "EXPIRED":
    case "SUBSCRIPTION_EXPIRED":
      return locale === "ar" ? "انتهاء فترة الاشتراك" : "Subscription expired";
    case "SUSPENDED":
    case "SUBSCRIPTION_SUSPENDED":
      return locale === "ar" ? "تعليق الاشتراك" : "Subscription suspended";
    case "PLAN_CHANGE_SCHEDULED":
      return locale === "ar" ? "جدولة تغيير الباقة" : "Plan change scheduled";
    case "PLAN_CHANGED":
      return locale === "ar" ? "تغيير الباقة" : "Plan changed";
    case "PAYMENT_REJECTED":
      return locale === "ar" ? "رفض طلب دفع" : "Payment rejected";
    default:
      return locale === "ar" ? "تحديث حالة الاشتراك" : "Subscription updated";
  }
}

export function formatGoalGradientMessage(params: {
  current: number;
  required: number;
  availableRewardsCount: number;
  programType?: "VISITS" | "POINTS";
  rewardTitle?: string | null;
  locale: "ar" | "en";
}): string {
  const { current, required, availableRewardsCount, programType = "VISITS", rewardTitle, locale } = params;
  const remaining = Math.max(0, required - current);
  const localizedReward = rewardTitle?.trim()
    ? formatLocalizedRewardText(rewardTitle, locale)
    : null;

  if (availableRewardsCount > 0 || remaining === 0) {
    return locale === "ar"
      ? "مبروك! هديتك بقت جاهزة 🎁"
      : "Congrats! Your reward is ready 🎁";
  }

  if (programType === "POINTS") {
    return locale === "ar"
      ? localizedReward
        ? `فاضلك ${remaining} نقطة وتاخد ${localizedReward}!`
        : `فاضلك ${remaining} نقطة وتاخد هديتك!`
      : `${remaining} points left to get your reward!`;
  }

  if (remaining === 1) {
    return locale === "ar"
      ? localizedReward
        ? `فاضلك زيارة واحدة وتاخد ${localizedReward}!`
        : "فاضلك زيارة واحدة وتاخد هديتك!"
      : "1 visit left to get your reward!";
  }
  if (remaining === 2) {
    return locale === "ar"
      ? localizedReward
        ? `فاضلك زيارتين وتاخد ${localizedReward}!`
        : "فاضلك زيارتين وتاخد هديتك!"
      : "2 visits left to get your reward!";
  }
  return locale === "ar"
    ? localizedReward
      ? `فاضلك ${remaining} زيارات وتاخد ${localizedReward}!`
      : `فاضلك ${remaining} زيارات وتاخد هديتك!`
    : `${remaining} visits left to get your reward!`;
}

export function formatLocalizedRewardStatus(status: string, locale: "ar" | "en"): string {
  if (locale !== "ar") return status;
  switch (status) {
    case "AVAILABLE":
      return "جاهزة";
    case "REDEEMED":
      return "اتاخدت";
    case "EXPIRED":
      return "انتهت";
    case "VOIDED":
      return "ملغية";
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
      return "زيارة ترحيبية";
    case "VISIT_STAMP":
      return isPoints ? "نقاط اتحسبت" : "زيارة اتحسبت";
    case "CYCLE_RESET":
      return "كارت جديد بدأ";
    case "REWARD_ISSUED":
      return "هدية بقت جاهزة";
    case "REWARD_REDEEMED":
      return "هدية اتاخدت";
    case "ADJUSTMENT":
      return "تعديل رصيد";
    default:
      return entryType;
  }
}
