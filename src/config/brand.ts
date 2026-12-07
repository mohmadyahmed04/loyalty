export const BRAND_CONFIG = {
  productName: "RECALL",
  productNameAr: "ريكول (RECALL)",
  shortName: "RC",
  tagline: "Design your card, choose your reward, and turn first-time visitors into loyal customers.",
  taglineAr: "صمّم بطاقتك، اختر مكافأتك، وحوّل الزائر لأول مرة إلى عميل دائم.",
  supportEmail: "support@recall.loyalty.app",
  defaultLocale: "en" as const,
  supportedLocales: ["en", "ar"] as const,
  trialDays: 0,
  defaultCountryCallingCode: "EG" as const,
  plans: [
    {
      code: "starter",
      name: "Starter",
      nameAr: "الباقة الأساسية (Starter)",
      priceEgp: 300,
      priceUsd: 0,
      billingPeriodMonths: 1,
      maxLoyaltyPrograms: 1,
      maxBranches: 1,
      features: [
        "1 active loyalty program",
        "Multiple individual customer memberships",
        "Custom loyalty card branding & logo",
        "Visit-based loyalty system",
        "Program QR code & permanent customer card",
        "Customer management & CSV exports",
        "Real-time database analytics",
      ],
      featuresAr: [
        "برنامج ولاء نشط واحد كحد أقصى",
        "عدد غير محدود من عضويات العملاء الفردية",
        "تصميم مخصص لهوية بطاقة الولاء والشعار",
        "نظام أختام ومكافآت حسب كل زيارة",
        "رمز QR للبرنامج وبطاقة دائمة لكل عميل",
        "إدارة العملاء وتصدير البيانات",
        "تحليلات فعلية مباشرة من قاعدة البيانات",
      ],
    },
  ],
  futureBillingProviders: ["INSTAPAY", "PAYMOB", "MANUAL"] as const,
} as const;

export type BrandConfig = typeof BRAND_CONFIG;
export type AppLocale = (typeof BRAND_CONFIG.supportedLocales)[number];
