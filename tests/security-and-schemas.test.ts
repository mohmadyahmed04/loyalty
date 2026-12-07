import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { normalizePhoneNumber } from "@/lib/security/phone";
import {
  buildSignedQrToken,
  issueNewCardCredentials,
  sha256Hex,
  verifySignedQrToken,
} from "@/lib/security/tokens";
import { buildCsvDocument, escapeCsvCell } from "@/lib/security/csv";
import {
  buildHumanReadableOfferSummary,
  businessIdentitySchema,
  cardDesignConfigSchema,
  loyaltyOfferConfigSchema,
} from "@/lib/loyalty/schemas";
import { SYSTEM_CARD_TEMPLATES } from "@/lib/loyalty/templates";
import {
  AppleWalletStubAdapter,
  GoogleWalletStubAdapter,
  WebPassRenderAdapter,
} from "@/lib/loyalty/wallet-adapters";

describe("Phone normalization (E.164 + Egyptian & international formats)", () => {
  it("normalizes Egyptian local mobile formats to +20 E.164", () => {
    const res1 = normalizePhoneNumber("01012345678", "EG");
    expect(res1.valid).toBe(true);
    expect(res1.e164).toBe("+201012345678");
    expect(res1.masked).toMatch(/^\+201\*+678$/);

    const res2 = normalizePhoneNumber("0020 11 2345 6789", "EG");
    expect(res2.valid).toBe(true);
    expect(res2.e164).toBe("+201123456789");
  });

  it("normalizes international E.164 numbers", () => {
    const uk = normalizePhoneNumber("+44 7911 123456", "EG");
    expect(uk.valid).toBe(true);
    expect(uk.e164).toBe("+447911123456");

    const sa = normalizePhoneNumber("+966 50 123 4567", "EG");
    expect(sa.valid).toBe(true);
    expect(sa.e164).toBe("+966501234567");
  });

  it("rejects invalid phone inputs", () => {
    expect(normalizePhoneNumber("12345", "EG").valid).toBe(false);
    expect(normalizePhoneNumber("not-a-phone", "EG").valid).toBe(false);
  });
});

describe("Card security credentials and QR HMAC verification", () => {
  it("separates customer access tokens from QR scan tokens and verifies signatures", () => {
    const creds = issueNewCardCredentials();
    expect(creds.rawAccessToken).not.toEqual(creds.qrToken);
    expect(creds.accessTokenDigest).toBe(sha256Hex(creds.rawAccessToken));
    expect(creds.scanTokenDigest).toBe(sha256Hex(creds.qrToken));
    expect(creds.accessTokenDigest).not.toEqual(creds.scanTokenDigest);

    const verified = verifySignedQrToken(creds.qrToken);
    expect(verified.valid).toBe(true);
    expect(verified.cardCode).toBe(creds.cardCode);

    const rebuilt = buildSignedQrToken(creds.cardCode);
    expect(rebuilt).toBe(creds.qrToken);
  });

  it("rejects tampered QR payloads", () => {
    const creds = issueNewCardCredentials();
    const tampered = creds.qrToken.slice(0, -1) + (creds.qrToken.endsWith("A") ? "B" : "A");
    expect(verifySignedQrToken(tampered).valid).toBe(false);
    expect(verifySignedQrToken("ls1.FAKE.sig").valid).toBe(false);
  });
});

describe("CSV export formula injection protection", () => {
  it("neutralizes dangerous leading spreadsheet formula prefixes", () => {
    expect(escapeCsvCell("=cmd|' /C calc'!A0")).toBe("'=cmd|' /C calc'!A0");
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCell("-1+1")).toBe("'-1+1");
    expect(escapeCsvCell("@HYPERLINK()")).toBe("'@HYPERLINK()");
    const doc = buildCsvDocument(["Name", "Formula"], [["Alice", "=1+1"]]);
    expect(doc).toContain("Alice,'=1+1");
  });
});

describe("System card templates, schemas, and future Wallet adapters", () => {
  it("validates all 13 seeded system templates against Zod schemas", () => {
    expect(SYSTEM_CARD_TEMPLATES.length).toBeGreaterThanOrEqual(12);
    for (const tpl of SYSTEM_CARD_TEMPLATES) {
      expect(cardDesignConfigSchema.safeParse(tpl.defaultDesignConfig).success).toBe(true);
      expect(loyaltyOfferConfigSchema.safeParse(tpl.defaultOfferConfig).success).toBe(true);
    }
  });

  it("accepts internal /api/assets URLs and safe https URLs while rejecting unsafe URLs", () => {
    const baseDesign = SYSTEM_CARD_TEMPLATES[0].defaultDesignConfig;
    const relativeAsset = "/api/assets/pending-550e8400-e29b-41d4-a716-446655440000/logo-1733597000000-abcdef123456.png";
    const relativeBg = "/api/assets/550e8400-e29b-41d4-a716-446655440000/bg-1733597000000-abcdef123456.webp";

    const parsedDesign = cardDesignConfigSchema.safeParse({
      ...baseDesign,
      logoUrl: relativeAsset,
      backgroundImageUrl: relativeBg,
    });
    expect(parsedDesign.success).toBe(true);
    if (parsedDesign.success) {
      expect(parsedDesign.data.logoUrl).toBe(relativeAsset);
      expect(parsedDesign.data.backgroundImageUrl).toBe(relativeBg);
    }

    const blankDesign = cardDesignConfigSchema.safeParse({
      ...baseDesign,
      logoUrl: "   ",
      backgroundImageUrl: "",
    });
    expect(blankDesign.success).toBe(true);
    if (blankDesign.success) {
      expect(blankDesign.data.logoUrl).toBeNull();
      expect(blankDesign.data.backgroundImageUrl).toBeNull();
    }

    for (const badUrl of [
      "//evil.example/logo.png",
      "javascript:alert(1)",
      "not-a-url",
      "https://example.com/logo.png)",
    ]) {
      expect(
        cardDesignConfigSchema.safeParse({ ...baseDesign, logoUrl: badUrl }).success,
      ).toBe(false);
      expect(
        businessIdentitySchema.safeParse({
          name: "Mood Coffee",
          category: "coffee_shop",
          logoUrl: badUrl,
        }).success,
      ).toBe(false);
    }

    const parsedBiz = businessIdentitySchema.safeParse({
      name: "Mood Coffee",
      category: "coffee_shop",
      logoUrl: relativeAsset,
    });
    expect(parsedBiz.success).toBe(true);
    if (parsedBiz.success) {
      expect(parsedBiz.data.logoUrl).toBe(relativeAsset);
    }

    const parsedBizDefault = businessIdentitySchema.safeParse({
      name: "Mood Coffee",
      category: "coffee_shop",
    });
    expect(parsedBizDefault.success).toBe(true);
    if (parsedBizDefault.success) {
      expect(parsedBizDefault.data.logoUrl).toBeNull();
    }
  });

  it("generates human-readable offer summaries in EN and AR", () => {
    const en = buildHumanReadableOfferSummary(
      {
        requiredVisits: 8,
        stampsPerVisit: 1,
        rewardTitle: "a free coffee",
        minimumPurchaseAmount: null,
        welcomeStamp: false,
      },
      "en",
    );
    expect(en).toBe("Collect 8 stamps and receive a free coffee.");

    const ar = buildHumanReadableOfferSummary(
      {
        requiredVisits: 8,
        stampsPerVisit: 1,
        rewardTitle: "قهوة مجانية",
        minimumPurchaseAmount: null,
        welcomeStamp: false,
      },
      "ar",
    );
    expect(ar).toContain("8");
    expect(ar).toContain("قهوة مجانية");
  });

  it("isolates WEB vs APPLE_WALLET vs GOOGLE_WALLET adapters cleanly", () => {
    const tpl = SYSTEM_CARD_TEMPLATES[0];
    const snapshot = {
      loyaltyAccountId: "acc-1",
      organizationId: "org-1",
      organizationName: "Mood Coffee",
      logoUrl: null,
      customerFirstName: "Sara",
      cardCode: "LS-1234",
      qrPayload: "ls1.LS-1234.sig",
      currentStamps: 3,
      requiredStamps: 8,
      availableRewardsCount: 0,
      designConfig: tpl.defaultDesignConfig,
      offerConfig: tpl.defaultOfferConfig,
    };

    expect(WebPassRenderAdapter.isEnabledInMvp).toBe(true);
    expect(AppleWalletStubAdapter.isEnabledInMvp).toBe(false);
    expect(GoogleWalletStubAdapter.isEnabledInMvp).toBe(false);

    const webPass = WebPassRenderAdapter.buildPayload(snapshot);
    expect(webPass.progressLabel).toBe("3 / 8");

    const appleStub = AppleWalletStubAdapter.buildPayload(snapshot);
    expect(appleStub.serialNumber).toBe("acc-1");

    const googleStub = GoogleWalletStubAdapter.buildPayload(snapshot);
    expect(googleStub.objectId).toBe("account_acc-1");
  });
});
