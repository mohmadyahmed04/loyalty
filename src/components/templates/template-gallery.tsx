"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { CATEGORY_LABELS, SYSTEM_CARD_TEMPLATES } from "@/lib/loyalty/templates";
import { BUSINESS_CATEGORIES, type BusinessCategory, type CardTemplateDefinition } from "@/lib/loyalty/types";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AppLocale } from "@/config/brand";

interface TemplateGalleryProps {
  locale?: AppLocale;
  templates?: CardTemplateDefinition[];
  mode?: "public" | "select";
  selectedSlug?: string | null;
  onSelect?: (template: CardTemplateDefinition) => void;
  defaultCategory?: BusinessCategory | "all";
}

export function TemplateGallery({
  locale = "en",
  templates = SYSTEM_CARD_TEMPLATES,
  mode = "public",
  selectedSlug = null,
  onSelect,
  defaultCategory = "all",
}: TemplateGalleryProps) {
  const [category, setCategory] = React.useState<BusinessCategory | "all">(defaultCategory);

  const filtered = React.useMemo(() => {
    if (category === "all") return templates;
    return templates.filter((t) => t.category === category);
  }, [category, templates]);

  return (
    <div className="space-y-6">
      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={cn(
            "rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer",
            category === "all"
              ? "bg-slate-900 text-white border-slate-900"
              : "bg-white text-slate-600 border-zinc-200 hover:bg-zinc-50",
          )}
        >
          {locale === "ar" ? "جميع الفئات" : "All Industries"} ({templates.length})
        </button>

        {BUSINESS_CATEGORIES.map((cat) => {
          const count = templates.filter((t) => t.category === cat).length;
          if (count === 0) return null;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer",
                category === cat
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-600 border-zinc-200 hover:bg-zinc-50",
              )}
            >
              {CATEGORY_LABELS[cat][locale]}
            </button>
          );
        })}
      </div>

      {/* Template Grid */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((tpl) => {
          const isSelected = selectedSlug === tpl.slug;
          return (
            <div
              key={tpl.slug}
              className={cn(
                "group flex flex-col justify-between rounded-2xl border bg-white p-4 transition-all hover:shadow-md",
                isSelected ? "border-indigo-600 ring-2 ring-indigo-600/20" : "border-zinc-200/80",
              )}
            >
              <div>
                <LoyaltyCardPreview
                  design={tpl.defaultDesignConfig}
                  offer={tpl.defaultOfferConfig}
                  filledStamps={Math.max(2, Math.floor(tpl.defaultOfferConfig.requiredVisits / 2))}
                  compact
                  locale={locale}
                />
                <div className="mt-4 flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {locale === "ar" ? tpl.nameAr : tpl.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                      {locale === "ar" ? tpl.descriptionAr : tpl.description}
                    </p>
                  </div>
                  <Badge variant="neutral">{CATEGORY_LABELS[tpl.category][locale]}</Badge>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">
                  {locale === "ar"
                    ? `${tpl.defaultOfferConfig.requiredVisits} زيارات`
                    : `${tpl.defaultOfferConfig.requiredVisits} stamps`}
                </span>
                {mode === "select" && onSelect ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={isSelected ? "primary" : "outline"}
                    onClick={() => onSelect(tpl)}
                  >
                    {isSelected ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        {locale === "ar" ? "تم الاختيار" : "Selected"}
                      </>
                    ) : (
                      <>{locale === "ar" ? "استخدام القالب" : "Use Template"}</>
                    )}
                  </Button>
                ) : (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/signup?template=${tpl.slug}`}>
                      {locale === "ar" ? "تخصيص القالب" : "Customize"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
