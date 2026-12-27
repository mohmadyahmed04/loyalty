"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Gift,
  History,
  KeyRound,
  Lock,
  MapPin,
  Phone,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Wifi,
} from "lucide-react";
import type { CardDesignConfig } from "@/lib/loyalty/types";
import { resolveBrandInvitationTheme } from "@/lib/loyalty/brand-themes";
import {
  formatGoalGradientMessage,
  formatLocalizedLedgerEntryType,
  formatLocalizedRewardText,
} from "@/lib/loyalty/localization";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { CelebrationBurst } from "@/components/ui/feedback";
import { formatDateTime, formatShortDate } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface CustomerCardPayload {
  card: {
    id: string;
    channel: string;
    card_code: string;
    token_version?: number;
    last_viewed_at: string;
  };
  customer: {
    id?: string;
    first_name: string;
    last_name?: string | null;
    status: string;
  };
  organization: {
    name: string;
    category?: string;
    logo_url: string | null;
    address: string | null;
    phone_e164: string | null;
    preferred_language: "en" | "ar";
  };
  program?: {
    id: string;
    status: string;
    public_slug: string | null;
  };
  version: {
    program_name: string;
    offer_title: string;
    reward_title: string;
    reward_description: string;
    program_type?: "VISITS" | "POINTS";
    points_earning_mode?: "PER_PURCHASE" | "FIXED_PER_VISIT";
    points_per_unit?: number;
    egp_per_point?: number;
    required_stamps: number;
    terms_and_conditions: string;
    design_config: CardDesignConfig;
  };
  account: {
    id?: string;
    current_stamps: number;
    lifetime_stamps: number;
    total_visits: number;
    last_visit_at: string | null;
    status?: string;
  };
  has_recovery_pin?: boolean;
  has_backup_recovery_code?: boolean;
  subscription_operational: boolean;
  visits?: Array<{
    id: string;
    stamps_awarded: number;
    status: string;
    visited_at: string;
    branch_name: string | null;
  }>;
  rewards: Array<{
    id: string;
    reward_title: string;
    reward_description: string;
    status: "AVAILABLE" | "REDEEMED" | "EXPIRED" | "VOIDED";
    stamps_cost?: number;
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
}

interface CustomerCardClientProps {
  initialCardData: CustomerCardPayload;
  qrImageDataUrl: string;
  accessToken: string;
  realtimeTopic: string;
}

export function CustomerCardClient({
  initialCardData,
  qrImageDataUrl,
  accessToken,
  realtimeTopic,
}: CustomerCardClientProps) {
  const router = useRouter();
  const [cardData, setCardData] = React.useState<CustomerCardPayload>(initialCardData);
  // Default to Egyptian Arabic on the customer card, with quick toggle
  const [locale, setLocale] = React.useState<"ar" | "en">("ar");
  const isAr = locale === "ar";

  const [copied, setCopied] = React.useState(false);
  const [sharedNotice, setSharedNotice] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [liveConnected, setLiveConnected] = React.useState(false);
  const [installPrompt, setInstallPrompt] = React.useState<BeforeInstallPromptEvent | null>(null);
  const [showSaveHint, setShowSaveHint] = React.useState(false);
  const [installConfirmed, setInstallConfirmed] = React.useState(false);
  const [networkOffline, setNetworkOffline] = React.useState(false);
  const [hasMultipleSavedCards, setHasMultipleSavedCards] = React.useState(false);
  const [platformHint, setPlatformHint] = React.useState<"ios" | "android" | "in_app" | "other">("other");

  // Security & Recovery settings
  const [showSecurityPanel, setShowSecurityPanel] = React.useState(
    !initialCardData.has_recovery_pin,
  );
  const [newPin, setNewPin] = React.useState("");
  const [backupCode, setBackupCode] = React.useState<string | null>(null);
  const [securityBusy, setSecurityBusy] = React.useState(false);
  const [securityMessage, setSecurityMessage] = React.useState<string | null>(null);
  const [securityError, setSecurityError] = React.useState<string | null>(null);

  const fetchLatestCard = React.useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setNetworkOffline(true);
      return;
    }
    try {
      const res = await fetch("/api/public/card/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: accessToken }),
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { cardData?: CustomerCardPayload };
      if (json.cardData) {
        setCardData(json.cardData);
        setNetworkOffline(false);
      }
    } catch {
      setNetworkOffline(true);
    }
  }, [accessToken]);

  // Sync persistent HttpOnly session cookie + non-sensitive UI reference + multi-card list
  React.useEffect(() => {
    void fetch("/api/public/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: accessToken }),
    }).catch(() => {});

    try {
      const slug = cardData.program?.public_slug || cardData.card.id;
      const cardPath = `/card/${encodeURIComponent(accessToken)}`;
      if (cardData.program?.public_slug) {
        window.localStorage.setItem(
          `ls_card_ref_${cardData.program.public_slug}`,
          JSON.stringify({
            cardCode: cardData.card.card_code,
            orgName: cardData.organization.name,
            slug: cardData.program.public_slug,
          }),
        );
      }
      const listRaw = window.localStorage.getItem("recall_saved_cards_v1");
      const existing = listRaw ? (JSON.parse(listRaw) as Array<{ slug: string; orgName: string; programName: string; cardPath: string; updatedAt: string }>) : [];
      const filtered = Array.isArray(existing) ? existing.filter((c) => c && c.slug !== slug) : [];
      const nextList = [
        {
          slug,
          orgName: cardData.organization.name,
          programName: cardData.version.program_name,
          cardPath,
          updatedAt: new Date().toISOString(),
        },
        ...filtered,
      ].slice(0, 20);
      window.localStorage.setItem("recall_saved_cards_v1", JSON.stringify(nextList));
      queueMicrotask(() => setHasMultipleSavedCards(nextList.length > 1));
    } catch {
      // Ignore storage errors
    }
  }, [accessToken, cardData.card.card_code, cardData.card.id, cardData.organization.name, cardData.program?.public_slug, cardData.version.program_name]);

  // Detect browser platform + PWA install prompt
  React.useEffect(() => {
    const ua = navigator.userAgent || "";
    const isInApp = /FBAN|FBAV|Instagram|WhatsApp|Snapchat|Line|MicroMessenger|TikTok/i.test(ua);
    const isIosDevice = /iPhone|iPad|iPod/i.test(ua);
    const isAndroidDevice = /Android/i.test(ua);
    queueMicrotask(() => {
      setPlatformHint(isInApp ? "in_app" : isIosDevice ? "ios" : isAndroidDevice ? "android" : "other");
    });

    function handlePrompt(e: Event) {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    }
    window.addEventListener("beforeinstallprompt", handlePrompt);
    return () => window.removeEventListener("beforeinstallprompt", handlePrompt);
  }, []);

  // Supabase Realtime broadcast subscription + secure polling/focus refetch fallback
  React.useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null = null;
    let supabase: ReturnType<typeof createSupabaseBrowserClient> | null = null;

    try {
      supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(realtimeTopic)
        .on("broadcast", { event: "card_updated" }, () => {
          void fetchLatestCard();
        })
        .subscribe((status: string) => {
          setLiveConnected(status === "SUBSCRIBED");
        });
    } catch {
      queueMicrotask(() => setLiveConnected(false));
    }

    function onVisibilityOrFocus() {
      if (document.visibilityState === "visible") {
        void fetchLatestCard();
      }
    }
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    const pollMs = liveConnected ? 20000 : 6000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchLatestCard();
      }
    }, pollMs);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [fetchLatestCard, liveConnected, realtimeTopic]);

  const isPointsProgram = cardData.version.program_type === "POINTS";
  const brandTheme = resolveBrandInvitationTheme(
    cardData.organization.category,
    cardData.version.design_config,
    locale,
  );
  const availableRewards = cardData.rewards.filter((r) => r.status === "AVAILABLE");
  const redeemedRewards = cardData.rewards.filter((r) => r.status === "REDEEMED");
  const remainingVisits = Math.max(
    0,
    cardData.version.required_stamps - cardData.account.current_stamps,
  );
  const goalGradientMessage = formatGoalGradientMessage({
    current: cardData.account.current_stamps,
    required: cardData.version.required_stamps,
    availableRewardsCount: availableRewards.length,
    programType: cardData.version.program_type ?? "VISITS",
    rewardTitle: cardData.version.reward_title,
    locale,
  });
  const fullName = [cardData.customer.first_name, cardData.customer.last_name]
    .filter(Boolean)
    .join(" ");

  async function handleCopyCardLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleShareCard() {
    const shareUrl = window.location.href;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${cardData.organization.name} — ${cardData.version.program_name}`,
          text: isAr
            ? `كارتي في ${cardData.organization.name}`
            : `My rewards card for ${cardData.organization.name}`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy if share dismissed or unsupported
      }
    }
    await navigator.clipboard.writeText(shareUrl);
    setSharedNotice(true);
    setTimeout(() => setSharedNotice(false), 2000);
  }

  async function handleSaveCardPass() {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 720;
      canvas.height = 920;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const design = cardData.version.design_config;
      ctx.fillStyle = design.backgroundColor || "#0F172A";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(36, 36, canvas.width - 72, canvas.height - 72);

      ctx.fillStyle = "#0F172A";
      ctx.font = "bold 36px sans-serif";
      ctx.fillText(cardData.organization.name, 72, 112);

      ctx.font = "24px sans-serif";
      ctx.fillStyle = "#475569";
      ctx.fillText(`${cardData.version.program_name} • ${fullName}`, 72, 158);
      ctx.fillText(
        `${cardData.account.current_stamps} / ${cardData.version.required_stamps} ${
          isPointsProgram ? (isAr ? "نقطة" : "pts") : isAr ? "ختم" : "stamps"
        }`,
        72,
        202,
      );

      const qrImg = new Image();
      qrImg.src = qrImageDataUrl;
      await new Promise<void>((resolve) => {
        qrImg.onload = () => resolve();
        qrImg.onerror = () => resolve();
      });
      ctx.drawImage(qrImg, 160, 250, 400, 400);

      ctx.fillStyle = "#0F172A";
      ctx.font = "bold 28px monospace";
      ctx.fillText(cardData.card.card_code, 185, 700);

      ctx.font = "20px sans-serif";
      ctx.fillStyle = "#64748B";
      ctx.fillText(formatLocalizedRewardText(cardData.version.reward_title, locale), 72, 780);

      const link = document.createElement("a");
      link.download = `loyalty-card-${cardData.card.card_code}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch {
      setShowSaveHint(true);
    }
  }

  async function handleAddToHomeScreen() {
    if (installPrompt && platformHint !== "in_app") {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstallConfirmed(true);
      }
      setInstallPrompt(null);
      return;
    }
    setShowSaveHint((prev) => !prev);
  }

  async function handleRefresh() {
    setRefreshing(true);
    await fetchLatestCard();
    router.refresh();
    setTimeout(() => setRefreshing(false), 400);
  }

  async function handleSetPin(e: React.FormEvent) {
    e.preventDefault();
    setSecurityError(null);
    setSecurityMessage(null);
    if (!/^\d{4,6}$/.test(newPin.trim())) {
      setSecurityError(
        isAr ? "الرمز السري لازم يكون ٤ إلى ٦ أرقام." : "PIN must be 4-6 digits.",
      );
      return;
    }

    setSecurityBusy(true);
    try {
      const res = await fetch("/api/public/card/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: accessToken, action: "set_pin", pin: newPin.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSecurityError(json.error || (isAr ? "تعذر حفظ الرمز السري." : "Failed to save PIN."));
        return;
      }
      setNewPin("");
      setCardData((prev) => ({ ...prev, has_recovery_pin: true }));
      setSecurityMessage(
        isAr
          ? "تم حفظ الرمز السري بنجاح! تقدر تستخدمه لاسترجاع بطاقتك على أي جهاز."
          : "Recovery PIN saved. Use it to recover your card on any new device.",
      );
    } catch {
      setSecurityError(isAr ? "حصل خطأ في الاتصال." : "Network error.");
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleGenerateBackupCode() {
    setSecurityError(null);
    setSecurityMessage(null);
    setSecurityBusy(true);
    try {
      const res = await fetch("/api/public/card/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: accessToken, action: "generate_backup_code" }),
      });
      const json = await res.json();
      if (!res.ok || !json.backupCode) {
        setSecurityError(json.error || (isAr ? "تعذر إنشاء رمز الاسترجاع." : "Failed."));
        return;
      }
      setBackupCode(json.backupCode);
      setCardData((prev) => ({ ...prev, has_backup_recovery_code: true }));
      setSecurityMessage(
        isAr
          ? "احفظ رمز الاسترجاع ده في مكان آمن — هيظهر مرة واحدة فقط."
          : "Save this backup code safely — it is shown only once.",
      );
    } catch {
      setSecurityError(isAr ? "حصل خطأ في الاتصال." : "Network error.");
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleRotateLink() {
    const confirmed = window.confirm(
      isAr
        ? "هل تريد إلغاء كل الروابط القديمة وإصدار رابط خاص جديد لبطاقتك؟ رمز QR بتاعك وأختامك هيفضلوا زي ما هم."
        : "Revoke all previous card links and rotate to a fresh private link? Your permanent QR code and stamp balance remain unchanged.",
    );
    if (!confirmed) return;

    setSecurityError(null);
    setSecurityMessage(null);
    setSecurityBusy(true);
    try {
      const res = await fetch("/api/public/card/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: accessToken, action: "rotate_link" }),
      });
      const json = await res.json();
      if (!res.ok || !json.cardPath) {
        setSecurityError(json.error || (isAr ? "تعذر تجديد الرابط." : "Rotation failed."));
        return;
      }
      router.replace(json.cardPath);
    } catch {
      setSecurityError(isAr ? "حصل خطأ في الاتصال." : "Network error.");
    } finally {
      setSecurityBusy(false);
    }
  }

  function formatEntryLabel(type: string): string {
    return formatLocalizedLedgerEntryType(type, locale, isPointsProgram);
  }

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="min-h-dvh px-4 py-6 sm:py-10 flex flex-col items-center"
      style={{ backgroundColor: brandTheme.pageBackground }}
    >
      <div className="w-full max-w-md space-y-4">
        {/* 1. Merchant Identity Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-xs font-medium text-[#5C6378]">
                {isAr ? "كارتك عندنا" : "Your Rewards Card"}
              </p>
              <span
                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-[#16805D]"
                title={liveConnected ? "Realtime connected" : "Auto-sync active"}
              >
                <Wifi className="h-2.5 w-2.5" />
                {liveConnected
                  ? isAr
                    ? "مباشر"
                    : "Live"
                  : isAr
                    ? "تحديث تلقائي"
                    : "Sync"}
              </span>
            </div>
            <h1 className="text-base font-bold text-[#171D2B] truncate">
              {cardData.organization.name}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setLocale((prev) => (prev === "ar" ? "en" : "ar"))}
              className="rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#142431] hover:bg-white/80 cursor-pointer"
            >
              {isAr ? "EN" : "عربي"}
            </button>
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
        </div>

        {/* 2. Goal Gradient Progress / Reward Ready Banner */}
        <div
          role="status"
          aria-live="polite"
          className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-xs font-bold ${
            availableRewards.length > 0 || remainingVisits === 0
              ? "border-[#E4AD45]/60 bg-[#E4AD45]/15 text-[#142431]"
              : "border-black/10 bg-white text-[#142431]"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {availableRewards.length > 0 || remainingVisits === 0 ? (
              <Sparkles className="h-4 w-4 shrink-0 text-[#B7791F]" />
            ) : (
              <Gift className="h-4 w-4 shrink-0" style={{ color: brandTheme.accentColor }} />
            )}
            <span className="truncate">{goalGradientMessage}</span>
          </div>
          <span
            className="shrink-0 font-mono tabular-nums text-[11px] font-bold"
            style={{ color: brandTheme.accentColor }}
          >
            {cardData.account.current_stamps}/{cardData.version.required_stamps}
          </span>
        </div>

        {/* 3. Main Branded Card with Immediate Customer QR */}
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
          programType={cardData.version.program_type ?? "VISITS"}
          egpPerPoint={cardData.version.egp_per_point}
          pointsPerUnit={cardData.version.points_per_unit}
          filledStamps={cardData.account.current_stamps}
          availableRewardsCount={availableRewards.length}
          customerFirstName={fullName}
          qrImageDataUrl={qrImageDataUrl}
          cardCode={cardData.card.card_code}
          locale={locale}
        />

        {/* 4. Elevated Eligible Rewards when unlocked */}
        {availableRewards.length > 0 && (
          <Card variant="reward" className="relative overflow-hidden p-4 space-y-2.5 animate-recall-pop">
            <CelebrationBurst active={availableRewards.length > 0} />
            <div className="flex items-center justify-between relative z-10">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--warning)]" />
                <h2 className="text-sm font-bold text-[var(--brand-ink)]">
                  {isAr ? "مبروك! هديتك بقت جاهزة 🎁" : "Congrats! Your reward is ready 🎁"}
                </h2>
              </div>
              <Badge variant="success">{availableRewards.length}</Badge>
            </div>
            <div className="space-y-2">
              {availableRewards.map((reward) => (
                <div
                  key={reward.id}
                  className="rounded-xl border border-emerald-200 bg-white p-3 flex items-start justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[#171D2B]">
                      {formatLocalizedRewardText(reward.reward_title, locale)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5C6378]">{reward.reward_description}</p>
                    {reward.expires_at && (
                      <p className="mt-1 text-[10px] text-[#16805D]">
                        {isAr ? "صالحة لحد:" : "Valid until:"}{" "}
                        {formatShortDate(reward.expires_at, locale)}
                      </p>
                    )}
                  </div>
                  <Badge variant="success">{isAr ? "خد هديتك" : "Ready"}</Badge>
                </div>
              ))}
              <p className="text-[11px] font-medium text-[#16805D]">
                {isAr
                  ? "ورّي الكود اللي فوق للكاشير وخد هديتك."
                  : "Show your QR code above to the cashier to claim your reward."}
              </p>
            </div>
          </Card>
        )}

        {/* 5. Single Primary Save CTA + Secondary Actions */}
        <div className="space-y-2.5">
          <Button
            type="button"
            size="lg"
            className="w-full font-bold shadow-sm"
            style={{
              backgroundColor: brandTheme.accentColor,
              color: brandTheme.accentForeground,
            }}
            onClick={handleAddToHomeScreen}
          >
            <BookmarkPlus className="h-4 w-4" />
            <span>{isAr ? "احفظ كارتك على الموبايل" : "Save Card to Phone"}</span>
          </Button>

          <div className="grid grid-cols-3 gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleSaveCardPass}>
              <Download className="h-3.5 w-3.5" />
              <span>{isAr ? "احفظ صورة" : "Save Image"}</span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleCopyCardLink}>
              {copied ? <Check className="h-3.5 w-3.5 text-[#16805D]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? (isAr ? "اتنسخ" : "Copied") : isAr ? "انسخ اللينك" : "Copy Link"}</span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleShareCard}>
              <Share2 className="h-3.5 w-3.5" />
              <span>
                {sharedNotice
                  ? isAr
                    ? "اتنسخ"
                    : "Copied"
                  : isAr
                    ? "شارك"
                    : "Share"}
              </span>
            </Button>
          </div>
        </div>

        <p className="text-center text-[11px] text-[#5C6378]">
          {isAr
            ? "ورّي الكود للكاشير في كل زيارة عشان تتحسبلك."
            : "Show your code to the cashier on every visit."}
          {hasMultipleSavedCards && (
            <>
              {" • "}
              <a href="/my-card" className="font-semibold text-[#6555DC] underline">
                {isAr ? "شوف كل كروتك" : "View All My Cards"}
              </a>
            </>
          )}
        </p>

        {networkOffline && (
          <Card className="p-3 text-xs text-amber-900 bg-amber-50 border-amber-200">
            {isAr
              ? "لا يوجد اتصال بالإنترنت حالياً — قد لا يعرض الرصيد آخر التحديثات حتى عودة الاتصال."
              : "You are offline — balance shown may not reflect your latest store visits until reconnected."}
          </Card>
        )}

        {installConfirmed && (
          <Card className="p-3 text-xs text-emerald-900 bg-emerald-50 border-emerald-200">
            {isAr
              ? "تمت إضافة البطاقة للشاشة الرئيسية! افتح الأيقونة في أي وقت للوصول السريع لرصيدك."
              : "Card added to your home screen! Tap the icon anytime to reopen your live card."}
          </Card>
        )}

        {showSaveHint && (
          <Card
            className="p-3.5 text-xs text-[#142431] space-y-2 leading-relaxed"
            style={{
              backgroundColor: brandTheme.headerTint,
              borderColor: brandTheme.surfaceBorder,
            }}
          >
            <p className="font-semibold text-[#142431]">
              {isAr ? "احفظ بطاقتك على الموبايل:" : "Save Card to Home Screen:"}
            </p>
            {platformHint === "in_app" ? (
              <p className="font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2">
                {isAr
                  ? "• أنت تفتح البطاقة من داخل تطبيق (مثل واتساب أو إنستجرام أو فيسبوك). اضغط على القائمة (⋮ أو المشاركة) واختر «فتح في المتصفح» (Chrome أو Safari) ثم احفظ البطاقة."
                  : "• You are inside an in-app browser. Tap the menu and choose “Open in Chrome / Safari” first, then add the card to your home screen."}
              </p>
            ) : platformHint === "ios" ? (
              <p>
                {isAr
                  ? "• على iPhone (Safari): اضغط أيقونة المشاركة (المربع والسهم لأعلى) ثم اختر «إضافة إلى الشاشة الرئيسية»."
                  : "• iPhone (Safari): Tap Share then “Add to Home Screen”."}
              </p>
            ) : (
              <p>
                {isAr
                  ? "• على Android (Chrome): افتح القائمة (⋮) ثم اختر «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق»."
                  : "• Android (Chrome): Open menu (⋮) and tap “Add to Home Screen”."}
              </p>
            )}
            <p className="text-[11px] text-[#526575] border-t border-black/10 pt-1.5">
              {isAr
                ? "لو كنت حفظت البطاقة سابقاً وكانت بتفتح الصفحة الرئيسية، احذف الأيقونة القديمة وأضفها من جديد — نقاطك وزياراتك محفوظة بالكامل."
                : "If you previously saved an older icon that opened the homepage, remove the old icon and re-add it — your server-side visits and rewards remain intact."}
            </p>
          </Card>
        )}

        {/* 6. Stats Strip & Card ID */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <Card className="p-3 text-center">
            <p className="text-[11px] text-[#5C6378]">
              {isPointsProgram
                ? isAr
                  ? "نقاطك"
                  : "Your Points"
                : isAr
                  ? "زياراتك"
                  : "Your Visits"}
            </p>
            <p className="mt-0.5 text-base font-bold text-[#171D2B] tabular-nums">
              {cardData.account.current_stamps} / {cardData.version.required_stamps}
            </p>
          </Card>
          <Card className="p-3 text-center">
            <p className="text-[11px] text-[#5C6378]">{isAr ? "فاضلك كام؟" : "Left to go"}</p>
            <p
              className="mt-0.5 text-base font-bold tabular-nums"
              style={{ color: brandTheme.accentColor }}
            >
              {remainingVisits}
            </p>
          </Card>
          <Card className="p-3 text-center">
            <p className="text-[11px] text-[#5C6378]">{isAr ? "كل زياراتك" : "Total Visits"}</p>
            <p className="mt-0.5 text-base font-bold text-[#171D2B] tabular-nums">
              {cardData.account.total_visits}
            </p>
          </Card>
          <Card className="p-3 text-center">
            <p className="text-[11px] text-[#5C6378]">{isAr ? "آخر زيارة" : "Last Visit"}</p>
            <p className="mt-0.5 text-xs font-semibold text-[#171D2B]">
              {formatShortDate(cardData.account.last_visit_at, locale)}
            </p>
          </Card>
        </div>

        {/* Permanent Membership Identity Strip */}
        <Card className="p-3.5 bg-white flex items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5 min-w-0">
            <p className="text-[11px] text-[#5C6378]">
              {isAr ? "كود كارتك" : "Your Card Code"}
            </p>
            <p className="font-mono font-bold text-[#171D2B] truncate" dir="ltr">
              {cardData.card.card_code}
            </p>
          </div>
          <Badge variant={cardData.account.status === "SUSPENDED" ? "neutral" : "success"}>
            {cardData.account.status === "SUSPENDED"
              ? isAr
                ? "موقوف"
                : "Suspended"
              : isAr
                ? "شغّال"
                : "Active"}
          </Badge>
        </Card>

        {/* Next Reward & Redeemed History */}
        {(availableRewards.length === 0 || redeemedRewards.length > 0) && (
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4" style={{ color: brandTheme.accentColor }} />
                <h2 className="text-sm font-semibold text-[#171D2B]">
                  {isAr ? "هديتك الجاية" : "Next Reward"}
                </h2>
              </div>
              <Badge variant={availableRewards.length > 0 ? "success" : "neutral"}>
                {availableRewards.length}
              </Badge>
            </div>

            {availableRewards.length === 0 && (
              <p className="text-xs text-[#5C6378] leading-relaxed">
                {goalGradientMessage}{" "}
                <span className="font-semibold text-[#171D2B]">
                  ({formatLocalizedRewardText(cardData.version.reward_title, locale)})
                </span>
              </p>
            )}

            {redeemedRewards.length > 0 && (
              <div className="border-t border-zinc-100 pt-3 space-y-2">
                <p className="text-xs font-semibold text-[#171D2B]">
                  {isAr ? "الهدايا اللي خدتها" : "Rewards Claimed"}
                </p>
                <div className="space-y-1.5">
                  {redeemedRewards.slice(0, 5).map((rw) => (
                    <div key={rw.id} className="flex items-center justify-between text-xs text-[#526575]">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#16805D]" />
                        {formatLocalizedRewardText(rw.reward_title, locale)}
                      </span>
                      <span className="text-[11px] text-[#526575]">
                        {formatShortDate(rw.redeemed_at || rw.earned_at, locale)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        )}

        {/* Visit History & Ledger */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              {isAr ? "سجل الزيارات والنشاط" : "Visit & Activity History"}
            </h2>
          </div>

          {cardData.visits && cardData.visits.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500">
                {isAr ? "الزيارات المؤكدة" : "Confirmed Visits"}
              </p>
              <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-100 px-3">
                {cardData.visits.slice(0, 10).map((v) => (
                  <div key={v.id} className="flex items-center justify-between py-2 text-xs">
                    <div>
                      <p className="font-medium text-slate-800">
                        {isAr ? "زيارة مؤكدة" : "Confirmed Visit"}
                        {v.branch_name ? ` • ${v.branch_name}` : ""}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatDateTime(v.visited_at, locale)}
                      </p>
                    </div>
                    <Badge variant="success">+{v.stamps_awarded}</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          {cardData.history.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isAr ? "مفيش زيارات مسجلة لسه — امسح الكود عند أول زيارة." : "No visits recorded yet."}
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

        {/* Card Security, PIN & Compromised Link Rotation */}
        <Card className="p-5 space-y-3">
          <button
            type="button"
            onClick={() => setShowSecurityPanel((p) => !p)}
            className="flex w-full items-center justify-between text-start cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#123E5C]" />
              <div>
                <p className="text-sm font-semibold text-[#142431]">
                  {isAr ? "أمان البطاقة والاسترجاع" : "Card Security & Recovery"}
                </p>
                <p className="text-[11px] text-[#526575]">
                  {cardData.has_recovery_pin
                    ? isAr
                      ? "الرمز السري (PIN) مفعّل للاسترجاع من أي جهاز"
                      : "Recovery PIN is active"
                    : isAr
                      ? "عيّن رمز سري عشان متضيعش بطاقتك لو غيرت موبايلك"
                      : "Set a PIN to recover your card on a new device"}
                </p>
              </div>
            </div>
            <Badge variant={cardData.has_recovery_pin ? "success" : "neutral"}>
              {cardData.has_recovery_pin
                ? isAr
                  ? "مؤمّنة"
                  : "Protected"
                : isAr
                  ? "مطلوب"
                  : "Setup"}
            </Badge>
          </button>

          {showSecurityPanel && (
            <div className="border-t border-zinc-100 pt-3 space-y-4">
              {securityError && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                  {securityError}
                </div>
              )}
              {securityMessage && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
                  {securityMessage}
                </div>
              )}

              <form onSubmit={handleSetPin} className="space-y-2">
                <Label className="text-xs">
                  {cardData.has_recovery_pin
                    ? isAr
                      ? "تغيير الرمز السري (٤–٦ أرقام)"
                      : "Update Recovery PIN (4-6 digits)"
                    : isAr
                      ? "تعيين رمز سري للاسترجاع (٤–٦ أرقام)"
                      : "Set Recovery PIN (4-6 digits)"}
                </Label>
                <div className="flex gap-2">
                  <Input
                    type="password"
                    inputMode="numeric"
                    minLength={4}
                    maxLength={6}
                    dir="ltr"
                    placeholder="••••"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                  <Button type="submit" variant="outline" size="sm" disabled={securityBusy}>
                    <Lock className="h-3.5 w-3.5" />
                    <span>{isAr ? "حفظ" : "Save"}</span>
                  </Button>
                </div>
              </form>

              <div className="space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={handleGenerateBackupCode}
                  disabled={securityBusy}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>
                    {isAr
                      ? "إنشاء رمز استرجاع احتياطي"
                      : "Generate Backup Recovery Code"}
                  </span>
                </Button>
                {backupCode && (
                  <div className="rounded-xl border border-[#123E5C]/25 bg-[#123E5C]/5 p-3 text-center space-y-1">
                    <p className="text-[11px] text-[#123E5C]">
                      {isAr ? "رمز الاسترجاع الاحتياطي:" : "Backup Recovery Code:"}
                    </p>
                    <p className="font-mono text-sm font-bold text-[#142431]" dir="ltr">
                      {backupCode}
                    </p>
                  </div>
                )}
              </div>

              <div className="border-t border-zinc-100 pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  onClick={handleRotateLink}
                  disabled={securityBusy}
                >
                  <span>
                    {isAr
                      ? "تجديد رابط البطاقة وإلغاء الروابط القديمة"
                      : "Rotate Card Link & Revoke Old Links"}
                  </span>
                </Button>
              </div>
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

        {/* Discreet Platform Attribution (Outside Merchant Card Design) */}
        <footer className="pt-1 pb-4 text-center" dir="ltr">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5C6378] hover:text-[#6555DC] transition-colors"
          >
            <span>Powered by</span>
            <span className="font-bold text-[#6555DC]">RECALL</span>
          </Link>
        </footer>
      </div>
    </div>
  );
}
