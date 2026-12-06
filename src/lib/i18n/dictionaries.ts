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
      getStarted: "Create Your Loyalty Card",
      dashboard: "Dashboard",
      scanner: "Scanner",
      admin: "Admin",
      signOut: "Sign out",
    },
    hero: {
      eyebrow: "Self-service digital stamp cards for local businesses",
      headline: "Create your own loyalty card in minutes.",
      subtitle:
        "Design your card, choose your reward, and turn first-time visitors into loyal customers.",
      ctaPrimary: "Create Your Loyalty Card",
      ctaSecondary: "Explore Templates",
    },
    common: {
      save: "Save",
      saving: "Saving...",
      saved: "Saved",
      publish: "Publish",
      preview: "Preview",
      cancel: "Cancel",
      back: "Back",
      next: "Continue",
      copyLink: "Copy link",
      copied: "Copied",
      downloadPng: "Download PNG",
      downloadSvg: "Download SVG",
      loading: "Loading...",
      stamps: "Stamps",
      rewardReady: "Reward Ready",
      redeem: "Redeem Reward",
      redeemed: "Redeemed",
      visits: "Visits",
      language: "العربية",
    },
    dashboardNav: {
      overview: "Overview",
      myCards: "My Cards",
      cardStudio: "Card Studio",
      customers: "Customers",
      visits: "Visits",
      rewards: "Rewards",
      scanner: "Scanner",
      staff: "Staff",
      settings: "Settings",
      subscription: "Subscription",
    },
  },
  ar: {
    nav: {
      templates: "القوالب",
      pricing: "الأسعار",
      login: "تسجيل الدخول",
      getStarted: "أنشئ بطاقة ولاءك",
      dashboard: "لوحة التحكم",
      scanner: "الماسح الضوئي",
      admin: "الإدارة",
      signOut: "تسجيل الخروج",
    },
    hero: {
      eyebrow: "منصة ذاتية الخدمة لإنشاء بطاقات الولاء الرقمية",
      headline: "أنشئ بطاقة ولاء لمتجرك في دقائق.",
      subtitle:
        "صمّم بطاقتك، اختر مكافأتك، وحوّل زوارك لأول مرة إلى عملاء دائمين.",
      ctaPrimary: "أنشئ بطاقة ولاءك",
      ctaSecondary: "تصفح القوالب",
    },
    common: {
      save: "حفظ",
      saving: "جاري الحفظ...",
      saved: "تم الحفظ",
      publish: "نشر البطاقة",
      preview: "معاينة",
      cancel: "إلغاء",
      back: "رجوع",
      next: "متابعة",
      copyLink: "نسخ الرابط",
      copied: "تم النسخ",
      downloadPng: "تحميل PNG",
      downloadSvg: "تحميل SVG",
      loading: "جاري التحميل...",
      stamps: "الأختام",
      rewardReady: "المكافأة جاهزة",
      redeem: "استبدال المكافأة",
      redeemed: "تم الاستبدال",
      visits: "الزيارات",
      language: "English",
    },
    dashboardNav: {
      overview: "نظرة عامة",
      myCards: "بطاقاتي",
      cardStudio: "استوديو البطاقة",
      customers: "العملاء",
      visits: "الزيارات",
      rewards: "المكافآت",
      scanner: "الماسح",
      staff: "الموظفون",
      settings: "الإعدادات",
      subscription: "الاشتراك",
    },
  },
};
