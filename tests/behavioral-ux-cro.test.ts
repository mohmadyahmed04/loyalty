import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  formatGoalGradientMessage,
  formatLocalizedPaymentStatus,
  formatLocalizedSubscriptionEvent,
  formatLocalizedSubscriptionStatus,
} from "../src/lib/loyalty/localization";
import {
  buildMerchantCardCssVars,
  getAccessibleOnColor,
  MERCHANT_CARD_THEME_PRESETS,
  resolveBrandInvitationTheme,
} from "../src/lib/loyalty/brand-themes";
import { BUSINESS_CATEGORIES } from "../src/lib/loyalty/types";

describe("Recall Behavioral UX, Attention Engineering & CRO Regression Suite", () => {
  it("formats payment statuses, subscription statuses, and subscription events without raw DB enums", () => {
    expect(formatLocalizedPaymentStatus("AWAITING_PAYMENT", "ar")).toBe("في انتظار الدفع");
    expect(formatLocalizedPaymentStatus("PENDING_VERIFICATION", "ar")).toBe("قيد المراجعة");
    expect(formatLocalizedPaymentStatus("APPROVED", "ar")).toBe("تمت الموافقة");
    expect(formatLocalizedPaymentStatus("REJECTED", "ar")).toBe("مرفوض");

    expect(formatLocalizedSubscriptionStatus("PENDING_PAYMENT", "ar")).toBe(
      "بانتظار مراجعة الدفع",
    );
    expect(formatLocalizedSubscriptionEvent("INITIAL_ACTIVATION", "ar")).toBe(
      "تفعيل الاشتراك الأول",
    );
    expect(formatLocalizedSubscriptionEvent("RENEWAL_APPROVED", "ar")).toBe(
      "تجديد الاشتراك",
    );
  });

  it("produces accurate Arabic and English Goal Gradient progress messages for Visits and Points", () => {
    expect(
      formatGoalGradientMessage({
        current: 5,
        required: 6,
        availableRewardsCount: 0,
        programType: "VISITS",
        locale: "ar",
      }),
    ).toBe("فاضلك زيارة واحدة وتاخد هديتك!");

    expect(
      formatGoalGradientMessage({
        current: 4,
        required: 6,
        availableRewardsCount: 0,
        programType: "VISITS",
        locale: "ar",
      }),
    ).toBe("فاضلك زيارتين وتاخد هديتك!");

    expect(
      formatGoalGradientMessage({
        current: 50,
        required: 100,
        availableRewardsCount: 0,
        programType: "POINTS",
        locale: "ar",
      }),
    ).toBe("فاضلك 50 نقطة وتاخد هديتك!");

    expect(
      formatGoalGradientMessage({
        current: 1,
        required: 6,
        availableRewardsCount: 1,
        programType: "VISITS",
        locale: "ar",
      }),
    ).toBe("مبروك! هديتك بقت جاهزة 🎁");
  });

  it("adapts customer invitation branding across all business categories with accessible button contrast", () => {
    for (const category of BUSINESS_CATEGORIES) {
      const theme = resolveBrandInvitationTheme(
        category,
        { accentColor: "#E4AD45", backgroundColor: "#FAF7F2" },
        "ar",
      );
      expect(theme.accentColor).toBe("#E4AD45");
      expect(theme.accentForeground).toBe("#142431");
      expect(theme.eyebrow.length).toBeGreaterThan(3);
      expect(theme.ctaLabel.length).toBeGreaterThan(3);
    }
    expect(getAccessibleOnColor("#123E5C")).toBe("#FFFFFF");
    expect(getAccessibleOnColor("#E4AD45")).toBe("#142431");

    expect(MERCHANT_CARD_THEME_PRESETS).toHaveLength(8);
    for (const preset of MERCHANT_CARD_THEME_PRESETS) {
      const vars = buildMerchantCardCssVars(preset);
      expect(vars["--merchant-background"]).toBe(preset.backgroundColor);
      expect(vars["--merchant-accent"]).toBe(preset.accentColor);
      expect(vars["--merchant-text"]).toBe(preset.primaryTextColor);
    }
  });

  it("ensures zero raw enums, zero draft plan leaks, and proper preview/points support in UI components", () => {
    const scannerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/scanner/staff-scanner-client.tsx"),
      "utf8",
    );
    expect(scannerSrc).not.toContain("{item.entry_type}");
    expect(scannerSrc).toContain("formatLocalizedLedgerEntryType");
    expect(scannerSrc).toContain("expectedPointsPreview");

    const subSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/merchant/merchant-subscription-client.tsx"),
      "utf8",
    );
    expect(subSrc).not.toContain("{r.status}");
    expect(subSrc).not.toContain("{h.event_type}");
    expect(subSrc).toContain("formatLocalizedPaymentStatus");
    expect(subSrc).toContain("formatLocalizedSubscriptionEvent");

    const pricingSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/pricing/page.tsx"),
      "utf8",
    );
    expect(pricingSrc).not.toContain("Growth (500 EGP — Draft)");
    expect(pricingSrc).not.toContain("Partner (900 EGP — Draft)");
    expect(pricingSrc).toContain("hasGrowthPublished");

    const cardPreviewSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/loyalty/loyalty-card-preview.tsx"),
      "utf8",
    );
    expect(cardPreviewSrc).toContain("isPreview");
    expect(cardPreviewSrc).toContain('programType === "POINTS"');
  });
});
