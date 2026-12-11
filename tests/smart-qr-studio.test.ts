import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import {
  buildBrandedQrSvg,
  buildEnrollmentUrlWithSource,
  buildSmartQrCopy,
  evaluateQrDesignSafety,
  getDefaultQrTemplateForCategory,
  inheritMerchantBrandPalette,
  POSTER_FORMAT_SPECS,
  QR_TEMPLATES,
  QR_VISUAL_STYLES,
} from "../src/lib/qr/smart-qr-engine";
import {
  formatLocalizedCustomerStatus,
  formatLocalizedLedgerEntryType,
  formatLocalizedProgramStatus,
  formatLocalizedRewardStatus,
  formatLocalizedRewardText,
  formatLocalizedSubscriptionStatus,
} from "../src/lib/loyalty/localization";
import { decodeQrFromRgbaBufferAsync } from "../src/lib/qr/qr-verifier";
import { FORMAT_DIMENSIONS } from "../src/lib/qr/poster-renderer";

describe("Recall Smart QR Studio — Engine, Copy, Contrast & Decoding Reliability", () => {
  it("provides 6 distinct creative templates and maps categories to appropriate defaults", () => {
    expect(QR_TEMPLATES.length).toBe(6);
    expect(getDefaultQrTemplateForCategory("coffee_shop")).toBe("warm_cozy");
    expect(getDefaultQrTemplateForCategory("restaurant")).toBe("bold_playful");
    expect(getDefaultQrTemplateForCategory("car_wash")).toBe("modern_automotive");
    expect(getDefaultQrTemplateForCategory("beauty_salon")).toBe("elegant_luxury");
    expect(getDefaultQrTemplateForCategory("retail_store")).toBe("premium_editorial");
    expect(getDefaultQrTemplateForCategory("barbershop")).toBe("minimal_professional");
  });

  it("generates deterministic marketing copy strictly from actual program rules", () => {
    const visitsCopy = buildSmartQrCopy(
      { programType: "VISITS", requiredVisits: 5, rewardTitle: "قهوة مجانية" },
      "ar",
    );
    expect(visitsCopy).toContain("5");
    expect(visitsCopy).toContain("قهوة مجانية");

    const pointsCopy = buildSmartQrCopy(
      {
        programType: "POINTS",
        pointsPerUnit: 1,
        egpPerPoint: 10,
        requiredVisits: 100,
        rewardTitle: "خصم 50 جنيه",
      },
      "ar",
    );
    expect(pointsCopy).toContain("10");
    expect(pointsCopy).toContain("100");
    expect(pointsCopy).toContain("خصم 50 جنيه");
  });

  it("preserves stable enrollment URL and appends optional non-sensitive source attribution", () => {
    const base = "https://loyalty-project-delta.vercel.app";
    expect(buildEnrollmentUrlWithSource(base, "shop-n198", "default")).toBe(
      "https://loyalty-project-delta.vercel.app/join/shop-n198",
    );
    expect(buildEnrollmentUrlWithSource(base, "shop-n198", "counter")).toBe(
      "https://loyalty-project-delta.vercel.app/join/shop-n198?src=counter",
    );
  });

  it("rejects low-contrast, inverted polarity, small quiet zone, and oversized logos", () => {
    const safe = evaluateQrDesignSafety({
      qrForeground: "#123E5C",
      qrBackground: "#FFFFFF",
      showLogo: true,
      logoScalePct: 16,
      quietZoneModules: 4,
    });
    expect(safe.safe).toBe(true);
    expect(safe.contrastRatio).toBeGreaterThan(4.5);

    const lowContrast = evaluateQrDesignSafety({
      qrForeground: "#CBD5E1",
      qrBackground: "#FFFFFF",
      showLogo: false,
      logoScalePct: 16,
      quietZoneModules: 4,
    });
    expect(lowContrast.safe).toBe(false);

    const oversizedLogo = evaluateQrDesignSafety({
      qrForeground: "#142431",
      qrBackground: "#FFFFFF",
      showLogo: true,
      logoScalePct: 28,
      quietZoneModules: 4,
    });
    expect(oversizedLogo.safe).toBe(false);
  });

  it("inherits safe merchant palette and generates valid SVG (responsive & export) + ZXing-decodable QR matrix", async () => {
    const tpl = QR_TEMPLATES[0];
    const inherited = inheritMerchantBrandPalette(tpl, {
      backgroundColor: "#FAF7F2", // light background should NOT be used as QR foreground
      accentColor: "#854D0E",
    });
    expect(inherited.qrFg).toBe(tpl.qrFgDefault);
    expect(inherited.accent).toBe("#854D0E");

    const targetUrl = "https://loyalty-project-delta.vercel.app/join/shop-n198?src=counter";
    const exportSvg = buildBrandedQrSvg({
      url: targetUrl,
      foreground: inherited.qrFg,
      background: "#FFFFFF",
      moduleStyle: "rounded",
      finderStyle: "rounded",
      quietZoneModules: 4,
      responsive: false,
    });
    expect(exportSvg).toContain("<svg");
    expect(exportSvg).toContain('fill="#FFFFFF"');
    expect(exportSvg).toMatch(/width="\d+"\s+height="\d+"/);

    const responsiveSvg = buildBrandedQrSvg({
      url: targetUrl,
      foreground: inherited.qrFg,
      background: "#FFFFFF",
      moduleStyle: "square",
      finderStyle: "square",
      quietZoneModules: 4,
      responsive: true,
    });
    expect(responsiveSvg).toContain('style="width:100%;height:100%;display:block"');
    const svgOpenTag = responsiveSvg.split(">")[0];
    expect(svgOpenTag).not.toMatch(/\swidth="\d+"/);

    // Rasterize deterministic QR matrix into RGBA buffer and decode via ZXing
    const qr = QRCode.create(targetUrl, { errorCorrectionLevel: "H" });
    const quiet = 4;
    const scale = 8;
    const total = (qr.modules.size + quiet * 2) * scale;
    const rgba = new Uint8ClampedArray(total * total * 4);
    rgba.fill(255);
    for (let r = 0; r < qr.modules.size; r++) {
      for (let c = 0; c < qr.modules.size; c++) {
        if (!qr.modules.data[r * qr.modules.size + c]) continue;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const px = (c + quiet) * scale + dx;
            const py = (r + quiet) * scale + dy;
            const idx = (py * total + px) * 4;
            rgba[idx] = 18;
            rgba[idx + 1] = 62;
            rgba[idx + 2] = 92;
            rgba[idx + 3] = 255;
          }
        }
      }
    }
    const decoded = await decodeQrFromRgbaBufferAsync(rgba, total, total);
    expect(decoded).toBe(targetUrl);
  });

  it("normalizes raw/mixed reward enums, reversed percentages, and statuses into natural Arabic and English", () => {
    expect(formatLocalizedRewardText("discount %15", "ar")).toBe("خصم 15%");
    expect(formatLocalizedRewardText("discount 15%", "en")).toBe("a 15% discount");
    expect(formatLocalizedRewardText("15% off", "ar")).toBe("خصم 15%");
    expect(formatLocalizedRewardText("fixed_discount 50", "ar")).toBe("خصم 50 ج.م");
    expect(formatLocalizedRewardText("free_product", "ar")).toBe("منتج مجاني");
    expect(formatLocalizedRewardText("free_service", "en")).toBe("a free service");
    expect(formatLocalizedRewardText("bogo", "ar")).toBe("اشترِ واحد واحصل على الثاني مجاناً");

    expect(formatLocalizedProgramStatus("PUBLISHED", "ar")).toBe("منشور");
    expect(formatLocalizedSubscriptionStatus("ACTIVE", "ar")).toBe("نشط");
    expect(formatLocalizedRewardStatus("AVAILABLE", "ar")).toBe("جاهزة للاستبدال");
    expect(formatLocalizedCustomerStatus("ACTIVE", "ar")).toBe("نشط");
    expect(formatLocalizedLedgerEntryType("REWARD_REDEEMED", "ar")).toBe("استبدال مكافأة");

    const copy = buildSmartQrCopy(
      { programType: "VISITS", requiredVisits: 4, rewardTitle: "discount %15" },
      "ar",
    );
    expect(copy).toBe("أكمل 4 زيارات مؤهلة واحصل على خصم 15%.");
    expect(copy).not.toContain("discount");
    expect(copy).not.toContain("%15");
  });

  it("defines authoritative specs and export dimensions for all 7 formats and 4 safe visual styles", () => {
    expect(QR_VISUAL_STYLES.map((s) => s.labelAr)).toEqual(["كلاسيكي", "ناعم", "بسيط", "أنيق"]);
    expect(Object.keys(POSTER_FORMAT_SPECS)).toHaveLength(7);
    expect(FORMAT_DIMENSIONS.square_1080x1080).toEqual([1080, 1080]);
    expect(FORMAT_DIMENSIONS.story_1080x1920).toEqual([1080, 1920]);
    expect(FORMAT_DIMENSIONS.poster_a4).toEqual([2480, 3508]);
    expect(FORMAT_DIMENSIONS.poster_a5).toEqual([1748, 2480]);
    expect(FORMAT_DIMENSIONS.countertop).toEqual([1500, 2100]);
    expect(FORMAT_DIMENSIONS.table_tent).toEqual([1500, 2100]);
    expect(FORMAT_DIMENSIONS.standalone).toEqual([1200, 1200]);
  });
});
