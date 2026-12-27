"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Sparkles, X } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { trackFunnelClient } from "@/lib/analytics/funnel-client";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

export interface ConversionOfferBannerProps {
  locale: AppLocale;
  placement?: string;
  operational: boolean;
  subscriptionStatus: string;
  hasProgram: boolean;
  customersCount: number;
  planPriceEgp: number;
  /** Real remaining days only when subscriptionStatus === "TRIAL" and period end is valid */
  trialDaysLeft?: number | null;
  /** Optional real promotional price only when an active discount exists in backend */
  discountedPriceEgp?: number | null;
}

const DISMISS_KEY = "recall_offer_banner_dismissed_v1";

export function ConversionOfferBanner({
  locale,
  placement = "merchant_home",
  operational,
  subscriptionStatus,
  hasProgram,
  customersCount,
  planPriceEgp,
  trialDaysLeft = null,
  discountedPriceEgp = null,
}: ConversionOfferBannerProps) {
  const isAr = locale === "ar";
  const Arrow = isAr ? ArrowLeft : ArrowRight;
  const [dismissed, setDismissed] = React.useState(false);
  const trackedRef = React.useRef(false);

  const isTrialEndingSoon =
    subscriptionStatus === "TRIAL" &&
    typeof trialDaysLeft === "number" &&
    trialDaysLeft >= 0 &&
    trialDaysLeft <= 7;

  const shouldRender = !operational || isTrialEndingSoon;

  const nudgeContext = isTrialEndingSoon
    ? "trial_ending"
    : customersCount > 0 && !operational
      ? "has_customers_inactive"
      : hasProgram && !operational
        ? "program_ready_unpaid"
        : "explore_unpaid";

  React.useEffect(() => {
    try {
      if (window.sessionStorage.getItem(`${DISMISS_KEY}:${nudgeContext}`) === "1") {
        setDismissed(true);
        return;
      }
    } catch {
      // Ignore storage errors
    }

    if (shouldRender && !trackedRef.current) {
      trackedRef.current = true;
      trackFunnelClient("offer_impression", {
        placement,
        context: nudgeContext,
        subscriptionStatus,
      });
    }
  }, [shouldRender, placement, nudgeContext, subscriptionStatus]);

  if (!shouldRender || dismissed) return null;

  const hasValidDiscount =
    typeof discountedPriceEgp === "number" &&
    discountedPriceEgp > 0 &&
    discountedPriceEgp < planPriceEgp;
  const discountPct = hasValidDiscount
    ? Math.round(((planPriceEgp - discountedPriceEgp!) / planPriceEgp) * 100)
    : 0;

  let headline: string;
  let subtext: string;
  let ctaLabel: string;

  if (isTrialEndingSoon) {
    headline = isAr
      ? `فاضل ${trialDaysLeft} ${trialDaysLeft === 1 ? "يوم" : "أيام"} على انتهاء تجربتك.`
      : `${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"} left in your trial.`;
    subtext = isAr
      ? "فعّل اشتراكك عشان برنامجك يفضل شغّال وزباينك يكملوا تجميع زياراتهم من غير توقف."
      : "Activate your plan so your program stays live and customers keep collecting visits.";
    ctaLabel = isAr ? "فعّل اشتراكك دلوقتي" : "Activate Your Plan";
  } else if (customersCount > 0) {
    headline = isAr ? "خلّي برنامجك جاهز للاستخدام." : "Keep your rewards program running.";
    subtext = isAr
      ? "كل زباينك وزياراتهم محفوظين — فعّل اشتراكك عشان ترجع تحسب الزيارات وتسلم الهدايا فوراً."
      : "All your customers and balances are safe — renew to resume scanning visits and rewards.";
    ctaLabel = isAr ? "فعّل البرنامج دلوقتي" : "Resume Program";
  } else if (hasProgram) {
    headline = isAr
      ? "برنامجك جاهز! فعّله وابدأ استقبل زباينك."
      : "Your program is ready! Activate it to welcome customers.";
    subtext = isAr
      ? "كارت محلك متصمم وجاهز — فعّل الاشتراك واطبع كود الاشتراك للكاشير في دقايق."
      : "Your card is designed and ready — activate your plan and print your counter QR in minutes.";
    ctaLabel = hasValidDiscount
      ? isAr
        ? "اشترك واستفيد بالعرض"
        : "Claim Activation Offer"
      : isAr
        ? "فعّل برنامجك دلوقتي"
        : "Activate Program Now";
  } else {
    headline = isAr ? "فعّل برنامج المكافآت لزباينك." : "Launch your rewards program with RECALL.";
    subtext = isAr
      ? "استقبل اشتراكات بالكود واحسب زيارات زباينك بسهولة من غير ما تغيّر طريقة شغلك."
      : "Enroll customers by QR and track repeat visits without changing how you run your shop.";
    ctaLabel = isAr ? "اشترك وفعّل محلك" : "Subscribe & Go Live";
  }

  function handleDismiss() {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(`${DISMISS_KEY}:${nudgeContext}`, "1");
    } catch {
      // Ignore storage errors
    }
  }

  return (
    <Card
      variant="highlight"
      className="relative p-4 sm:p-5 animate-recall-fade-up"
      role="region"
      aria-label={isAr ? "عرض تفعيل الاشتراك" : "Subscription activation offer"}
    >
      <button
        type="button"
        onClick={handleDismiss}
        aria-label={isAr ? "إغلاق الرسالة" : "Dismiss"}
        className="absolute top-3 end-3 flex h-8 w-8 items-center justify-center rounded-full text-[var(--muted-foreground)] hover:bg-white/70 hover:text-[var(--foreground)] transition-colors cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="flex flex-col gap-4 pe-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="gold">
              <Sparkles className="h-3 w-3" />
              <span>
                {hasValidDiscount
                  ? isAr
                    ? `خصم ${discountPct}%`
                    : `${discountPct}% Off`
                  : isAr
                    ? `${planPriceEgp} جنيه / شهر`
                    : `${planPriceEgp} EGP / mo`}
              </span>
            </Badge>
            {hasValidDiscount && (
              <span className="text-xs font-semibold text-[var(--foreground)] tabular-nums">
                <span className="line-through text-[var(--muted-foreground)] me-1.5">
                  {planPriceEgp} {isAr ? "جنيه" : "EGP"}
                </span>
                <span className="text-[var(--brand-primary)] font-bold">
                  {discountedPriceEgp} {isAr ? "جنيه/شهر" : "EGP/mo"}
                </span>
              </span>
            )}
          </div>

          <h2 className="text-base font-bold text-[var(--foreground)]">{headline}</h2>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{subtext}</p>
        </div>

        <Button asChild variant="primary" className="shrink-0">
          <Link
            href="/merchant/subscription"
            onClick={() => {
              trackFunnelClient("offer_cta_clicked", {
                placement,
                context: nudgeContext,
                subscriptionStatus,
              });
            }}
          >
            <span>{ctaLabel}</span>
            <Arrow className="h-4 w-4" />
          </Link>
        </Button>
      </div>
    </Card>
  );
}
