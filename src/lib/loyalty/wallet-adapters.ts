import type { CardDesignConfig, LoyaltyOfferConfig, WalletChannel } from "./types";

/**
 * Clean architectural interface for card distribution channels (Section 21).
 * V1 implements WEB exclusively while preserving clean adapter boundaries for
 * APPLE_WALLET and GOOGLE_WALLET without coupling the loyalty transaction ledger.
 */
export interface PassAccountSnapshot {
  loyaltyAccountId: string;
  organizationId: string;
  organizationName: string;
  logoUrl: string | null;
  customerFirstName: string;
  cardCode: string;
  qrPayload: string;
  currentStamps: number;
  requiredStamps: number;
  availableRewardsCount: number;
  designConfig: CardDesignConfig;
  offerConfig: Pick<
    LoyaltyOfferConfig,
    "programName" | "offerTitle" | "rewardTitle" | "rewardDescription" | "termsAndConditions"
  >;
}

export interface WebPassPayload {
  channel: "WEB";
  title: string;
  subtitle: string;
  progressLabel: string;
  progressRatio: number;
  qrPayload: string;
  cardCode: string;
  design: CardDesignConfig;
  supportedFeatures: {
    customGradient: boolean;
    customBackgroundImage: boolean;
    customFontFamily: boolean;
    customStampIcon: boolean;
  };
}

/**
 * Future Apple Wallet pass representation intentionally strips unsupported Web Card properties
 * (e.g., arbitrary Google web fonts and CSS gradients) into Apple PKPass-safe fields.
 */
export interface AppleWalletPassDraftPayload {
  channel: "APPLE_WALLET";
  passTypeIdentifierPlaceholder: string;
  organizationName: string;
  description: string;
  serialNumber: string;
  backgroundColor: string;
  foregroundColor: string;
  labelColor: string;
  barcodeMessage: string;
  auxiliaryFields: Array<{ key: string; label: string; value: string }>;
}

export interface GoogleWalletPassDraftPayload {
  channel: "GOOGLE_WALLET";
  issuerIdPlaceholder: string;
  classId: string;
  objectId: string;
  programName: string;
  hexBackgroundColor: string;
  barcodeValue: string;
  loyaltyPointsLabel: string;
  loyaltyPointsValue: string;
}

export interface CardChannelRenderAdapter<TPayload> {
  readonly channel: WalletChannel;
  readonly isEnabledInMvp: boolean;
  buildPayload(snapshot: PassAccountSnapshot): TPayload;
}

export const WebPassRenderAdapter: CardChannelRenderAdapter<WebPassPayload> = {
  channel: "WEB",
  isEnabledInMvp: true,
  buildPayload(snapshot) {
    const ratio = Math.min(1, Math.max(0, snapshot.currentStamps / Math.max(1, snapshot.requiredStamps)));
    return {
      channel: "WEB",
      title: snapshot.designConfig.businessName || snapshot.organizationName,
      subtitle: snapshot.designConfig.cardTitle || snapshot.offerConfig.programName,
      progressLabel: `${snapshot.currentStamps} / ${snapshot.requiredStamps}`,
      progressRatio: ratio,
      qrPayload: snapshot.qrPayload,
      cardCode: snapshot.cardCode,
      design: snapshot.designConfig,
      supportedFeatures: {
        customGradient: true,
        customBackgroundImage: true,
        customFontFamily: true,
        customStampIcon: true,
      },
    };
  },
};

export const AppleWalletStubAdapter: CardChannelRenderAdapter<AppleWalletPassDraftPayload> = {
  channel: "APPLE_WALLET",
  isEnabledInMvp: false,
  buildPayload(snapshot) {
    return {
      channel: "APPLE_WALLET",
      passTypeIdentifierPlaceholder: "pass.com.loyaltystudio.merchant",
      organizationName: snapshot.organizationName,
      description: snapshot.offerConfig.programName,
      serialNumber: snapshot.loyaltyAccountId,
      backgroundColor: snapshot.designConfig.backgroundColor,
      foregroundColor: snapshot.designConfig.primaryTextColor,
      labelColor: snapshot.designConfig.secondaryTextColor,
      barcodeMessage: snapshot.qrPayload,
      auxiliaryFields: [
        {
          key: "stamps",
          label: "Stamps",
          value: `${snapshot.currentStamps} / ${snapshot.requiredStamps}`,
        },
        {
          key: "rewards",
          label: "Rewards",
          value: String(snapshot.availableRewardsCount),
        },
      ],
    };
  },
};

export const GoogleWalletStubAdapter: CardChannelRenderAdapter<GoogleWalletPassDraftPayload> = {
  channel: "GOOGLE_WALLET",
  isEnabledInMvp: false,
  buildPayload(snapshot) {
    return {
      channel: "GOOGLE_WALLET",
      issuerIdPlaceholder: "GOOGLE_WALLET_ISSUER_ID",
      classId: `loyalty_${snapshot.organizationId}`,
      objectId: `account_${snapshot.loyaltyAccountId}`,
      programName: snapshot.offerConfig.programName,
      hexBackgroundColor: snapshot.designConfig.backgroundColor,
      barcodeValue: snapshot.qrPayload,
      loyaltyPointsLabel: "Stamps",
      loyaltyPointsValue: `${snapshot.currentStamps} / ${snapshot.requiredStamps}`,
    };
  },
};
