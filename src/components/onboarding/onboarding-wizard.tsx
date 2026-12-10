"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Sparkles, Upload } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  BUSINESS_CATEGORIES,
  type BusinessCategory,
  type CardDesignConfig,
  type CardTemplateDefinition,
  type LoyaltyOfferConfig,
} from "@/lib/loyalty/types";
import { CATEGORY_LABELS, SYSTEM_CARD_TEMPLATES } from "@/lib/loyalty/templates";
import {
  BUSINESS_ACTIVATION_GUIDANCE,
  resolveGuidanceForCategory,
  type BusinessSubCategory,
} from "@/lib/loyalty/activation-guidance";
import { createOrganizationAction, createProgramDraftAction } from "@/actions/merchant";
import { clearPublicCardDraft, loadPublicCardDraft } from "@/lib/loyalty/draft-storage";
import { prepareLogoUploadFile } from "@/lib/loyalty/client-image-upload";
import { TemplateGallery } from "@/components/templates/template-gallery";
import { CardStudio } from "@/components/studio/card-studio";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface OnboardingWizardProps {
  locale: AppLocale;
  initialOrganization: {
    id: string;
    name: string;
    slug: string;
    category: BusinessCategory;
    logoUrl: string | null;
  } | null;
  initialProgram: {
    id: string;
    templateSlug: string | null;
    design: CardDesignConfig;
    offer: LoyaltyOfferConfig;
  } | null;
  preselectedTemplateSlug?: string;
}

export function OnboardingWizard({
  locale,
  initialOrganization,
  initialProgram,
  preselectedTemplateSlug,
}: OnboardingWizardProps) {
  const router = useRouter();
  const isAr = locale === "ar";

  const [step, setStep] = React.useState<1 | 2 | 3>(
    initialProgram ? 3 : initialOrganization ? 2 : 1,
  );
  const [organization, setOrganization] = React.useState(initialOrganization);
  const [program, setProgram] = React.useState(initialProgram);

  // Step 1 state
  const [businessName, setBusinessName] = React.useState("");
  const [category, setCategory] = React.useState<BusinessCategory>("coffee_shop");
  const [address, setAddress] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [preferredLanguage, setPreferredLanguage] = React.useState<"en" | "ar">(locale);
  const [logoUrl, setLogoUrl] = React.useState<string | null>(null);
  const [logoStoragePath, setLogoStoragePath] = React.useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = React.useState(false);

  // Step 2 state
  const [subCategory, setSubCategory] = React.useState<BusinessSubCategory>(
    (initialOrganization?.category as BusinessSubCategory) || "coffee_shop",
  );
  const [selectedSlug, setSelectedSlug] = React.useState<string>(
    preselectedTemplateSlug || SYSTEM_CARD_TEMPLATES[0].slug,
  );
  const activeGuidance = resolveGuidanceForCategory(subCategory);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const importedDraftRef = React.useRef(false);

  React.useEffect(() => {
    if (importedDraftRef.current) return;
    const draft = loadPublicCardDraft();
    if (!draft) return;
    importedDraftRef.current = true;

    if (!organization) {
      queueMicrotask(() => {
        setBusinessName(draft.businessName);
        setCategory(draft.category);
        setSubCategory(draft.category as BusinessSubCategory);
      });
      return;
    }

    if (!program) {
      const tpl =
        SYSTEM_CARD_TEMPLATES.find((t) => t.slug === draft.templateSlug) ??
        SYSTEM_CARD_TEMPLATES[0];
      const importedOffer: LoyaltyOfferConfig = {
        ...tpl.defaultOfferConfig,
        programName: draft.businessName
          ? isAr
            ? `برنامج ولاء ${draft.businessName}`
            : `${draft.businessName} Loyalty`
          : tpl.defaultOfferConfig.programName,
        rewardTitle: draft.rewardTitle || tpl.defaultOfferConfig.rewardTitle,
        programType: draft.programType,
        pointsEarningMode: draft.pointsEarningMode,
        pointsPerUnit: draft.pointsPerUnit,
        egpPerPoint: draft.egpPerPoint,
        requiredVisits: draft.requiredVisits,
      };

      queueMicrotask(() => {
        setSubmitting(true);
        createProgramDraftAction({
          templateSlug: tpl.slug,
          offerConfig: importedOffer,
        })
          .then((res) => {
            if (res.ok) {
              clearPublicCardDraft();
              setProgram({
                id: res.programId,
                templateSlug: tpl.slug,
                design: {
                  ...tpl.defaultDesignConfig,
                  businessName: draft.businessName || organization.name,
                  backgroundColor: draft.backgroundStart,
                  gradientColor: draft.backgroundEnd,
                  accentColor: draft.accentColor,
                  primaryTextColor: draft.textColor,
                  stampIcon: draft.stampIcon,
                  logoUrl: organization.logoUrl ?? tpl.defaultDesignConfig.logoUrl,
                },
                offer: importedOffer,
              });
              setStep(3);
            }
          })
          .finally(() => setSubmitting(false));
      });
    }
  }, [organization, program, isAr]);

  const wizardSteps = isAr
    ? [
        { num: 1, label: "هوية النشاط" },
        { num: 2, label: "اختر القالب" },
        { num: 3, label: "صمّم البطاقة" },
        { num: 4, label: "أنشئ العرض" },
        { num: 5, label: "معاينة ونشر" },
      ]
    : [
        { num: 1, label: "Business Identity" },
        { num: 2, label: "Choose Template" },
        { num: 3, label: "Design Card" },
        { num: 4, label: "Create Offer" },
        { num: 5, label: "Preview & Publish" },
      ];

  async function handleLogoUpload(file: File) {
    setUploadingLogo(true);
    setError(null);
    try {
      const optimized = await prepareLogoUploadFile(file);
      const fd = new FormData();
      fd.append("file", optimized);
      fd.append("kind", "logo");
      const res = await fetch("/api/upload/logo", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Logo upload failed");
        return;
      }
      setLogoUrl(data.url);
      setLogoStoragePath(data.storagePath);
    } catch {
      setError("Failed to upload logo");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleStep1Submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await createOrganizationAction({
      name: businessName,
      category,
      address,
      phone,
      preferredLanguage,
      logoUrl,
      logoStoragePath,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setOrganization({
      id: res.organizationId,
      name: businessName.trim(),
      slug: res.slug,
      category,
      logoUrl,
    });
    setStep(2);
    router.refresh();
  }

  async function handleSelectTemplate(tpl: CardTemplateDefinition) {
    if (!organization) return;
    setSelectedSlug(tpl.slug);
    setSubmitting(true);
    setError(null);

    const res = await createProgramDraftAction({
      templateSlug: tpl.slug,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setProgram({
      id: res.programId,
      templateSlug: tpl.slug,
      design: {
        ...tpl.defaultDesignConfig,
        businessName: organization.name,
        logoUrl: organization.logoUrl ?? tpl.defaultDesignConfig.logoUrl,
      },
      offer: tpl.defaultOfferConfig,
    });
    setStep(3);
  }

  async function handleUseRecommendedSetup() {
    if (!organization) return;
    const tpl =
      SYSTEM_CARD_TEMPLATES.find((t) => t.slug === activeGuidance.recommendedTemplateSlug) ??
      SYSTEM_CARD_TEMPLATES[0];
    const recommendedOffer: LoyaltyOfferConfig = {
      ...tpl.defaultOfferConfig,
      programName: isAr ? activeGuidance.programNameAr : activeGuidance.programNameEn,
      rewardTitle: isAr ? activeGuidance.rewardExampleAr : activeGuidance.rewardExampleEn,
      requiredVisits: activeGuidance.recommendedStamps,
    };

    setSelectedSlug(tpl.slug);
    setSubmitting(true);
    setError(null);

    const res = await createProgramDraftAction({
      templateSlug: tpl.slug,
      offerConfig: recommendedOffer,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setProgram({
      id: res.programId,
      templateSlug: tpl.slug,
      design: {
        ...tpl.defaultDesignConfig,
        businessName: organization.name,
        logoUrl: organization.logoUrl ?? tpl.defaultDesignConfig.logoUrl,
      },
      offer: recommendedOffer,
    });
    setStep(3);
  }

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      {/* Guided 5-Step Progress Bar */}
      <div className="border-b border-zinc-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 overflow-x-auto">
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Sparkles className="h-4 w-4 text-indigo-300" />
            </div>
            <span className="text-sm font-bold text-slate-900 hidden sm:inline">
              {isAr ? "إعداد بطاقة الولاء" : "Loyalty Setup"}
            </span>
          </div>

          <ol className="flex items-center gap-2 sm:gap-4">
            {wizardSteps.map((s) => {
              const completed = step > s.num || (step === 3 && s.num <= 2);
              const active = step === s.num || (step === 3 && s.num >= 3);
              return (
                <li key={s.num} className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold",
                      completed
                        ? "bg-emerald-600 text-white"
                        : active
                          ? "bg-indigo-600 text-white"
                          : "bg-zinc-200 text-slate-600",
                    )}
                  >
                    {completed ? <Check className="h-3.5 w-3.5" /> : s.num}
                  </span>
                  <span
                    className={cn(
                      "text-xs font-medium",
                      active ? "text-slate-900" : "text-slate-500",
                    )}
                  >
                    {s.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* Step 1: Business Identity */}
      {step === 1 && (
        <div className="mx-auto max-w-xl px-4 py-10 sm:py-14">
          <Card className="p-6 sm:p-8">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {isAr ? "١. عرّف بهوية نشاطك التجاري" : "1. Tell us about your business"}
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              {isAr
                ? "ستظهر هذه البيانات تلقائياً في قوالب بطاقاتك وصفحة تسجيل العملاء."
                : "We'll pre-brand your card templates and public customer signup page with these details."}
            </p>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleStep1Submit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="bizName">{isAr ? "اسم النشاط التجاري" : "Business Name"}</Label>
                <Input
                  id="bizName"
                  required
                  minLength={2}
                  placeholder={isAr ? "مثال: قهوة مود" : "e.g. Mood Coffee"}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="bizCat">{isAr ? "تصنيف النشاط" : "Business Category"}</Label>
                  <select
                    id="bizCat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as BusinessCategory)}
                    className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-slate-900"
                  >
                    {BUSINESS_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat][locale]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bizLang">{isAr ? "اللغة المفضلة" : "Preferred Language"}</Label>
                  <select
                    id="bizLang"
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as "en" | "ar")}
                    className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-slate-900"
                  >
                    <option value="en">English (LTR)</option>
                    <option value="ar">العربية (RTL)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>{isAr ? "شعار النشاط (اختياري)" : "Business Logo (optional)"}</Label>
                <div className="flex items-center gap-3">
                  {logoUrl && (
                    <img
                      src={logoUrl}
                      alt="Business logo"
                      className="h-12 w-12 rounded-xl border border-zinc-200 object-cover"
                    />
                  )}
                  <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-3 text-xs font-medium text-slate-700 hover:bg-zinc-100">
                    <Upload className="h-4 w-4" />
                    <span>
                      {uploadingLogo
                        ? isAr
                          ? "جاري رفع الشعار..."
                          : "Uploading logo..."
                        : isAr
                          ? "اختر صورة الشعار (PNG, JPG, WebP, SVG)"
                          : "Upload logo (PNG, JPG, WebP, SVG)"}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      disabled={uploadingLogo}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleLogoUpload(file);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bizPhone">{isAr ? "رقم الهاتف" : "Business Phone"}</Label>
                <Input
                  id="bizPhone"
                  type="tel"
                  placeholder="+20 100 123 4567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bizAddress">{isAr ? "العنوان" : "Business Address"}</Label>
                <Input
                  id="bizAddress"
                  placeholder={isAr ? "المعادي، القاهرة" : "12 Nile Corniche, Cairo"}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                disabled={submitting || uploadingLogo}
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isAr ? "حفظ والمتابعة لاختيار القالب" : "Continue to Choose a Template"}
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* Step 2: Choose a Template */}
      {step === 2 && organization && (
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {isAr ? "٢. اختر قالب بطاقة الولاء" : "2. Choose your loyalty card template"}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {isAr
                  ? "كل قالب قابل للتخصيص بالكامل في الخطوة التالية."
                  : "Pick any design below—you can customize colors, icons, typography, and rewards next."}
              </p>
            </div>
            {submitting && (
              <div className="inline-flex items-center gap-2 text-xs font-medium text-indigo-600">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{isAr ? "جاري تجهيز الاستوديو..." : "Opening Card Studio..."}</span>
              </div>
            )}
          </div>

          {error && (
            <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Contextual Recommended Setup Banner */}
          <Card className="mb-8 border-[#123E5C]/20 bg-gradient-to-r from-[#123E5C]/5 via-white to-[#E4AD45]/10 p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#123E5C] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    {isAr ? "إعداد مقترح لنشاطك" : "Recommended Starting Setup"}
                  </span>
                  <span className="text-xs font-medium text-slate-600">
                    {isAr ? activeGuidance.labelAr : activeGuidance.labelEn}
                  </span>
                </div>
                <p className="text-sm font-bold text-[#142431]">
                  {isAr
                    ? `${activeGuidance.recommendedStamps} زيارات ← ${activeGuidance.rewardExampleAr}`
                    : `${activeGuidance.recommendedStamps} Visits → ${activeGuidance.rewardExampleEn}`}
                </p>
                <p className="text-xs text-slate-600">
                  {isAr
                    ? `جميع التوصيات قابلة للتعديل بالكامل في الخطوة التالية. دورة الزيارة المتوقعة: ~${activeGuidance.expectedVisitCycleDays} يوم.`
                    : `Fully editable in the next step. Expected repeat visit cycle: ~${activeGuidance.expectedVisitCycleDays} days.`}
                </p>

                {organization.category === "retail_store" && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(["clothing_store", "shoe_store", "perfume_store", "retail_store"] as BusinessSubCategory[]).map(
                      (sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => setSubCategory(sub)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                            subCategory === sub
                              ? "border-[#123E5C] bg-[#123E5C] text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                          )}
                        >
                          {isAr
                            ? BUSINESS_ACTIVATION_GUIDANCE[sub].labelAr
                            : BUSINESS_ACTIVATION_GUIDANCE[sub].labelEn}
                        </button>
                      ),
                    )}
                  </div>
                )}
              </div>

              <Button
                type="button"
                variant="primary"
                disabled={submitting}
                onClick={() => void handleUseRecommendedSetup()}
                className="shrink-0"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {isAr ? "ابدأ بالإعداد المقترح" : "Start with Recommended Setup"}
                </span>
              </Button>
            </div>
          </Card>

          <TemplateGallery
            locale={locale}
            mode="select"
            selectedSlug={selectedSlug}
            defaultCategory={organization.category}
            onSelect={handleSelectTemplate}
          />
        </div>
      )}

      {/* Steps 3, 4, 5: Card Studio (Design + Offer + Preview & Publish) */}
      {step === 3 && organization && program && (
        <CardStudio
          locale={locale}
          programId={program.id}
          organization={{
            id: organization.id,
            name: organization.name,
            slug: organization.slug,
            logoUrl: organization.logoUrl,
          }}
          templateSlug={program.templateSlug}
          initialStatus="DRAFT"
          initialPublicSlug={null}
          activeVersionRulesHash={null}
          activeVersionRulesFingerprint={null}
          initialDesign={program.design}
          initialOffer={program.offer}
          isOnboardingFlow
        />
      )}
    </div>
  );
}
