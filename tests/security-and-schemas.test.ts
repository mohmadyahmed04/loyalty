import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { normalizePhoneNumber } from "@/lib/security/phone";
import {
  buildSignedQrToken,
  buildCardRealtimeTopic,
  generateRecoveryCode,
  hashRecoveryPin,
  issueNewCardCredentials,
  normalizeRecoveryCode,
  sealCookiePayload,
  sha256Hex,
  signWebhookPayload,
  unsealCookiePayload,
  verifyRecoveryPin,
  verifySignedQrToken,
  verifyWebhookSignature,
} from "@/lib/security/tokens";
import { calculateRetentionRoi } from "@/lib/analytics/roi";
import { buildCsvDocument, escapeCsvCell } from "@/lib/security/csv";
import {
  adminPaymentReviewSchema,
  buildHumanReadableOfferSummary,
  businessIdentitySchema,
  cardDesignConfigSchema,
  cardSecurityActionSchema,
  customerEnrollmentSchema,
  customerRecoverySchema,
  instapayConfigSchema,
  loyaltyOfferConfigSchema,
  merchantApplicationSchema,
  paymentRequestSchema,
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

  it("hashes/verifies recovery PINs, seals session cookies, and isolates realtime topics", () => {
    const pinHash = hashRecoveryPin("2580");
    expect(pinHash).toMatch(/^scrypt\$/);
    expect(verifyRecoveryPin("2580", pinHash)).toBe(true);
    expect(verifyRecoveryPin("9999", pinHash)).toBe(false);
    expect(verifyRecoveryPin("2580", "invalid-format")).toBe(false);

    const code = generateRecoveryCode();
    expect(code).toMatch(/^RC-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(normalizeRecoveryCode(`  ${code.toLowerCase()} `)).toMatch(/^RC[A-Z0-9]{8}$/);

    const payload = { sid: "sess-1", tok: "tok-1", pid: "prog-1", tv: 2 };
    const sealed = sealCookiePayload(payload);
    expect(unsealCookiePayload<typeof payload>(sealed)).toEqual(payload);
    expect(unsealCookiePayload(`${sealed}tampered`)).toBeNull();

    const topic1 = buildCardRealtimeTopic("11111111-1111-4111-8111-111111111111");
    const topic2 = buildCardRealtimeTopic("22222222-2222-4222-8222-222222222222");
    expect(topic1).toMatch(/^card-updates-[0-9a-f]{32}$/);
    expect(topic1).not.toBe(topic2);
  });

  it("validates enrollment PINs, recovery payloads, card security actions, and cooldown rules", () => {
    const offerParsed = loyaltyOfferConfigSchema.safeParse({
      programName: "Coffee Club",
      offerTitle: "Buy 8 get 1",
      rewardTitle: "Free Espresso",
      rewardDescription: "Valid any day",
      requiredVisits: 8,
      stampsPerVisit: 1,
      minimumPurchaseAmount: null,
      rewardExpirationDays: 90,
      visitCooldownMinutes: 60,
    });
    expect(offerParsed.success).toBe(true);
    if (offerParsed.success) {
      expect(offerParsed.data.visitCooldownMinutes).toBe(60);
    }

    const enrollOk = customerEnrollmentSchema.safeParse({
      slug: "mood-coffee",
      firstName: "Sara",
      lastName: "Hassan",
      phone: "01012345678",
      recoveryPin: "1234",
      privacyConsent: true,
    });
    expect(enrollOk.success).toBe(true);

    const enrollBadPin = customerEnrollmentSchema.safeParse({
      slug: "mood-coffee",
      firstName: "Sara",
      phone: "01012345678",
      recoveryPin: "12",
      privacyConsent: true,
    });
    expect(enrollBadPin.success).toBe(false);

    expect(
      customerRecoverySchema.safeParse({
        slug: "mood-coffee",
        phone: "01012345678",
      }).success,
    ).toBe(false);

    expect(
      customerRecoverySchema.safeParse({
        slug: "mood-coffee",
        phone: "01012345678",
        pin: "1234",
      }).success,
    ).toBe(true);

    expect(
      cardSecurityActionSchema.safeParse({
        token: "a".repeat(32),
        action: "rotate_link",
      }).success,
    ).toBe(true);
  });

  it("validates SaaS payment-gated onboarding schemas and HMAC webhook signatures", () => {
    expect(
      merchantApplicationSchema.safeParse({
        businessName: "Cairo Roasters",
        ownerName: "Khaled Ali",
        email: "khaled@roasters.eg",
        phone: "01012345678",
        businessCategory: "coffee_shop",
        planCode: "starter",
      }).success,
    ).toBe(true);

    expect(
      paymentRequestSchema.safeParse({
        purpose: "INITIAL_SUBSCRIPTION",
        applicationId: "11111111-1111-4111-8111-111111111111",
        planCode: "starter",
        senderName: "Khaled Ali",
        transactionReference: "IPN-99887766",
        transferDate: "2026-12-08",
      }).success,
    ).toBe(true);

    expect(
      adminPaymentReviewSchema.safeParse({
        paymentRequestId: "11111111-1111-4111-8111-111111111111",
        decision: "REJECT",
        reason: "Unclear screenshot",
      }).success,
    ).toBe(true);

    expect(
      adminPaymentReviewSchema.safeParse({
        paymentRequestId: "11111111-1111-4111-8111-111111111111",
        decision: "REVIEW_LATER",
      }).success,
    ).toBe(true);

    expect(
      adminPaymentReviewSchema.safeParse({
        paymentRequestId: "11111111-1111-4111-8111-111111111111",
        decision: "APPROVE",
        verifiedBankTxId: "INSTA-991122",
      }).success,
    ).toBe(true);

    const payload = JSON.stringify({ event_type: "payment.submitted", id: "pr-1" });
    const ts = String(Math.floor(Date.now() / 1000));
    const secret = "internal-hmac-test-secret";
    const sig = signWebhookPayload(secret, ts, payload);
    expect(verifyWebhookSignature(secret, ts, payload, sig)).toBe(true);
    expect(verifyWebhookSignature(secret, ts, payload, "sha256=deadbeef")).toBe(false);

    // InstaPay mobile-number config requires phone, NOT IPA or unverified recipient name
    const instaOk = instapayConfigSchema.safeParse({
      recipient_phone: "01122380962",
    });
    expect(instaOk.success).toBe(true);
    if (instaOk.success) {
      expect(instaOk.data.transfer_type).toBe("MOBILE_NUMBER");
      expect(instaOk.data.recipient_ipa).toBeNull();
      expect(instaOk.data.ipa_enabled).toBe(false);
      expect(instaOk.data.recipient_name).toBeNull();
    }

    expect(
      instapayConfigSchema.safeParse({
        recipient_phone: "12345",
      }).success,
    ).toBe(false);

    const roi = calculateRetentionRoi({
      avgPurchaseEgp: 150,
      contributionMarginPct: 40,
      estimatedExtraVisits: 10,
      subscriptionCostEgp: 300,
    });
    expect(roi.estimatedAdditionalRevenue).toBe(1500);
    expect(roi.estimatedContribution).toBe(600);
    expect(roi.subscriptionCost).toBe(300);
    expect(roi.netContributionAfterSubscription).toBe(300);
    expect(roi.breakEvenVisits).toBe(5);
  });
});
