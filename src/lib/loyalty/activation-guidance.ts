import type { BusinessCategory } from "./types";

export type BusinessSubCategory =
  | "coffee_shop"
  | "restaurant"
  | "bakery"
  | "barbershop"
  | "beauty_salon"
  | "car_wash"
  | "clothing_store"
  | "shoe_store"
  | "perfume_store"
  | "gym"
  | "retail_store"
  | "other";

export interface BusinessActivationGuidance {
  key: BusinessSubCategory;
  dbCategory: BusinessCategory;
  labelEn: string;
  labelAr: string;
  recommendedTemplateSlug: string;
  recommendedStamps: number;
  expectedVisitCycleDays: number;
  rewardExampleEn: string;
  rewardExampleAr: string;
  programNameEn: string;
  programNameAr: string;
  cashierScriptEn: string;
  cashierScriptAr: string;
  customerEnrollTipEn: string;
  customerEnrollTipAr: string;
}

export const BUSINESS_ACTIVATION_GUIDANCE: Record<
  BusinessSubCategory,
  BusinessActivationGuidance
> = {
  coffee_shop: {
    key: "coffee_shop",
    dbCategory: "coffee_shop",
    labelEn: "Café / Coffee Shop",
    labelAr: "مقهى / كافيه",
    recommendedTemplateSlug: "minimal-coffee",
    recommendedStamps: 6,
    expectedVisitCycleDays: 4,
    rewardExampleEn: "Free Specialty Coffee or Signature Drink",
    rewardExampleAr: "مشروب مجاني من اختيارك",
    programNameEn: "Daily Brew Club",
    programNameAr: "نادي القهوة اليومي",
    cashierScriptEn:
      "Ask at payment: 'Are you on our loyalty card?' Scan their personal QR in 2 seconds before handing the receipt.",
    cashierScriptAr:
      "اسأل العميل عند الدفع: 'معاك كارت الولاء بتاعنا؟' وامسح رمز الـ QR الخاص به في ثانيتين قبل تسليم الفاتورة.",
    customerEnrollTipEn:
      "Place the Program QR stand right next to the espresso machine / POS where customers wait 30 seconds.",
    customerEnrollTipAr:
      "ضع ستاند رمز QR التسجيل بجانب الكاشير أو ماكينة القهوة حيث ينتظر العميل لحظات.",
  },
  restaurant: {
    key: "restaurant",
    dbCategory: "restaurant",
    labelEn: "Restaurant",
    labelAr: "مطعم",
    recommendedTemplateSlug: "modern-bistro",
    recommendedStamps: 5,
    expectedVisitCycleDays: 14,
    rewardExampleEn: "Free Signature Main Dish or Dessert",
    rewardExampleAr: "وجبة رئيسية أو حلو مجاني",
    programNameEn: "Table Rewards",
    programNameAr: "مكافآت المائدة",
    cashierScriptEn:
      "Remind guests when presenting the bill: 'Scan to collect today's visit stamp toward a free meal!'",
    cashierScriptAr:
      "ذكّر الضيف عند تقديم الفاتورة: 'امسح الكود لتسجيل زيارة اليوم واقترب من وجبتك المجانية!'",
    customerEnrollTipEn:
      "Print the Program QR on table tents or bill folders so guests enroll while waiting for their order.",
    customerEnrollTipAr:
      "ضع رمز QR التسجيل على الطاولات أو حافظة الفاتورة ليسجّل الضيوف أثناء انتظار الطلب.",
  },
  bakery: {
    key: "bakery",
    dbCategory: "bakery",
    labelEn: "Bakery & Pastry",
    labelAr: "مخبز وحلويات",
    recommendedTemplateSlug: "artisan-bakery",
    recommendedStamps: 6,
    expectedVisitCycleDays: 5,
    rewardExampleEn: "Free Pastry Box or Artisanal Loaf",
    rewardExampleAr: "علبة مخبوزات أو كرواسون مجاني",
    programNameEn: "Warm Oven Club",
    programNameAr: "نادي الفرن الدافئ",
    cashierScriptEn:
      "While packing the box, say: 'Show me your Recall card QR so I add today's stamp!'",
    cashierScriptAr:
      "أثناء تجهيز الطلب، قل للعميل: 'ورّيني كارت الولاء أضيف لك ختم النهارده!'",
    customerEnrollTipEn:
      "Display the Program QR on the glass pastry counter at eye level.",
    customerEnrollTipAr:
      "ثبّت رمز QR التسجيل على واجهة عرض المخبوزات في مستوى النظر.",
  },
  barbershop: {
    key: "barbershop",
    dbCategory: "barbershop",
    labelEn: "Barbershop",
    labelAr: "صالون حلاقة",
    recommendedTemplateSlug: "classic-barber",
    recommendedStamps: 5,
    expectedVisitCycleDays: 21,
    rewardExampleEn: "Free Haircut or Beard Trim",
    rewardExampleAr: "حلاقة شعر أو ذقن مجانية",
    programNameEn: "Gentlemen's Club",
    programNameAr: "نادي السادة",
    cashierScriptEn:
      "Right after finishing the cut at the mirror, scan the client's card before checkout.",
    cashierScriptAr:
      "بعد الانتهاء مباشرة وأمام المرآة، امسح كارت العميل قبل المغادرة.",
    customerEnrollTipEn:
      "Place a small QR sticker on each station mirror so clients scan while seated.",
    customerEnrollTipAr:
      "ضع ملصق QR صغير على مرآة كل كرسي ليسجّل العميل بسهولة أثناء الجلوس.",
  },
  beauty_salon: {
    key: "beauty_salon",
    dbCategory: "beauty_salon",
    labelEn: "Beauty Salon & Spa",
    labelAr: "مركز تجميل وسبا",
    recommendedTemplateSlug: "velvet-beauty",
    recommendedStamps: 5,
    expectedVisitCycleDays: 28,
    rewardExampleEn: "Free Blow-dry or Express Facial",
    rewardExampleAr: "جلسة عناية أو سيشوار مجاني",
    programNameEn: "Glow Loyalty",
    programNameAr: "نادي الإشراقة",
    cashierScriptEn:
      "At reception checkout, confirm the client's next appointment and scan her Recall card.",
    cashierScriptAr:
      "عند الاستقبال وقت الدفع، امسح كارت العميلة وسجّل زيارتها قبل حجز الموعد القادم.",
    customerEnrollTipEn:
      "Place the Program QR at the reception desk and waiting lounge.",
    customerEnrollTipAr:
      "ضع رمز QR التسجيل على مكتب الاستقبال وفي صالة الانتظار.",
  },
  car_wash: {
    key: "car_wash",
    dbCategory: "car_wash",
    labelEn: "Car Wash & Detailing",
    labelAr: "مغسلة سيارات",
    recommendedTemplateSlug: "turbo-car-wash",
    recommendedStamps: 5,
    expectedVisitCycleDays: 14,
    rewardExampleEn: "Free Exterior & Interior Wash",
    rewardExampleAr: "غسلة خارجية وداخلية مجانية",
    programNameEn: "Shine Pass",
    programNameAr: "بطاقة اللمعان",
    cashierScriptEn:
      "When handing back the car keys, scan the driver's QR card to confirm the wash.",
    cashierScriptAr:
      "عند تسليم مفاتيح السيارة للعميل، امسح كارت الولاء لتأكيد الغسلة.",
    customerEnrollTipEn:
      "Keep the Program QR laminated at the driver waiting area & payment booth.",
    customerEnrollTipAr:
      "احتفظ بنسخة مغلفة من رمز QR التسجيل في استراحة السائقين وشباك الدفع.",
  },
  clothing_store: {
    key: "clothing_store",
    dbCategory: "retail_store",
    labelEn: "Clothing Store",
    labelAr: "متجر ملابس",
    recommendedTemplateSlug: "urban-retail",
    recommendedStamps: 4,
    expectedVisitCycleDays: 30,
    rewardExampleEn: "200 EGP Off Next Outfit or Free Accessory",
    rewardExampleAr: "خصم ٢٠٠ جنيه على القطعة القادمة",
    programNameEn: "Style Club",
    programNameAr: "نادي الأناقة",
    cashierScriptEn:
      "At the fitting room or POS, invite shoppers to join for 4-visit wardrobe rewards.",
    cashierScriptAr:
      "عند الكاشير، ادعُ العميل للتسجيل ليحصل على مكافأة بعد ٤ زيارات شراء.",
    customerEnrollTipEn:
      "Place the Program QR on the checkout counter and inside fitting rooms.",
    customerEnrollTipAr:
      "ضع رمز QR التسجيل على طاولة الكاشير وداخل غرف القياس.",
  },
  shoe_store: {
    key: "shoe_store",
    dbCategory: "retail_store",
    labelEn: "Shoe Store",
    labelAr: "متجر أحذية",
    recommendedTemplateSlug: "urban-retail",
    recommendedStamps: 4,
    expectedVisitCycleDays: 45,
    rewardExampleEn: "Free Shoe Care Kit or 15% Off Next Pair",
    rewardExampleAr: "طقم عناية بالأحذية مجاني أو خصم ١٥٪",
    programNameEn: "Step Rewards",
    programNameAr: "مكافآت الخطوة",
    cashierScriptEn:
      "When boxing the shoes, scan the customer's card so they earn toward their next pair.",
    cashierScriptAr:
      "أثناء تغليف الحذاء، امسح كارت العميل ليبدأ تجميع أختام الزوج القادم.",
    customerEnrollTipEn:
      "Show the Program QR right beside the mirror & seating bench.",
    customerEnrollTipAr:
      "اعرض رمز QR التسجيل بجانب مقعد التجربة والمرآة.",
  },
  perfume_store: {
    key: "perfume_store",
    dbCategory: "retail_store",
    labelEn: "Perfume & Oud Store",
    labelAr: "متجر عطور وعود",
    recommendedTemplateSlug: "velvet-beauty",
    recommendedStamps: 4,
    expectedVisitCycleDays: 35,
    rewardExampleEn: "Free 15ml Travel Atomizer or Pocket Oud",
    rewardExampleAr: "عبوة عطر جيب ١٥ مل مجانية",
    programNameEn: "Scent Collector",
    programNameAr: "نادي جامعي العطور",
    cashierScriptEn:
      "Invite fragrance buyers to save their card while wrapping their bottle.",
    cashierScriptAr:
      "ادعُ المشتري لحفظ كارت الولاء أثناء تغليف الزجاجة.",
    customerEnrollTipEn:
      "Place an elegant gold-accented QR stand on the fragrance testing bar.",
    customerEnrollTipAr:
      "ضع ستاند أنيق لرمز QR التسجيل على طاولة تجربة العطور.",
  },
  gym: {
    key: "gym",
    dbCategory: "gym",
    labelEn: "Gym & Fitness",
    labelAr: "نادي رياضي",
    recommendedTemplateSlug: "iron-gym",
    recommendedStamps: 10,
    expectedVisitCycleDays: 3,
    rewardExampleEn: "Free Protein Shake or Personal Training Session",
    rewardExampleAr: "مشروب بروتين أو حصة تدريب مجانية",
    programNameEn: "Check-In Streak",
    programNameAr: "نادي الالتزام الرياضي",
    cashierScriptEn: "Scan members at the front desk turnstile on every workout.",
    cashierScriptAr: "امسح كارت المشترك عند مكتب الاستقبال في كل تمرين.",
    customerEnrollTipEn: "Display the Program QR at the reception check-in desk.",
    customerEnrollTipAr: "اعرض رمز QR التسجيل على مكتب استقبال النادي.",
  },
  retail_store: {
    key: "retail_store",
    dbCategory: "retail_store",
    labelEn: "Retail Store",
    labelAr: "متجر تجزئة",
    recommendedTemplateSlug: "urban-retail",
    recommendedStamps: 5,
    expectedVisitCycleDays: 21,
    rewardExampleEn: "Free Gift Item or Store Credit Voucher",
    rewardExampleAr: "هدية مجانية أو قسيمة خصم",
    programNameEn: "VIP Shopper",
    programNameAr: "نادي المتسوق المميز",
    cashierScriptEn: "Scan every customer's Recall QR before finalizing the bag.",
    cashierScriptAr: "امسح رمز QR العميل عند الكاشير قبل تسليم المشتريات.",
    customerEnrollTipEn: "Keep the Program QR clearly visible next to the POS.",
    customerEnrollTipAr: "ضع رمز QR التسجيل بوضوح بجانب نقطة البيع.",
  },
  other: {
    key: "other",
    dbCategory: "other",
    labelEn: "Other Business",
    labelAr: "نشاط تجاري آخر",
    recommendedTemplateSlug: "minimal-coffee",
    recommendedStamps: 6,
    expectedVisitCycleDays: 14,
    rewardExampleEn: "Free Service or Complimentary Item",
    rewardExampleAr: "خدمة أو منتج مجاني",
    programNameEn: "Loyalty Club",
    programNameAr: "نادي الولاء",
    cashierScriptEn: "Ask every returning customer for their Recall QR at checkout.",
    cashierScriptAr: "اطلب رمز QR الخاص بالعميل عند كل زيارة لتسجيل الختم.",
    customerEnrollTipEn: "Place the Program QR at your main payment counter.",
    customerEnrollTipAr: "ضع رمز QR التسجيل على طاولة الدفع الرئيسية.",
  },
};

export function resolveGuidanceForCategory(
  category: string | null | undefined,
): BusinessActivationGuidance {
  if (category && category in BUSINESS_ACTIVATION_GUIDANCE) {
    return BUSINESS_ACTIVATION_GUIDANCE[category as BusinessSubCategory];
  }
  return BUSINESS_ACTIVATION_GUIDANCE.other;
}
