import type { AppLocale } from "@/config/brand";

export interface Dictionary {
  nav: {
    templates: string;
    pricing: string;
    login: string;
    getStarted: string;
    dashboard: string;
    scanner: string;
    admin: string;
    signOut: string;
  };
  hero: {
    eyebrow: string;
    headline: string;
    subtitle: string;
    ctaPrimary: string;
    ctaSecondary: string;
  };
  common: {
    save: string;
    saving: string;
    saved: string;
    publish: string;
    preview: string;
    cancel: string;
    back: string;
    next: string;
    copyLink: string;
    copied: string;
    downloadPng: string;
    downloadSvg: string;
    loading: string;
    stamps: string;
    rewardReady: string;
    redeem: string;
    redeemed: string;
    visits: string;
    language: string;
  };
  dashboardNav: {
    overview: string;
    myCards: string;
    cardStudio: string;
    customers: string;
    visits: string;
    rewards: string;
    scanner: string;
    staff: string;
    settings: string;
    subscription: string;
  };
}

export const DICTIONARIES: Record<AppLocale, Dictionary> = {
  en: {
    nav: {
      templates: "Templates",
      pricing: "Pricing",
      login: "Sign in",
      getStarted: "Create Your Program",
      dashboard: "Home",
      scanner: "Scan Code",
      admin: "Admin",
      signOut: "Sign out",
    },
    hero: {
      eyebrow: "Less Setup. More Value.",
      headline: "Give every customer a reason to come back.",
      subtitle:
        "Launch a simple rewards program in minutes — every visit brings your customer closer to their reward.",
      ctaPrimary: "Create Your Program",
      ctaSecondary: "Explore Templates",
    },
    common: {
      save: "Save",
      saving: "Saving...",
      saved: "Saved",
      publish: "Activate Program",
      preview: "Preview",
      cancel: "Cancel",
      back: "Back",
      next: "Continue",
      copyLink: "Copy link",
      copied: "Copied",
      downloadPng: "Download PNG",
      downloadSvg: "Download SVG",
      loading: "Getting your card ready...",
      stamps: "Visits",
      rewardReady: "Reward Ready",
      redeem: "Claim Reward",
      redeemed: "Claimed",
      visits: "Visits",
      language: "العربية",
    },
    dashboardNav: {
      overview: "Home",
      myCards: "My Program",
      cardStudio: "Card Design",
      customers: "Customers",
      visits: "Visit History",
      rewards: "Rewards",
      scanner: "Scan Code",
      staff: "Cashiers",
      settings: "Settings",
      subscription: "Subscription",
    },
  },
  ar: {
    nav: {
      templates: "أفكار جاهزة",
      pricing: "الأسعار",
      login: "دخول",
      getStarted: "اعمل برنامجك",
      dashboard: "الرئيسية",
      scanner: "امسح الكود",
      admin: "الإدارة",
      signOut: "خروج",
    },
    hero: {
      eyebrow: "إعداد أقل. قيمة أكبر.",
      headline: "خلّي زباينك يرجعولك.",
      subtitle:
        "اعمل برنامج مكافآت بسيط، وخلي كل زيارة تقرّب زبونك من هديته.",
      ctaPrimary: "اعمل برنامجك",
      ctaSecondary: "شوف أمثلة جاهزة",
    },
    common: {
      save: "حفظ",
      saving: "بنحفظ...",
      saved: "اتحفظ",
      publish: "شغّل البرنامج",
      preview: "معاينة",
      cancel: "إلغاء",
      back: "رجوع",
      next: "كمّل",
      copyLink: "انسخ اللينك",
      copied: "اتنسخ",
      downloadPng: "نزّل صورة PNG",
      downloadSvg: "نزّل SVG",
      loading: "ثواني وهنجهزلك الكارت...",
      stamps: "زياراتك",
      rewardReady: "هديتك جاهزة",
      redeem: "خد هديتك",
      redeemed: "اتاخدت",
      visits: "الزيارات",
      language: "English",
    },
    dashboardNav: {
      overview: "الرئيسية",
      myCards: "برنامجك",
      cardStudio: "تصميم الكارت",
      customers: "زباينك",
      visits: "سجل الزيارات",
      rewards: "الهدايا",
      scanner: "امسح الكود",
      staff: "الكاشير",
      settings: "الإعدادات",
      subscription: "الاشتراك",
    },
  },
};
