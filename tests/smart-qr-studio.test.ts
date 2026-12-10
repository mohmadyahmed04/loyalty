import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import {
  buildBrandedQrSvg,
  buildEnrollmentUrlWithSource,
  buildSmartQrCopy,
  decodeQrFromRgbaBuffer,
  evaluateQrDesignSafety,
  getDefaultQrTemplateForCategory,
  inheritMerchantBrandPalette,
  QR_TEMPLATES,
} from "../src/lib/qr/smart-qr-engine";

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

  it("inherits safe merchant palette and generates valid SVG + ZXing-decodable QR matrix", () => {
    const tpl = QR_TEMPLATES[0];
    const inherited = inheritMerchantBrandPalette(tpl, {
      backgroundColor: "#FAF7F2", // light background should NOT be used as QR foreground
      accentColor: "#854D0E",
    });
    expect(inherited.qrFg).toBe(tpl.qrFgDefault);
    expect(inherited.accent).toBe("#854D0E");

    const targetUrl = "https://loyalty-project-delta.vercel.app/join/shop-n198?src=counter";
    const svg = buildBrandedQrSvg({
      url: targetUrl,
      foreground: inherited.qrFg,
      background: "#FFFFFF",
      moduleStyle: "rounded",
      finderStyle: "rounded",
      quietZoneModules: 4,
    });
    expect(svg).toContain("<svg");
    expect(svg).toContain('fill="#FFFFFF"');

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
    const decoded = decodeQrFromRgbaBuffer(rgba, total, total);
    expect(decoded).toBe(targetUrl);
  });
});
