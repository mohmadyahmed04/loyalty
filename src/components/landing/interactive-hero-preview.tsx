"use client";

import * as React from "react";
import { STUDIO_COLOR_PALETTES, SYSTEM_CARD_TEMPLATES } from "@/lib/loyalty/templates";
import type { CardDesignConfig, StampIconKey } from "@/lib/loyalty/types";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { StampIcon } from "@/components/loyalty/stamp-icon";
import { cn } from "@/lib/utils";

const QUICK_ICONS: StampIconKey[] = ["coffee", "scissors", "car", "burger", "heart", "dumbbell"];

export function InteractiveHeroPreview({ locale = "en" }: { locale?: "en" | "ar" }) {
  const starter = SYSTEM_CARD_TEMPLATES[0];
  const [design, setDesign] = React.useState<CardDesignConfig>(starter.defaultDesignConfig);
  const [stamps, setStamps] = React.useState(5);

  return (
    <div className="rounded-3xl border border-zinc-200/90 bg-white p-4 sm:p-6 shadow-xl shadow-slate-900/5">
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-zinc-100 pb-3">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-200" />
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-200" />
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-200" />
        </div>
        <span className="text-[11px] font-medium text-slate-400">
          {locale === "ar" ? "معاينة تفاعلية مباشرة" : "Live Card Studio Preview"}
        </span>
      </div>

      <LoyaltyCardPreview
        design={design}
        offer={{
          programName: starter.defaultOfferConfig.programName,
          rewardTitle: starter.defaultOfferConfig.rewardTitle,
          rewardDescription: starter.defaultOfferConfig.rewardDescription,
          requiredVisits: 8,
        }}
        filledStamps={stamps}
        locale={locale}
      />

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {locale === "ar" ? "لوحة الألوان" : "Palette"}
          </p>
          <div className="flex flex-wrap gap-2">
            {STUDIO_COLOR_PALETTES.slice(0, 5).map((preset) => {
              const active = design.backgroundColor === preset.backgroundColor;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    setDesign((prev) => ({
                      ...prev,
                      backgroundColor: preset.backgroundColor,
                      gradientColor: preset.gradientColor,
                      primaryTextColor: preset.primaryTextColor,
                      secondaryTextColor: preset.secondaryTextColor,
                      accentColor: preset.accentColor,
                    }))
                  }
                  className={cn(
                    "h-7 w-7 rounded-full border transition-transform hover:scale-110 cursor-pointer",
                    active ? "ring-2 ring-indigo-600 ring-offset-2 border-slate-400" : "border-zinc-300",
                  )}
                  style={{
                    background: `linear-gradient(135deg, ${preset.backgroundColor} 50%, ${preset.accentColor} 50%)`,
                  }}
                  title={preset.name}
                />
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {locale === "ar" ? "أيقونة الختم" : "Stamp Icon"}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_ICONS.map((icon) => {
              const active = design.stampIcon === icon;
              return (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setDesign((prev) => ({ ...prev, stampIcon: icon }))}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-lg border transition-colors cursor-pointer",
                    active
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                      : "border-zinc-200 bg-white text-slate-600 hover:bg-zinc-50",
                  )}
                  title={icon}
                >
                  <StampIcon icon={icon} className="h-3.5 w-3.5" />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-zinc-50 px-3.5 py-2.5 border border-zinc-200/70">
        <span className="text-xs font-medium text-slate-600">
          {locale === "ar" ? `تجربة الأختام: ${stamps}/8` : `Simulate stamps: ${stamps}/8`}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStamps((s) => Math.max(0, s - 1))}
            className="h-7 w-7 rounded-md border border-zinc-200 bg-white text-xs font-semibold text-slate-700 hover:bg-zinc-100 cursor-pointer"
          >
            -
          </button>
          <button
            type="button"
            onClick={() => setStamps((s) => Math.min(8, s + 1))}
            className="h-7 w-7 rounded-md border border-zinc-200 bg-white text-xs font-semibold text-slate-700 hover:bg-zinc-100 cursor-pointer"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
