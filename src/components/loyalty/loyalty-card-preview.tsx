"use client";

import * as React from "react";
import { Sparkles, CheckCircle2 } from "lucide-react";
import type { CardDesignConfig, LoyaltyOfferConfig } from "@/lib/loyalty/types";
import {
  formatGoalGradientMessage,
  formatLocalizedRewardText,
} from "@/lib/loyalty/localization";
import { buildMerchantCardCssVars } from "@/lib/loyalty/brand-themes";
import { StampIcon } from "./stamp-icon";
import { cn } from "@/lib/utils";

interface LoyaltyCardPreviewProps {
  design: CardDesignConfig;
  offer: Pick<
    LoyaltyOfferConfig,
    "requiredVisits" | "rewardTitle" | "rewardDescription" | "programName"
  >;
  filledStamps: number;
  programType?: "VISITS" | "POINTS";
  egpPerPoint?: number;
  pointsPerUnit?: number;
  isPreview?: boolean;
  availableRewardsCount?: number;
  justRedeemed?: boolean;
  customerFirstName?: string;
  qrImageDataUrl?: string | null;
  cardCode?: string | null;
  compact?: boolean;
  locale?: "en" | "ar";
  className?: string;
}

const RADIUS_CLASS: Record<CardDesignConfig["cardRadius"], string> = {
  sm: "rounded-lg",
  md: "rounded-xl",
  lg: "rounded-2xl",
  xl: "rounded-3xl",
  "2xl": "rounded-[28px]",
};

const GRADIENT_DIR_CSS: Record<CardDesignConfig["gradientDirection"], string> = {
  to_br: "135deg",
  to_r: "90deg",
  to_b: "180deg",
};

const FONT_CLASS: Record<CardDesignConfig["fontFamily"], string> = {
  plus_jakarta: "font-card-plus_jakarta",
  inter: "font-card-inter",
  dm_sans: "font-card-dm_sans",
  playfair: "font-card-playfair",
  cairo: "font-card-cairo",
  ibm_plex_arabic: "font-card-ibm_plex_arabic",
};

export function LoyaltyCardPreview({
  design,
  offer,
  filledStamps,
  programType = "VISITS",
  egpPerPoint,
  pointsPerUnit,
  isPreview = false,
  availableRewardsCount = 0,
  justRedeemed = false,
  customerFirstName,
  qrImageDataUrl,
  cardCode,
  compact = false,
  locale = "en",
  className,
}: LoyaltyCardPreviewProps) {
  const isPoints = programType === "POINTS";
  const totalSlots = isPoints
    ? Math.max(10, offer.requiredVisits || 100)
    : Math.min(30, Math.max(2, offer.requiredVisits || 8));
  const clampedFilled = isPoints
    ? Math.max(0, filledStamps)
    : Math.min(totalSlots, Math.max(0, filledStamps));
  const remaining = Math.max(0, totalSlots - clampedFilled);
  const progressPct = Math.min(100, Math.round((clampedFilled / Math.max(1, totalSlots)) * 100));
  const goalMessage = formatGoalGradientMessage({
    current: clampedFilled,
    required: totalSlots,
    availableRewardsCount,
    programType,
    rewardTitle: offer.rewardTitle,
    locale,
  });
  const localizedReward = offer.rewardTitle?.trim()
    ? formatLocalizedRewardText(offer.rewardTitle, locale)
    : design.rewardBadgeText || formatLocalizedRewardText(offer.rewardTitle, locale);

  const backgroundStyle: React.CSSProperties = design.gradientEnabled
    ? {
        backgroundImage: `linear-gradient(${GRADIENT_DIR_CSS[design.gradientDirection]}, ${design.backgroundColor}, ${design.gradientColor})`,
      }
    : {
        backgroundColor: design.backgroundColor,
      };

  const gridColsClass =
    totalSlots <= 5
      ? "grid-cols-5"
      : totalSlots <= 8
        ? "grid-cols-4"
        : totalSlots <= 12
          ? "grid-cols-4"
          : totalSlots <= 15
            ? "grid-cols-5"
            : "grid-cols-6";

  const isMinimalRow = design.cardLayout === "minimal_row";
  const isEditorial = design.cardLayout === "editorial_split";
  const isCompactBadge = design.cardLayout === "compact_badge";

  const merchantCssVars = buildMerchantCardCssVars(design);

  return (
    <div
      className={cn(
        "relative overflow-hidden border border-black/10 shadow-[var(--shadow-elevated)] transition-all duration-[280ms] ease-[var(--ease-recall)] select-none animate-recall-fade-up",
        RADIUS_CLASS[design.cardRadius],
        FONT_CLASS[design.fontFamily],
        compact ? "p-4" : "p-5 sm:p-6",
        className,
      )}
      style={{
        ...merchantCssVars,
        ...backgroundStyle,
        color: design.primaryTextColor,
      }}
    >
      {/* Optional custom background image + overlay */}
      {design.backgroundImageUrl && (
        <>
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${design.backgroundImageUrl})` }}
          />
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: design.backgroundColor,
              opacity: Math.min(0.92, Math.max(0.1, design.backgroundOverlayOpacity ?? 0.25)),
            }}
          />
        </>
      )}

      <div className="relative z-10 flex flex-col gap-4">
        {/* Card Header */}
        <div
          className={cn(
            "flex items-start justify-between gap-3",
            isEditorial && "border-b pb-3.5",
          )}
          style={isEditorial ? { borderColor: `${design.secondaryTextColor}30` } : undefined}
        >
          <div className="flex items-center gap-3 min-w-0">
            {design.logoUrl ? (
              <img
                src={design.logoUrl}
                alt={design.businessName}
                className={cn(
                  "shrink-0 rounded-xl object-cover border border-black/10 bg-white/90",
                  compact ? "h-9 w-9" : "h-11 w-11",
                )}
              />
            ) : (
              <div
                className={cn(
                  "shrink-0 rounded-xl flex items-center justify-center font-bold shadow-xs",
                  compact ? "h-9 w-9 text-xs" : "h-11 w-11 text-sm",
                )}
                style={{
                  backgroundColor: design.accentColor,
                  color: "#FFFFFF",
                }}
              >
                {(design.businessName || "LS").slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p
                className={cn(
                  "font-bold tracking-tight truncate",
                  compact ? "text-sm" : "text-base",
                )}
                style={{ color: design.primaryTextColor }}
              >
                {design.businessName || "Your Business"}
              </p>
              <p
                className="text-xs font-medium truncate"
                style={{ color: design.secondaryTextColor }}
              >
                {design.cardTitle || offer.programName}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            {isPreview && (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-bold tracking-tight"
                style={{
                  backgroundColor: `${design.primaryTextColor}14`,
                  color: design.primaryTextColor,
                }}
              >
                {locale === "ar" ? "معاينة" : "Preview"}
              </span>
            )}
            <div
              className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-tight flex items-center gap-1 tabular-nums"
              style={{
                backgroundColor: `${design.accentColor}1F`,
                color: design.accentColor,
                border: `1px solid ${design.accentColor}40`,
              }}
            >
              <StampIcon icon={design.rewardIcon} className="h-3 w-3" />
              <span>
                {clampedFilled} / {totalSlots}
                {isPoints ? (locale === "ar" ? " نقطة" : " pts") : ""}
              </span>
            </div>
          </div>
        </div>

        {/* Optional Welcome / Customer line */}
        {(customerFirstName || design.welcomeMessage) && !compact && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate" style={{ color: design.secondaryTextColor }}>
              {customerFirstName
                ? locale === "ar"
                  ? `أهلاً، ${customerFirstName}`
                  : `Welcome, ${customerFirstName}`
                : design.welcomeMessage}
            </span>
            {availableRewardsCount > 0 && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: design.accentColor,
                  color: "#FFFFFF",
                }}
              >
                <Sparkles className="h-3 w-3" />
                {locale === "ar"
                  ? `عندك ${availableRewardsCount} هدية جاهزة`
                  : `${availableRewardsCount} Reward Ready`}
              </span>
            )}
          </div>
        )}

        {/* Just Redeemed Banner */}
        {justRedeemed && (
          <div
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold"
            style={{
              backgroundColor: `${design.accentColor}1E`,
              color: design.primaryTextColor,
              border: `1px solid ${design.accentColor}45`,
            }}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: design.accentColor }} />
            <span>
              {locale === "ar"
                ? "مبروك! خدت هديتك وبدأ كارت جديد."
                : "Reward claimed — new card started!"}
            </span>
          </div>
        )}

        {/* Points Progress Block OR Stamp Grid / Row */}
        {isPoints ? (
          <div
            className="rounded-2xl p-4 space-y-2.5"
            style={{
              backgroundColor: `${design.primaryTextColor}0A`,
              border: `1px solid ${design.secondaryTextColor}25`,
            }}
          >
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <p
                  className="text-[11px] font-semibold"
                  style={{ color: design.secondaryTextColor }}
                >
                  {locale === "ar" ? "نقاطك" : "Your Points"}
                </p>
                <p
                  className="text-2xl font-extrabold tabular-nums leading-tight"
                  style={{ color: design.primaryTextColor }}
                >
                  {clampedFilled}{" "}
                  <span className="text-xs font-semibold" style={{ color: design.secondaryTextColor }}>
                    / {totalSlots} {locale === "ar" ? "نقطة" : "pts"}
                  </span>
                </p>
              </div>
              {egpPerPoint && egpPerPoint > 0 && (
                <span
                  className="rounded-full px-2.5 py-1 text-[10px] font-semibold"
                  style={{
                    backgroundColor: `${design.accentColor}1A`,
                    color: design.accentColor,
                  }}
                >
                  {locale === "ar"
                    ? `${pointsPerUnit ?? 1} نقطة / ${egpPerPoint} ج.م`
                    : `${pointsPerUnit ?? 1} pt / ${egpPerPoint} EGP`}
                </span>
              )}
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/10">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.max(clampedFilled > 0 ? 4 : 0, progressPct)}%`,
                  backgroundColor: design.accentColor,
                }}
              />
            </div>

            <p className="text-xs font-semibold" style={{ color: design.primaryTextColor }}>
              {goalMessage}
            </p>
          </div>
        ) : isMinimalRow ? (
          <div className="flex flex-wrap items-center gap-2 py-1">
            {Array.from({ length: totalSlots }).map((_, idx) => {
              const filled = idx < clampedFilled;
              const isLast = idx === totalSlots - 1;
              return (
                <StampCircle
                  key={idx}
                  filled={filled}
                  isLastRewardSlot={isLast}
                  design={design}
                  size={compact ? "sm" : "md"}
                />
              );
            })}
          </div>
        ) : isCompactBadge ? (
          <div
            className="rounded-2xl p-3.5"
            style={{
              backgroundColor: `${design.primaryTextColor}0A`,
              border: `1px solid ${design.secondaryTextColor}25`,
            }}
          >
            <div className="flex items-center justify-between text-xs font-medium mb-2">
              <span style={{ color: design.secondaryTextColor }}>
                {locale === "ar" ? "زياراتك" : "Your visits"}
              </span>
              <span style={{ color: design.primaryTextColor }}>
                {remaining === 0
                  ? locale === "ar"
                    ? "هديتك جاهزة! 🎁"
                    : "Reward ready!"
                  : locale === "ar"
                    ? `فاضلك ${remaining}`
                    : `${remaining} to go`}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/10">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.round((clampedFilled / totalSlots) * 100)}%`,
                  backgroundColor: design.accentColor,
                }}
              />
            </div>
            <div className={cn("mt-3 grid gap-1.5", gridColsClass)}>
              {Array.from({ length: totalSlots }).map((_, idx) => (
                <StampCircle
                  key={idx}
                  filled={idx < clampedFilled}
                  isLastRewardSlot={idx === totalSlots - 1}
                  design={design}
                  size="sm"
                />
              ))}
            </div>
          </div>
        ) : (
          <div className={cn("grid gap-2.5 py-1", gridColsClass)}>
            {Array.from({ length: totalSlots }).map((_, idx) => {
              const filled = idx < clampedFilled;
              const isLast = idx === totalSlots - 1;
              return (
                <div key={idx} className="flex items-center justify-center">
                  <StampCircle
                    filled={filled}
                    isLastRewardSlot={isLast}
                    design={design}
                    size={compact ? "sm" : "lg"}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Reward Footer Strip */}
        <div
          className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
          style={{
            backgroundColor: `${design.primaryTextColor}0D`,
            border: `1px solid ${design.secondaryTextColor}22`,
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
              style={{
                backgroundColor: `${design.accentColor}22`,
                color: design.accentColor,
              }}
            >
              <StampIcon icon={design.rewardIcon} className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p
                className="text-[11px] uppercase tracking-wider font-semibold"
                style={{ color: design.secondaryTextColor }}
              >
                {locale === "ar" ? "هديتك الجاية" : "Next Reward"}
              </p>
              <p
                className="text-xs font-bold truncate"
                style={{ color: design.primaryTextColor }}
              >
                {localizedReward}
              </p>
            </div>
          </div>

          {!qrImageDataUrl && (
            <span
              className="shrink-0 text-[11px] font-semibold"
              style={{ color: design.accentColor }}
            >
              {remaining === 0 || availableRewardsCount > 0
                ? locale === "ar"
                  ? "خد هديتك 🎁"
                  : "Ready!"
                : isPoints
                  ? locale === "ar"
                    ? `فاضلك ${remaining} نقطة`
                    : `${remaining} pts left`
                  : locale === "ar"
                    ? `فاضلك ${remaining}`
                    : `${remaining} left`}
            </span>
          )}
        </div>

        {/* Optional Customer QR Code Block */}
        {qrImageDataUrl && (
          <div className="mt-1 flex flex-col items-center justify-center rounded-2xl bg-white p-4 text-slate-900 shadow-inner">
            <img
              src={qrImageDataUrl}
              alt="Customer loyalty QR code"
              className="h-40 w-40 object-contain"
            />
            {cardCode && (
              <p className="mt-2 font-mono text-[11px] font-medium tracking-wider text-slate-500">
                {cardCode}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function StampCircle({
  filled,
  isLastRewardSlot,
  design,
  size,
}: {
  filled: boolean;
  isLastRewardSlot: boolean;
  design: CardDesignConfig;
  size: "sm" | "md" | "lg";
}) {
  const sizeClass =
    size === "sm"
      ? "h-8 w-8"
      : size === "md"
        ? "h-10 w-10"
        : "h-11 w-11 sm:h-12 sm:w-12";
  const iconSize = size === "sm" ? "h-3.5 w-3.5" : "h-4.5 w-4.5";

  const filledStyle: React.CSSProperties =
    design.filledStampStyle === "ring"
      ? {
          backgroundColor: `${design.accentColor}1E`,
          border: `2px solid ${design.accentColor}`,
          color: design.accentColor,
        }
      : design.filledStampStyle === "badge"
        ? {
            backgroundColor: design.accentColor,
            color: "#FFFFFF",
            borderRadius: "12px",
          }
        : design.filledStampStyle === "glow"
          ? {
              backgroundColor: design.accentColor,
              color: "#FFFFFF",
              boxShadow: `0 0 14px ${design.accentColor}80`,
            }
          : {
              backgroundColor: design.accentColor,
              color: "#FFFFFF",
            };

  const emptyStyle: React.CSSProperties =
    design.emptyStampStyle === "outline"
      ? {
          border: `1.5px solid ${design.secondaryTextColor}55`,
          color: `${design.secondaryTextColor}85`,
          backgroundColor: "transparent",
        }
      : design.emptyStampStyle === "subtle"
        ? {
            backgroundColor: `${design.primaryTextColor}0D`,
            color: `${design.secondaryTextColor}85`,
            border: "1px solid transparent",
          }
        : {
            border: `1.5px dashed ${design.secondaryTextColor}55`,
            color: `${design.secondaryTextColor}75`,
            backgroundColor: "transparent",
          };

  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-full transition-all duration-200",
        sizeClass,
      )}
      style={filled ? filledStyle : emptyStyle}
    >
      <StampIcon
        icon={isLastRewardSlot ? design.rewardIcon : design.stampIcon}
        className={cn(iconSize, filled ? "scale-105" : "opacity-60")}
      />
    </div>
  );
}
