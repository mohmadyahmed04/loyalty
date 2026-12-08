"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import type { BusinessCategory, CardTemplateDefinition } from "@/lib/loyalty/types";
import {
  clearPublicCardDraft,
  loadPublicCardDraft,
  type PublicCardDraft,
} from "@/lib/loyalty/draft-storage";
import { createProgramDraftAction } from "@/actions/merchant";
import { TemplateGallery } from "@/components/templates/template-gallery";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function NewCardClient({
  locale,
  defaultCategory,
}: {
  locale: AppLocale;
  defaultCategory: BusinessCategory;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [creating, setCreating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [savedDraft, setSavedDraft] = React.useState<PublicCardDraft | null>(null);

  React.useEffect(() => {
    const draft = loadPublicCardDraft();
    if (draft) {
      queueMicrotask(() => setSavedDraft(draft));
    }
  }, []);

  async function handleImportDraft() {
    if (!savedDraft) return;
    setCreating(true);
    setError(null);
    const res = await createProgramDraftAction({
      templateSlug: savedDraft.templateSlug || "minimal-coffee",
      designConfig: {
        businessName: savedDraft.businessName,
        logoUrl: null,
        cardTitle: "نادي العملاء الدائمين",
        backgroundColor: savedDraft.backgroundStart,
        gradientEnabled: true,
        gradientColor: savedDraft.backgroundEnd,
        gradientDirection: "to_br",
        backgroundImageUrl: null,
        backgroundOverlayOpacity: 0,
        primaryTextColor: savedDraft.textColor,
        secondaryTextColor: savedDraft.textColor === "#FAFAF9" ? "#A8A29E" : "#64748B",
        accentColor: savedDraft.accentColor,
        stampIcon: savedDraft.stampIcon,
        filledStampStyle: "solid",
        emptyStampStyle: "dashed",
        rewardIcon: "gift",
        cardRadius: "xl",
        cardLayout: "classic_grid",
        fontFamily: "cairo",
        welcomeMessage: "كل زيارة تقرّبك من هديتك.",
        rewardBadgeText: "عميل مميز",
      },
      offerConfig: {
        programName: `${savedDraft.businessName} — نادي الولاء`,
        offerTitle: `اجمع ${savedDraft.requiredVisits} زيارات واحصل على مكافأتك`,
        rewardTitle: savedDraft.rewardTitle,
        rewardDescription: `مكافأة ${savedDraft.rewardTitle} عند إتمام ${savedDraft.requiredVisits} زيارات`,
        requiredVisits: savedDraft.requiredVisits,
        stampsPerVisit: 1,
        minimumPurchaseAmount: null,
        termsAndConditions: "",
        rewardExpirationDays: null,
        welcomeStamp: false,
        visitCooldownMinutes: 0,
      },
    });
    setCreating(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    clearPublicCardDraft();
    router.push(`/merchant/cards/${res.programId}/editor`);
  }

  async function handleSelect(template: CardTemplateDefinition) {
    setCreating(true);
    setError(null);
    const res = await createProgramDraftAction({ templateSlug: template.slug });
    setCreating(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.push(`/merchant/cards/${res.programId}/editor`);
  }

  return (
    <div className="space-y-6">
      {savedDraft && (
        <Card className="p-5 border-indigo-200 bg-indigo-50/70 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-indigo-950 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              <span>
                {isAr
                  ? `لديك تصميم بطاقة محفوظ لـ "${savedDraft.businessName}"!`
                  : `Saved draft found for "${savedDraft.businessName}"!`}
              </span>
            </p>
            <p className="text-xs text-indigo-800">
              {isAr
                ? `المكافأة: ${savedDraft.rewardTitle} (${savedDraft.requiredVisits} زيارات) — يمكنك استيراده مباشرة والتعديل عليه.`
                : `Reward: ${savedDraft.rewardTitle} (${savedDraft.requiredVisits} visits).`}
            </p>
          </div>
          <Button type="button" variant="primary" disabled={creating} onClick={handleImportDraft}>
            {creating && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isAr ? "استيراد تصميمي المحفوظ" : "Import Saved Design"}</span>
          </Button>
        </Card>
      )}

      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "إنشاء بطاقة ولاء جديدة" : "Create a New Loyalty Card"}
          </h1>
          <p className="text-sm text-slate-500">
            {isAr
              ? "اختر قالباً للبدء ثم عدّل كل التفاصيل داخل الاستوديو."
              : "Pick a starting template below to open it in the Card Studio."}
          </p>
        </div>
        {creating && (
          <div className="inline-flex items-center gap-2 text-xs font-medium text-indigo-600">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{isAr ? "جاري الإنشاء..." : "Creating draft..."}</span>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <TemplateGallery
        locale={locale}
        mode="select"
        defaultCategory={defaultCategory}
        onSelect={handleSelect}
      />
    </div>
  );
}
