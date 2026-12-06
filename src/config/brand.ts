export const BRAND_CONFIG = {
  productName: "Loyalty Studio",
  productNameAr: "استوديو الولاء",
  shortName: "LS",
  tagline: "Design your card, choose your reward, and turn first-time visitors into loyal customers.",
  taglineAr: "صمّم بطاقتك، اختر مكافأتك، وحوّل الزائر لأول مرة إلى عميل دائم.",
  supportEmail: "support@loyaltystudio.app",
  defaultLocale: "en" as const,
  supportedLocales: ["en", "ar"] as const,
  trialDays: 14,
  defaultCountryCallingCode: "EG" as const,
  plans: [
    {
      code: "starter_trial",
      name: "14-Day Free Trial",
      nameAr: "تجربة مجانية ١٤ يوماً",
      priceEgp: 0,
      priceUsd: 0,
      maxBranches: 1,
      features: [
        "Full Loyalty Card Studio",
        "14 days free access",
        "Unlimited customer enrollments",
        "Staff QR scanner & ledger",
      ],
      featuresAr: [
        "استوديو تصميم البطاقات الكامل",
        "١٤ يوماً تجربة مجانية",
        "تسجيل عملاء غير محدود",
        "ماسح QR للموظفين وسجل معاملات آمن",
      ],
    },
    {
      code: "growth_monthly",
      name: "Growth Plan",
      nameAr: "باقة النمو",
      priceEgp: 490,
      priceUsd: 19,
      maxBranches: 5,
      features: [
        "Everything in Trial",
        "Multiple active loyalty cards",
        "Up to 5 branches & unlimited staff",
        "Customer CSV exports & analytics",
      ],
      featuresAr: [
        "كل مزايا التجربة المجانية",
        "بطاقات ولاء متعددة",
        "حتى ٥ فروع وموظفين غير محدودين",
        "تصدير بيانات العملاء وتحليلات متقدمة",
      ],
    },
  ],
  futureBillingProviders: ["PAYMOB", "INSTAPAY", "MANUAL"] as const,
} as const;

export type BrandConfig = typeof BRAND_CONFIG;
export type AppLocale = (typeof BRAND_CONFIG.supportedLocales)[number];
