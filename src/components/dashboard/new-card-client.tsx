"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import type { BusinessCategory, CardTemplateDefinition } from "@/lib/loyalty/types";
import { createProgramDraftAction } from "@/actions/merchant";
import { TemplateGallery } from "@/components/templates/template-gallery";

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

  async function handleSelect(template: CardTemplateDefinition) {
    setCreating(true);
    setError(null);
    const res = await createProgramDraftAction({ templateSlug: template.slug });
    setCreating(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.push(`/dashboard/cards/${res.programId}/editor`);
  }

  return (
    <div className="space-y-6">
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
