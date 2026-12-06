"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  BookmarkPlus,
  Check,
  Copy,
  Gift,
  History,
  MapPin,
  Phone,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { CardDesignConfig } from "@/lib/loyalty/types";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatDateTime, formatShortDate } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface CustomerCardClientProps {
  cardData: {
    card: {
      id: string;
      channel: string;
      card_code: string;
      last_viewed_at: string;
    };
    customer: {
      first_name: string;
      status: string;
    };
    organization: {
      name: string;
      logo_url: string | null;
      address: string | null;
      phone_e164: string | null;
      preferred_language: "en" | "ar";
    };
    version: {
      program_name: string;
      offer_title: string;
      reward_title: string;
      reward_description: string;
      required_stamps: number;
      terms_and_conditions: string;
      design_config: CardDesignConfig;
    };
    account: {
      current_stamps: number;
      lifetime_stamps: number;
      total_visits: number;
      last_visit_at: string | null;
    };
    subscription_operational: boolean;
    rewards: Array<{
      id: string;
      reward_title: string;
      reward_description: string;
      status: "AVAILABLE" | "REDEEMED" | "EXPIRED" | "VOIDED";
      earned_at: string;
      expires_at: string | null;
      redeemed_at: string | null;
    }>;
    history: Array<{
      id: string;
      entry_type: string;
      stamps_delta: number;
      balance_after: number;
      created_at: string;
    }>;
  };
  qrImageDataUrl: string;
}

export function CustomerCardClient({ cardData, qrImageDataUrl }: CustomerCardClientProps) {
  const router = useRouter();
  const locale = cardData.organization.preferred_language === "ar" ? "ar" : "en";
  const isAr = locale === "ar";
  const [copied, setCopied] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [installPrompt, setInstallPrompt] = React.useState<BeforeInstallPromptEvent | null>(null);
  const [showSaveHint, setShowSaveHint] = React.useState(false);

  React.useEffect(() => {
    function handlePrompt(e: Event) {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    }
    window.addEventListener("beforeinstallprompt", handlePrompt);
    return () => window.removeEventListener("beforeinstallprompt", handlePrompt);
  }, []);

  const availableRewards = cardData.rewards.filter((r) => r.status === "AVAILABLE");

  async function handleCopyCardLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleAddToHomeScreen() {
    if (installPrompt) {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
      return;
    }
    setShowSaveHint((prev) => !prev);
  }

  function handleRefresh() {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 600);
  }

  function formatEntryLabel(type: string): string {
    if (isAr) {
      switch (type) {
        case "WELCOME_STAMP":
          return "ختم ترحيبي";
        case "VISIT_STAMP":
          return "زيارة مسجلة";
        case "CYCLE_RESET":
          return "اكتمال دورة الأختام";
        case "REWARD_ISSUED":
          return "إصدار مكافأة";
        case "REWARD_REDEEMED":
          return "استبدال مكافأة";
        default:
          return type;
      }
    }
    switch (type) {
      case "WELCOME_STAMP":
        return "Welcome stamp";
      case "VISIT_STAMP":
        return "Qualifying visit";
      case "CYCLE_RESET":
        return "Stamp cycle completed";
      case "REWARD_ISSUED":
        return "Reward unlocked";
      case "REWARD_REDEEMED":
        return "Reward redeemed";
      default:
        return type;
    }
  }

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="min-h-screen bg-[#FAFAFA] px-4 py-6 sm:py-10 flex flex-col items-center"
    >
      <div className="w-full max-w-md space-y-5">
        {/* Top bar */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {isAr ? "بطاقة الولاء الرقمية" : "Digital Loyalty Card"}
            </p>
            <h1 className="text-base font-bold text-slate-900">{cardData.organization.name}</h1>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{isAr ? "تحديث" : "Refresh"}</span>
          </Button>
        </div>

        {/* Main Branded Card with Cashier QR */}
        <LoyaltyCardPreview
          design={{
            ...cardData.version.design_config,
            businessName: cardData.organization.name,
            logoUrl:
              cardData.organization.logo_url ?? cardData.version.design_config.logoUrl,
          }}
          offer={{
            programName: cardData.version.program_name,
            rewardTitle: cardData.version.reward_title,
            rewardDescription: cardData.version.reward_description,
            requiredVisits: cardData.version.required_stamps,
          }}
          filledStamps={cardData.account.current_stamps}
          availableRewardsCount={availableRewards.length}
          customerFirstName={cardData.customer.first_name}
          qrImageDataUrl={qrImageDataUrl}
          cardCode={cardData.card.card_code}
          locale={locale}
        />

        {/* Quick Save Actions */}
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="outline" onClick={handleCopyCardLink}>
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? (isAr ? "تم النسخ" : "Copied") : isAr ? "نسخ رابط البطاقة" : "Copy Card Link"}</span>
          </Button>
          <Button type="button" variant="outline" onClick={handleAddToHomeScreen}>
            <BookmarkPlus className="h-4 w-4" />
            <span>{isAr ? "حفظ للشاشة الرئيسية" : "Save to Home Screen"}</span>
          </Button>
        </div>

        {showSaveHint && (
          <Card className="p-3.5 text-xs text-slate-600 bg-indigo-50/50 border-indigo-200">
            {isAr
              ? "لحفظ بطاقتك، اضغط على زر المشاركة في المتصفح ثم اختر «إضافة إلى الشاشة الرئيسية» أو احفظ الرابط في المفضلة."
              : "To save this card on your phone, open your browser menu (Share on iOS or Menu on Android) and tap “Add to Home Screen” or bookmark this link."}
          </Card>
        )}

        {/* Stats Strip */}
        <div className="grid grid-cols-3 gap-2.5">
          <Card className="p-3 text-center">
            <p className="text-[11px] text-slate-500">{isAr ? "الأختام" : "Stamps"}</p>
            <p className="mt-0.5 text-base font-bold text-slate-900">
              {cardData.account.current_stamps} / {cardData.version.required_stamps}
            </p>
          </Card>
          <Card className="p-3 text-center">
            <p className="text-[11px] text-slate-500">{isAr ? "الزيارات" : "Total Visits"}</p>
            <p className="mt-0.5 text-base font-bold text-slate-900">
              {cardData.account.total_visits}
            </p>
          </Card>
          <Card className="p-3 text-center">
            <p className="text-[11px] text-slate-500">{isAr ? "آخر زيارة" : "Last Visit"}</p>
            <p className="mt-0.5 text-xs font-semibold text-slate-800">
              {formatShortDate(cardData.account.last_visit_at, locale)}
            </p>
          </Card>
        </div>

        {/* Available Rewards */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                {isAr ? "المكافآت المتاحة" : "Available Rewards"}
              </h2>
            </div>
            <Badge variant={availableRewards.length > 0 ? "success" : "neutral"}>
              {availableRewards.length}
            </Badge>
          </div>

          {availableRewards.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isAr
                ? `اجمع ${Math.max(0, cardData.version.required_stamps - cardData.account.current_stamps)} أختام إضافية لفتح مكافأتك القادمة.`
                : `Collect ${Math.max(0, cardData.version.required_stamps - cardData.account.current_stamps)} more stamp(s) to unlock ${cardData.version.reward_title}.`}
            </p>
          ) : (
            <div className="space-y-2.5">
              {availableRewards.map((reward) => (
                <div
                  key={reward.id}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                      <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                      <span>{reward.reward_title}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-emerald-800">{reward.reward_description}</p>
                    {reward.expires_at && (
                      <p className="mt-1 text-[10px] text-emerald-700">
                        {isAr ? "صالحة حتى:" : "Valid until:"}{" "}
                        {formatShortDate(reward.expires_at, locale)}
                      </p>
                    )}
                  </div>
                  <Badge variant="success">{isAr ? "جاهزة" : "Ready"}</Badge>
                </div>
              ))}
              <p className="text-[11px] text-slate-500">
                {isAr
                  ? "أظهر رمز QR للكاشير لاستبدال المكافأة."
                  : "Show your QR code above to the cashier to redeem at checkout."}
              </p>
            </div>
          )}
        </Card>

        {/* Transaction History */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              {isAr ? "سجل النشاط" : "Recent Activity"}
            </h2>
          </div>

          {cardData.history.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isAr ? "لا توجد معاملات مسجلة بعد." : "No visits recorded yet."}
            </p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {cardData.history.map((entry) => (
                <div key={entry.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-slate-800">{formatEntryLabel(entry.entry_type)}</p>
                    <p className="text-[11px] text-slate-400">
                      {formatDateTime(entry.created_at, locale)}
                    </p>
                  </div>
                  <div className="text-end">
                    {entry.stamps_delta !== 0 && (
                      <span
                        className={`font-semibold ${
                          entry.stamps_delta > 0 ? "text-emerald-600" : "text-slate-500"
                        }`}
                      >
                        {entry.stamps_delta > 0 ? `+${entry.stamps_delta}` : entry.stamps_delta}
                      </span>
                    )}
                    <p className="text-[11px] text-slate-400">
                      {isAr ? `الرصيد: ${entry.balance_after}` : `Bal: ${entry.balance_after}`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Business Info & Terms */}
        <Card className="p-5 space-y-3 text-xs text-slate-600">
          <p className="font-semibold text-slate-900">{cardData.organization.name}</p>
          {cardData.organization.address && (
            <p className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span>{cardData.organization.address}</span>
            </p>
          )}
          {cardData.organization.phone_e164 && (
            <p className="flex items-center gap-2">
              <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span dir="ltr">{cardData.organization.phone_e164}</span>
            </p>
          )}
          {cardData.version.terms_and_conditions && (
            <div className="border-t border-zinc-100 pt-2.5 text-[11px] text-slate-500">
              <p className="font-medium text-slate-700 mb-1">
                {isAr ? "الشروط والأحكام" : "Program Terms"}
              </p>
              <p className="leading-relaxed">{cardData.version.terms_and_conditions}</p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
