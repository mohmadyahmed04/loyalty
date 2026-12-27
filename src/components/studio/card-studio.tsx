"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Eye,
  Loader2,
  Monitor,
  Palette,
  Redo2,
  RotateCcw,
  Save,
  Send,
  Sliders,
  Smartphone,
  Sparkles,
  Undo2,
  Upload,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  CARD_FONT_OPTIONS,
  CARD_LAYOUT_OPTIONS,
  CARD_RADIUS_OPTIONS,
  EMPTY_STAMP_STYLES,
  FILLED_STAMP_STYLES,
  GRADIENT_DIRECTIONS,
  PREVIEW_STATES,
  STAMP_ICONS,
  type CardDesignConfig,
  type LoyaltyOfferConfig,
  type PreviewCardState,
  type ProgramStatus,
} from "@/lib/loyalty/types";
import {
  buildHumanReadableOfferSummary,
  extractRulesFingerprint,
  loyaltyOfferConfigSchema,
} from "@/lib/loyalty/schemas";
import { MERCHANT_CARD_THEME_PRESETS } from "@/lib/loyalty/brand-themes";
import {
  STUDIO_COLOR_PALETTES,
  SYSTEM_CARD_TEMPLATES,
  personalizeTemplateDesign,
  resolvePreviewMetrics,
} from "@/lib/loyalty/templates";
import {
  duplicateProgramDraftAction,
  publishProgramAction,
  saveProgramDraftAction,
} from "@/actions/merchant";
import { prepareLogoUploadFile } from "@/lib/loyalty/client-image-upload";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { STAMP_ICON_LABELS, StampIcon } from "@/components/loyalty/stamp-icon";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/primitives";
import { PublishSuccessView } from "./publish-success-view";
import { StrategyQuestionnaire } from "@/components/loyalty/strategy-questionnaire";
import { RoiSimulator } from "@/components/loyalty/roi-simulator";
import { cn, slugifyText } from "@/lib/utils";

interface StudioSnapshot {
  design: CardDesignConfig;
  offer: LoyaltyOfferConfig;
}

interface CardStudioProps {
  locale: AppLocale;
  programId: string;
  organization: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
  };
  templateSlug: string | null;
  initialStatus: ProgramStatus;
  initialPublicSlug: string | null;
  activeVersionRulesHash: string | null;
  activeVersionRulesFingerprint: string | null;
  initialDesign: CardDesignConfig;
  initialOffer: LoyaltyOfferConfig;
  isOnboardingFlow?: boolean;
  initialFocusTab?: "design" | "offer";
  onPublishedRedirectTo?: string;
}

const PREVIEW_STATE_LABELS: Record<PreviewCardState, { en: string; ar: string }> = {
  new_customer: { en: "New Customer", ar: "عميل جديد" },
  partial: { en: "In Progress", ar: "قيد التجميع" },
  one_remaining: { en: "1 Visit Left", ar: "متبقي زيارة" },
  reward_ready: { en: "Reward Ready", ar: "المكافأة جاهزة" },
  reward_redeemed: { en: "Redeemed", ar: "تم الاستبدال" },
};

const FONT_LABELS: Record<CardDesignConfig["fontFamily"], string> = {
  plus_jakarta: "Plus Jakarta Sans",
  inter: "Inter",
  dm_sans: "DM Sans",
  playfair: "Playfair Display",
  cairo: "Cairo (Arabic)",
  ibm_plex_arabic: "IBM Plex Sans Arabic",
};

const LAYOUT_LABELS: Record<CardDesignConfig["cardLayout"], { en: string; ar: string }> = {
  classic_grid: { en: "Classic Grid", ar: "شبكة كلاسيكية" },
  minimal_row: { en: "Minimal Row", ar: "صف مبسط" },
  editorial_split: { en: "Editorial Split", ar: "تحريري مقسم" },
  compact_badge: { en: "Progress Bar", ar: "شريط تقدم" },
};

export function CardStudio({
  locale,
  programId,
  organization,
  templateSlug,
  initialStatus,
  initialPublicSlug,
  activeVersionRulesFingerprint,
  initialDesign,
  initialOffer,
  isOnboardingFlow = false,
  initialFocusTab = "design",
}: CardStudioProps) {
  const router = useRouter();
  const isAr = locale === "ar";

  const [snapshot, setSnapshot] = React.useState<StudioSnapshot>({
    design: initialDesign,
    offer: initialOffer,
  });
  const [undoStack, setUndoStack] = React.useState<StudioSnapshot[]>([]);
  const [redoStack, setRedoStack] = React.useState<StudioSnapshot[]>([]);

  const [previewState, setPreviewState] = React.useState<PreviewCardState>("partial");
  const [deviceMode, setDeviceMode] = React.useState<"phone" | "desktop">("phone");
  const [leftTab, setLeftTab] = React.useState<"brand" | "colors" | "stamps" | "layout">("brand");
  const [mobileSection, setMobileSection] = React.useState<"design" | "offer">(initialFocusTab);

  const [isDirty, setIsDirty] = React.useState(false);
  const [saveState, setSaveState] = React.useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [publishing, setPublishing] = React.useState(false);
  const [duplicating, setDuplicating] = React.useState(false);
  const [uploadingAsset, setUploadingAsset] = React.useState(false);

  const [programStatus, setProgramStatus] = React.useState<ProgramStatus>(initialStatus);
  const [requestedSlug, setRequestedSlug] = React.useState(
    initialPublicSlug || slugifyText(organization.slug || organization.name),
  );
  const [showPublishConfirmModal, setShowPublishConfirmModal] = React.useState(false);
  const [showStrategyModal, setShowStrategyModal] = React.useState(false);
  const [showFullPreviewModal, setShowFullPreviewModal] = React.useState(false);
  const [publishResult, setPublishResult] = React.useState<{
    versionNumber: number;
    publicSlug: string;
    enrollmentUrl: string;
  } | null>(null);

  // Unsaved changes protection
  React.useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  // Debounced autosave (1.5s after last change)
  React.useEffect(() => {
    if (!isDirty) return;
    const timer = setTimeout(async () => {
      setSaveState("saving");
      const res = await saveProgramDraftAction({
        programId,
        designConfig: snapshot.design,
        offerConfig: snapshot.offer,
      });
      if (res.ok) {
        setSaveState("saved");
        setSaveError(null);
        setIsDirty(false);
      } else {
        setSaveState("error");
        setSaveError(res.error);
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [isDirty, programId, snapshot]);

  function commitUpdate(updater: (prev: StudioSnapshot) => StudioSnapshot) {
    setSnapshot((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-39), prev]);
      setRedoStack([]);
      return next;
    });
    setIsDirty(true);
    setSaveState("idle");
  }

  function updateDesign(patch: Partial<CardDesignConfig>) {
    commitUpdate((prev) => ({
      ...prev,
      design: { ...prev.design, ...patch },
    }));
  }

  function updateOffer(patch: Partial<LoyaltyOfferConfig>) {
    commitUpdate((prev) => ({
      ...prev,
      offer: { ...prev.offer, ...patch },
    }));
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, snapshot]);
    setSnapshot(previous);
    setIsDirty(true);
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, snapshot]);
    setSnapshot(next);
    setIsDirty(true);
  }

  function handleResetToTemplate() {
    const sourceTpl =
      SYSTEM_CARD_TEMPLATES.find((t) => t.slug === templateSlug) ?? SYSTEM_CARD_TEMPLATES[0];
    commitUpdate(() => ({
      design: personalizeTemplateDesign(sourceTpl, {
        name: organization.name,
        logoUrl: organization.logoUrl,
      }),
      offer: sourceTpl.defaultOfferConfig,
    }));
  }

  async function handleManualSave() {
    setSaveState("saving");
    const res = await saveProgramDraftAction({
      programId,
      designConfig: snapshot.design,
      offerConfig: snapshot.offer,
    });
    if (res.ok) {
      setSaveState("saved");
      setSaveError(null);
      setIsDirty(false);
    } else {
      setSaveState("error");
      setSaveError(res.error);
    }
  }

  async function handleDuplicate() {
    setDuplicating(true);
    const res = await duplicateProgramDraftAction(programId);
    setDuplicating(false);
    if (res.ok) {
      router.push(`/merchant/cards/${res.programId}/editor`);
    } else {
      setSaveError(res.error);
    }
  }

  async function handleAssetUpload(file: File, kind: "logo" | "background") {
    setUploadingAsset(true);
    setSaveError(null);
    try {
      const optimized = await prepareLogoUploadFile(file, kind === "background" ? 1400 : 1024);
      const formData = new FormData();
      formData.append("file", optimized);
      formData.append("kind", kind);
      formData.append("organizationId", organization.id);

      const response = await fetch("/api/upload/logo", {
        method: "POST",
        body: formData,
      });
      const json = await response.json();
      if (!response.ok) {
        setSaveError(json.error || "Upload failed");
        return;
      }

      if (kind === "logo") {
        updateDesign({ logoUrl: json.url });
      } else {
        updateDesign({ backgroundImageUrl: json.url });
      }
    } catch {
      setSaveError("Upload failed");
    } finally {
      setUploadingAsset(false);
    }
  }

  const parsedOfferCheck = loyaltyOfferConfigSchema.safeParse(snapshot.offer);
  const currentRulesFingerprint = parsedOfferCheck.success
    ? extractRulesFingerprint(parsedOfferCheck.data)
    : null;
  const hasRuleChangesOnPublishedProgram =
    programStatus === "PUBLISHED" &&
    Boolean(activeVersionRulesFingerprint) &&
    currentRulesFingerprint !== activeVersionRulesFingerprint;

  function initiatePublish() {
    if (!parsedOfferCheck.success) {
      setSaveError(parsedOfferCheck.error.issues[0]?.message || "Please check offer fields");
      return;
    }
    setShowPublishConfirmModal(true);
  }

  async function executePublish() {
    setPublishing(true);
    setSaveError(null);
    const res = await publishProgramAction({
      programId,
      designConfig: snapshot.design,
      offerConfig: snapshot.offer,
      requestedSlug,
    });
    setPublishing(false);

    if (!res.ok) {
      setSaveError(res.error);
      return;
    }

    setShowPublishConfirmModal(false);
    setIsDirty(false);
    setProgramStatus("PUBLISHED");
    setPublishResult({
      versionNumber: res.versionNumber,
      publicSlug: res.publicSlug,
      enrollmentUrl: res.enrollmentUrl,
    });
  }

  if (publishResult) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] px-4 py-10 sm:px-6 lg:px-8">
        <PublishSuccessView
          locale={locale}
          businessName={snapshot.design.businessName}
          programName={snapshot.offer.programName}
          rewardTitle={snapshot.offer.rewardTitle}
          enrollmentUrl={publishResult.enrollmentUrl}
          publicSlug={publishResult.publicSlug}
          versionNumber={publishResult.versionNumber}
          logoUrl={snapshot.design.logoUrl}
          accentColor={snapshot.design.accentColor}
        />
      </div>
    );
  }

  const previewMetrics = resolvePreviewMetrics(
    previewState,
    snapshot.offer.requiredVisits || 8,
    Boolean(snapshot.offer.welcomeStamp),
  );

  const offerExplanation = buildHumanReadableOfferSummary(snapshot.offer, locale);

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F5F7]">
      {/* Studio Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white px-3 py-2.5 sm:px-5">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {!isOnboardingFlow && (
              <Button asChild variant="ghost" size="icon" title="Back to My Cards">
                <Link href="/merchant/cards">
                  <ArrowLeft className="h-4 w-4" />
                </Link>
              </Button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-slate-900 truncate max-w-[180px] sm:max-w-xs">
                  {snapshot.offer.programName || "Untitled Loyalty Card"}
                </h1>
                <Badge variant={programStatus === "PUBLISHED" ? "success" : "neutral"}>
                  {programStatus}
                </Badge>
              </div>
              <p className="text-[11px] text-slate-500">
                {saveState === "saving"
                  ? isAr
                    ? "جاري الحفظ التلقائي..."
                    : "Saving draft..."
                  : saveState === "saved"
                    ? isAr
                      ? "تم الحفظ"
                      : "All changes saved"
                    : isDirty
                      ? isAr
                        ? "تغييرات غير محفوظة"
                        : "Unsaved edits"
                      : isAr
                        ? "جاهز للتحرير"
                        : "Ready"}
              </p>
            </div>
          </div>

          {/* Center / Right Studio Tools */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden md:flex items-center gap-1 border-e border-zinc-200 pe-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Undo"
              >
                <Undo2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="Redo"
              >
                <Redo2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetToTemplate}
                title="Reset to template"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{isAr ? "إعادة ضبط" : "Reset"}</span>
              </Button>
              {!isOnboardingFlow && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleDuplicate}
                  disabled={duplicating}
                  title="Duplicate draft"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">{isAr ? "نسخ" : "Duplicate"}</span>
                </Button>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowFullPreviewModal(true)}
            >
              <Eye className="h-4 w-4" />
              <span className="hidden sm:inline">{isAr ? "معاينة" : "Preview"}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleManualSave}
              disabled={saveState === "saving"}
            >
              {saveState === "saving" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">{isAr ? "حفظ المسودة" : "Save Draft"}</span>
            </Button>

            <Button type="button" variant="primary" size="sm" onClick={initiatePublish}>
              <Send className="h-4 w-4" />
              <span>{isAr ? "شغّل البرنامج" : "Activate Program"}</span>
            </Button>
          </div>
        </div>

        {saveError && (
          <div className="mx-auto mt-2 max-w-[1600px] rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
            {saveError}
          </div>
        )}
      </header>

      {/* Main Studio 3-Column Desktop Workspace / Mobile Stacked */}
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 lg:grid-cols-12">
        {/* LEFT SIDEBAR: Design Controls (Desktop) */}
        <aside className="order-2 lg:order-1 lg:col-span-4 xl:col-span-3 border-e border-zinc-200 bg-white p-4 overflow-y-auto">
          {/* Mobile Tab Switcher between Design and Offer */}
          <div className="mb-4 flex gap-2 lg:hidden">
            <Button
              type="button"
              variant={mobileSection === "design" ? "default" : "outline"}
              size="sm"
              className="flex-1"
              onClick={() => setMobileSection("design")}
            >
              <Palette className="h-3.5 w-3.5" />
              {isAr ? "التصميم" : "Card Design"}
            </Button>
            <Button
              type="button"
              variant={mobileSection === "offer" ? "default" : "outline"}
              size="sm"
              className="flex-1"
              onClick={() => setMobileSection("offer")}
            >
              <Sliders className="h-3.5 w-3.5" />
              {isAr ? "العرض والمكافأة" : "Loyalty Offer"}
            </Button>
          </div>

          <div className={cn(mobileSection !== "design" && "hidden lg:block")}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {isAr ? "محرر التصميم" : "Visual Design"}
              </h2>
              <div className="flex lg:hidden gap-1">
                <Button type="button" variant="ghost" size="icon" onClick={handleUndo} disabled={!undoStack.length}>
                  <Undo2 className="h-3.5 w-3.5" />
                </Button>
                <Button type="button" variant="ghost" size="icon" onClick={handleRedo} disabled={!redoStack.length}>
                  <Redo2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <Tabs value={leftTab} onValueChange={(v) => setLeftTab(v as typeof leftTab)}>
              <TabsList className="grid w-full grid-cols-4 mb-4">
                <TabsTrigger value="brand">{isAr ? "الهوية" : "Brand"}</TabsTrigger>
                <TabsTrigger value="colors">{isAr ? "الألوان" : "Colors"}</TabsTrigger>
                <TabsTrigger value="stamps">{isAr ? "الأختام" : "Stamps"}</TabsTrigger>
                <TabsTrigger value="layout">{isAr ? "التخطيط" : "Layout"}</TabsTrigger>
              </TabsList>

              <TabsContent value="brand" className="space-y-4">
                <div className="space-y-1.5">
                  <Label>{isAr ? "اسم النشاط التجاري" : "Business Name"}</Label>
                  <Input
                    value={snapshot.design.businessName}
                    onChange={(e) => updateDesign({ businessName: e.target.value })}
                    maxLength={80}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>{isAr ? "عنوان البطاقة" : "Card Title"}</Label>
                  <Input
                    value={snapshot.design.cardTitle}
                    onChange={(e) => updateDesign({ cardTitle: e.target.value })}
                    maxLength={60}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>{isAr ? "الشعار" : "Business Logo"}</Label>
                  <div className="flex items-center gap-2">
                    <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-zinc-100">
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {uploadingAsset
                          ? isAr
                            ? "جاري الرفع..."
                            : "Uploading..."
                          : isAr
                            ? "رفع شعار (PNG/JPG/SVG)"
                            : "Upload Logo"}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        className="hidden"
                        disabled={uploadingAsset}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleAssetUpload(file, "logo");
                        }}
                      />
                    </label>
                    {snapshot.design.logoUrl && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => updateDesign({ logoUrl: null })}
                      >
                        {isAr ? "إزالة" : "Remove"}
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>{isAr ? "رسالة ترحيبية" : "Custom Welcome Message"}</Label>
                  <Input
                    value={snapshot.design.welcomeMessage}
                    onChange={(e) => updateDesign({ welcomeMessage: e.target.value })}
                    maxLength={120}
                    placeholder="Your daily ritual pays off."
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>{isAr ? "وصف شارة المكافأة" : "Card Reward Label"}</Label>
                  <Input
                    value={snapshot.design.rewardBadgeText}
                    onChange={(e) => updateDesign({ rewardBadgeText: e.target.value })}
                    maxLength={80}
                    placeholder={snapshot.offer.rewardTitle}
                  />
                </div>
              </TabsContent>

              <TabsContent value="colors" className="space-y-4">
                <div>
                  <Label className="mb-2 block">
                    {isAr ? "ثيمات جاهزة لكارت محلك" : "Curated Card Themes"}
                  </Label>
                  <div className="grid grid-cols-4 gap-2">
                    {MERCHANT_CARD_THEME_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          updateDesign({
                            backgroundColor: p.backgroundColor,
                            gradientColor: p.gradientColor,
                            primaryTextColor: p.primaryTextColor,
                            secondaryTextColor: p.secondaryTextColor,
                            accentColor: p.accentColor,
                          })
                        }
                        className="group flex flex-col items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-white p-1.5 transition-all duration-[180ms] hover:border-[var(--brand-primary)] hover:-translate-y-0.5 cursor-pointer"
                        title={isAr ? p.nameAr : p.nameEn}
                      >
                        <div
                          className="h-7 w-full rounded-lg border border-black/10"
                          style={{
                            background: `linear-gradient(135deg, ${p.backgroundColor} 55%, ${p.accentColor} 55%)`,
                          }}
                        />
                        <span className="text-[10px] font-medium text-[var(--muted-foreground)] truncate w-full text-center">
                          {isAr ? p.nameAr.split(" ")[0] : p.nameEn.split(" ")[0]}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <ColorField
                    label={isAr ? "الخلفية" : "Background"}
                    value={snapshot.design.backgroundColor}
                    onChange={(v) => updateDesign({ backgroundColor: v })}
                  />
                  <ColorField
                    label={isAr ? "لون التمييز" : "Accent Color"}
                    value={snapshot.design.accentColor}
                    onChange={(v) => updateDesign({ accentColor: v })}
                  />
                  <ColorField
                    label={isAr ? "النص الأساسي" : "Primary Text"}
                    value={snapshot.design.primaryTextColor}
                    onChange={(v) => updateDesign({ primaryTextColor: v })}
                  />
                  <ColorField
                    label={isAr ? "النص الثانوي" : "Secondary Text"}
                    value={snapshot.design.secondaryTextColor}
                    onChange={(v) => updateDesign({ secondaryTextColor: v })}
                  />
                </div>

                <div className="rounded-xl border border-zinc-200 p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>{isAr ? "تدرج الخلفية" : "Gradient Background"}</Label>
                    <Switch
                      checked={snapshot.design.gradientEnabled}
                      onCheckedChange={(checked) => updateDesign({ gradientEnabled: checked })}
                    />
                  </div>
                  {snapshot.design.gradientEnabled && (
                    <div className="grid grid-cols-2 gap-2">
                      <ColorField
                        label={isAr ? "لون التدرج" : "End Color"}
                        value={snapshot.design.gradientColor}
                        onChange={(v) => updateDesign({ gradientColor: v })}
                      />
                      <div className="space-y-1">
                        <Label>{isAr ? "الاتجاه" : "Direction"}</Label>
                        <select
                          className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-2 text-xs text-slate-800"
                          value={snapshot.design.gradientDirection}
                          onChange={(e) =>
                            updateDesign({
                              gradientDirection: e.target
                                .value as CardDesignConfig["gradientDirection"],
                            })
                          }
                        >
                          {GRADIENT_DIRECTIONS.map((dir) => (
                            <option key={dir} value={dir}>
                              {dir === "to_br" ? "Diagonal" : dir === "to_r" ? "Horizontal" : "Vertical"}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>{isAr ? "صورة خلفية (اختياري)" : "Background Image (optional)"}</Label>
                  <div className="flex items-center gap-2">
                    <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-zinc-100">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{isAr ? "رفع صورة خلفية" : "Upload Background"}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingAsset}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleAssetUpload(file, "background");
                        }}
                      />
                    </label>
                    {snapshot.design.backgroundImageUrl && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => updateDesign({ backgroundImageUrl: null })}
                      >
                        {isAr ? "حذف" : "Clear"}
                      </Button>
                    )}
                  </div>
                  {snapshot.design.backgroundImageUrl && (
                    <div className="space-y-1">
                      <Label>
                        {isAr ? "تعتيم الخلفية" : "Overlay Opacity"} (
                        {Math.round(snapshot.design.backgroundOverlayOpacity * 100)}%)
                      </Label>
                      <input
                        type="range"
                        min={0.1}
                        max={0.85}
                        step={0.05}
                        value={snapshot.design.backgroundOverlayOpacity}
                        onChange={(e) =>
                          updateDesign({ backgroundOverlayOpacity: Number(e.target.value) })
                        }
                        className="w-full accent-indigo-600"
                      />
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="stamps" className="space-y-4">
                <div className="space-y-2">
                  <Label>{isAr ? "أيقونة الختم" : "Stamp Icon"}</Label>
                  <div className="grid grid-cols-5 gap-2">
                    {STAMP_ICONS.map((iconKey) => {
                      const active = snapshot.design.stampIcon === iconKey;
                      return (
                        <button
                          key={iconKey}
                          type="button"
                          onClick={() => updateDesign({ stampIcon: iconKey })}
                          className={cn(
                            "flex flex-col items-center justify-center gap-1 rounded-xl border p-2 text-[10px] transition-colors cursor-pointer",
                            active
                              ? "border-indigo-600 bg-indigo-50 text-indigo-700 font-semibold"
                              : "border-zinc-200 bg-white text-slate-600 hover:bg-zinc-50",
                          )}
                          title={STAMP_ICON_LABELS[iconKey][locale]}
                        >
                          <StampIcon icon={iconKey} className="h-4 w-4" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>{isAr ? "أيقونة المكافأة" : "Reward Icon"}</Label>
                  <div className="grid grid-cols-5 gap-2">
                    {STAMP_ICONS.map((iconKey) => {
                      const active = snapshot.design.rewardIcon === iconKey;
                      return (
                        <button
                          key={iconKey}
                          type="button"
                          onClick={() => updateDesign({ rewardIcon: iconKey })}
                          className={cn(
                            "flex items-center justify-center rounded-xl border p-2 transition-colors cursor-pointer",
                            active
                              ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                              : "border-zinc-200 bg-white text-slate-600 hover:bg-zinc-50",
                          )}
                          title={STAMP_ICON_LABELS[iconKey][locale]}
                        >
                          <StampIcon icon={iconKey} className="h-4 w-4" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>{isAr ? "شكل الختم المكتمل" : "Filled Stamp Appearance"}</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {FILLED_STAMP_STYLES.map((style) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() => updateDesign({ filledStampStyle: style })}
                        className={cn(
                          "rounded-lg border px-3 py-2 text-xs font-medium capitalize cursor-pointer",
                          snapshot.design.filledStampStyle === style
                            ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                            : "border-zinc-200 bg-white text-slate-700",
                        )}
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>{isAr ? "شكل الختم الفارغ" : "Empty Stamp Appearance"}</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {EMPTY_STAMP_STYLES.map((style) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() => updateDesign({ emptyStampStyle: style })}
                        className={cn(
                          "rounded-lg border px-2 py-2 text-xs font-medium capitalize cursor-pointer",
                          snapshot.design.emptyStampStyle === style
                            ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                            : "border-zinc-200 bg-white text-slate-700",
                        )}
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="layout" className="space-y-4">
                <div className="space-y-1.5">
                  <Label>{isAr ? "تخطيط البطاقة" : "Card Layout"}</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {CARD_LAYOUT_OPTIONS.map((layout) => (
                      <button
                        key={layout}
                        type="button"
                        onClick={() => updateDesign({ cardLayout: layout })}
                        className={cn(
                          "rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer text-start",
                          snapshot.design.cardLayout === layout
                            ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                            : "border-zinc-200 bg-white text-slate-700",
                        )}
                      >
                        {LAYOUT_LABELS[layout][locale]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>{isAr ? "استدارة الحواف" : "Corner Radius"}</Label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {CARD_RADIUS_OPTIONS.map((rad) => (
                      <button
                        key={rad}
                        type="button"
                        onClick={() => updateDesign({ cardRadius: rad })}
                        className={cn(
                          "rounded-lg border py-2 text-xs font-medium uppercase cursor-pointer",
                          snapshot.design.cardRadius === rad
                            ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                            : "border-zinc-200 bg-white text-slate-700",
                        )}
                      >
                        {rad}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>{isAr ? "الخط المستخدم" : "Typography"}</Label>
                  <select
                    className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-slate-800"
                    value={snapshot.design.fontFamily}
                    onChange={(e) =>
                      updateDesign({
                        fontFamily: e.target.value as CardDesignConfig["fontFamily"],
                      })
                    }
                  >
                    {CARD_FONT_OPTIONS.map((font) => (
                      <option key={font} value={font}>
                        {FONT_LABELS[font]}
                      </option>
                    ))}
                  </select>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </aside>

        {/* CENTER CANVAS: Interactive Live Card Preview */}
        <main className="order-1 lg:order-2 lg:col-span-4 xl:col-span-6 flex flex-col items-center justify-start px-4 py-6 sm:px-6 lg:py-8">
          {/* Preview State Switcher + Device Frame Toggle */}
          <div className="mb-5 flex w-full max-w-xl flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1">
              {PREVIEW_STATES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPreviewState(st)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                    previewState === st
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-zinc-100",
                  )}
                >
                  {PREVIEW_STATE_LABELS[st][locale]}
                </button>
              ))}
            </div>

            <div className="hidden sm:flex items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setDeviceMode("phone")}
                className={cn(
                  "rounded-lg p-1.5 cursor-pointer",
                  deviceMode === "phone" ? "bg-indigo-50 text-indigo-700" : "text-slate-500",
                )}
                title="Smartphone frame"
              >
                <Smartphone className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeviceMode("desktop")}
                className={cn(
                  "rounded-lg p-1.5 cursor-pointer",
                  deviceMode === "desktop" ? "bg-indigo-50 text-indigo-700" : "text-slate-500",
                )}
                title="Card focus"
              >
                <Monitor className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Interactive Card Stage */}
          {deviceMode === "phone" ? (
            <div className="w-full max-w-[380px] rounded-[42px] border-[8px] border-slate-900 bg-white p-3.5 shadow-2xl">
              <div className="mx-auto mb-3 h-5 w-24 rounded-full bg-slate-900" />
              <div className="space-y-3">
                <LoyaltyCardPreview
                  design={snapshot.design}
                  offer={snapshot.offer}
                  filledStamps={previewMetrics.filledStamps}
                  availableRewardsCount={previewMetrics.availableRewards}
                  justRedeemed={previewMetrics.justRedeemed}
                  customerFirstName={previewState === "new_customer" ? undefined : "Sara"}
                  locale={locale}
                />
                <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-slate-600 space-y-1">
                  <p className="font-semibold text-slate-900">{snapshot.offer.offerTitle}</p>
                  <p className="text-[11px] leading-relaxed">{offerExplanation}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-md space-y-4">
              <LoyaltyCardPreview
                design={snapshot.design}
                offer={snapshot.offer}
                filledStamps={previewMetrics.filledStamps}
                availableRewardsCount={previewMetrics.availableRewards}
                justRedeemed={previewMetrics.justRedeemed}
                customerFirstName={previewState === "new_customer" ? undefined : "Sara"}
                locale={locale}
              />
              <div className="rounded-2xl border border-zinc-200 bg-white p-4 text-xs text-slate-600 shadow-xs">
                <p className="font-semibold text-slate-900">{snapshot.offer.offerTitle}</p>
                <p className="mt-1">{offerExplanation}</p>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT SIDEBAR: Loyalty Offer Configuration */}
        <aside
          className={cn(
            "order-3 lg:col-span-4 xl:col-span-3 border-s border-zinc-200 bg-white p-4 overflow-y-auto space-y-4",
            mobileSection !== "offer" && "hidden lg:block",
          )}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {isAr ? "إعداد العرض والمكافأة" : "Loyalty Offer Builder"}
            </h2>
            <Sparkles className="h-4 w-4 text-indigo-600" />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full border-[#123E5C]/25 bg-[#123E5C]/5 text-[#123E5C] hover:bg-[#123E5C]/10"
            onClick={() => setShowStrategyModal(true)}
          >
            <Sparkles className="h-3.5 w-3.5 text-[#E4AD45]" />
            <span>
              {isAr
                ? "استبيان الاستراتيجية ومحاكي الربحية"
                : "Strategy Guide & ROI Simulator"}
            </span>
          </Button>

          {hasRuleChangesOnPublishedProgram && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {isAr ? "تعديل قواعد المكافأة" : "Rule change detected"}
                </p>
                <p className="mt-0.5 text-[11px]">
                  {isAr
                    ? "نشر تغييرات عدد الزيارات أو المكافأة سينشئ إصداراً جديداً مع حماية تقدم العملاء الحاليين."
                    : "Publishing rule changes creates a new program version. Existing customers keep their progress and earned rewards."}
                </p>
              </div>
            </div>
          )}

          {/* Auto-generated explanation */}
          <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-3 text-xs text-indigo-950">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
              {isAr ? "ملخص القاعدة للعملاء" : "Customer Offer Summary"}
            </p>
            <p className="mt-1 font-medium leading-relaxed">{offerExplanation}</p>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>{isAr ? "سمّي برنامجك" : "Program Name"}</Label>
              <Input
                value={snapshot.offer.programName}
                onChange={(e) => updateOffer({ programName: e.target.value })}
                maxLength={80}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "عنوان العرض" : "Offer Headline"}</Label>
              <Input
                value={snapshot.offer.offerTitle}
                onChange={(e) => updateOffer({ offerTitle: e.target.value })}
                maxLength={100}
                placeholder={isAr ? "بعد 5 زيارات، مشروب مجاني" : "After 5 visits, get a free drink"}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "تحب تكافئ زباينك إزاي؟" : "How do you want to reward customers?"}</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateOffer({
                      programType: "VISITS",
                      requiredVisits:
                        snapshot.offer.requiredVisits > 30 ? 6 : snapshot.offer.requiredVisits,
                    })
                  }
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-start transition cursor-pointer",
                    (snapshot.offer.programType ?? "VISITS") === "VISITS"
                      ? "border-[#6555DC] bg-[#6555DC]/8 text-[#6555DC]"
                      : "border-[#E5E7EF] bg-white text-[#5C6378] hover:bg-[#F7F7FA]",
                  )}
                >
                  <span className="block text-xs font-bold">
                    {isAr ? "كل زيارة تتحسب" : "Count Every Visit"}
                  </span>
                  <span className="block text-[10px] opacity-80 mt-0.5">
                    {isAr ? "اجمع زيارات وخد هدية." : "Collect visits, earn a gift."}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateOffer({
                      programType: "POINTS",
                      pointsEarningMode: snapshot.offer.pointsEarningMode ?? "PER_PURCHASE",
                      pointsPerUnit: snapshot.offer.pointsPerUnit ?? 1,
                      egpPerPoint: snapshot.offer.egpPerPoint ?? 10,
                      requiredVisits:
                        snapshot.offer.requiredVisits < 20 ? 100 : snapshot.offer.requiredVisits,
                    })
                  }
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-start transition cursor-pointer",
                    snapshot.offer.programType === "POINTS"
                      ? "border-[#6555DC] bg-[#6555DC]/8 text-[#6555DC]"
                      : "border-[#E5E7EF] bg-white text-[#5C6378] hover:bg-[#F7F7FA]",
                  )}
                >
                  <span className="block text-xs font-bold">
                    {isAr ? "كل جنيه يجيب نقاط" : "Points per Purchase"}
                  </span>
                  <span className="block text-[10px] opacity-80 mt-0.5">
                    {isAr ? "تشتري أكتر، تجمع نقاط أكتر." : "Spend more, earn more points."}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>
                  {snapshot.offer.programType === "POINTS"
                    ? isAr
                      ? "كام نقطة عشان الهدية؟"
                      : "Points for Reward"
                    : isAr
                      ? "بعد كام زيارة؟"
                      : "Visits for Reward"}
                </Label>
                <Input
                  type="number"
                  min={2}
                  max={snapshot.offer.programType === "POINTS" ? 100000 : 30}
                  value={snapshot.offer.requiredVisits}
                  onChange={(e) => {
                    const maxVal = snapshot.offer.programType === "POINTS" ? 100000 : 30;
                    updateOffer({
                      requiredVisits: Math.min(maxVal, Math.max(2, Number(e.target.value) || 2)),
                    });
                  }}
                />
              </div>

              {snapshot.offer.programType === "POINTS" ? (
                <div className="space-y-1.5">
                  <Label>{isAr ? "ج.م لكل نقطة" : "EGP per Point"}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={10000}
                    value={snapshot.offer.egpPerPoint ?? 10}
                    onChange={(e) =>
                      updateOffer({
                        egpPerPoint: Math.min(10000, Math.max(1, Number(e.target.value) || 10)),
                      })
                    }
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label>{isAr ? "الأختام لكل زيارة" : "Stamps / Visit"}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={snapshot.offer.stampsPerVisit}
                    onChange={(e) =>
                      updateOffer({
                        stampsPerVisit: Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                      })
                    }
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "اسم المكافأة" : "Reward Title"}</Label>
              <Input
                value={snapshot.offer.rewardTitle}
                onChange={(e) => updateOffer({ rewardTitle: e.target.value })}
                maxLength={80}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "وصف المكافأة" : "Reward Description"}</Label>
              <Textarea
                value={snapshot.offer.rewardDescription}
                onChange={(e) => updateOffer({ rewardDescription: e.target.value })}
                maxLength={240}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{isAr ? "الحد الأدنى للشراء (اختياري)" : "Min. Spend (optional)"}</Label>
                <Input
                  type="number"
                  min={0}
                  placeholder="—"
                  value={snapshot.offer.minimumPurchaseAmount ?? ""}
                  onChange={(e) =>
                    updateOffer({
                      minimumPurchaseAmount: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label>{isAr ? "صلاحية المكافأة (أيام)" : "Expiry (days)"}</Label>
                <Input
                  type="number"
                  min={1}
                  max={3650}
                  placeholder="90"
                  value={snapshot.offer.rewardExpirationDays ?? ""}
                  onChange={(e) =>
                    updateOffer({
                      rewardExpirationDays: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-zinc-200 p-3">
              <div>
                <Label>{isAr ? "ختم ترحيبي عند التسجيل" : "Welcome Bonus Stamp"}</Label>
                <p className="text-[11px] text-slate-500">
                  {isAr ? "يمنح العميل ١ ختم تلقائياً فور الانضمام" : "Grant 1 free stamp upon signup"}
                </p>
              </div>
              <Switch
                checked={snapshot.offer.welcomeStamp}
                onCheckedChange={(checked) => updateOffer({ welcomeStamp: checked })}
              />
            </div>

            <div className="space-y-2 rounded-xl border border-zinc-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <Label>{isAr ? "الفاصل الزمني بين الزيارات (بالدقائق)" : "Visit Cooldown (minutes)"}</Label>
                <span className="text-[11px] font-mono text-slate-500">
                  {(snapshot.offer.visitCooldownMinutes ?? 0) === 0
                    ? isAr
                      ? "بدون فاصل"
                      : "None"
                    : `${snapshot.offer.visitCooldownMinutes}m`}
                </span>
              </div>
              <Input
                type="number"
                min={0}
                max={43200}
                value={snapshot.offer.visitCooldownMinutes ?? 0}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(43200, Math.floor(Number(e.target.value) || 0)));
                  updateOffer({ visitCooldownMinutes: val });
                }}
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  { mins: 0, ar: "مفتوح", en: "Off" },
                  { mins: 60, ar: "ساعة", en: "1h" },
                  { mins: 720, ar: "١٢ ساعة", en: "12h" },
                  { mins: 1440, ar: "٢٤ ساعة", en: "24h" },
                ].map((preset) => (
                  <button
                    key={preset.mins}
                    type="button"
                    onClick={() => updateOffer({ visitCooldownMinutes: preset.mins })}
                    className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                      (snapshot.offer.visitCooldownMinutes ?? 0) === preset.mins
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-zinc-200 bg-white text-slate-600 hover:bg-zinc-50"
                    }`}
                  >
                    {isAr ? preset.ar : preset.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "الشروط والأحكام" : "Terms & Conditions"}</Label>
              <Textarea
                value={snapshot.offer.termsAndConditions}
                onChange={(e) => updateOffer({ termsAndConditions: e.target.value })}
                maxLength={1000}
              />
            </div>
          </div>
        </aside>
      </div>

      {/* Strategy Questionnaire & ROI Simulator Modal */}
      <Dialog open={showStrategyModal} onOpenChange={setShowStrategyModal}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogTitle>
            {isAr
              ? "محرك استراتيجية الولاء واقتصاديات المكافأة"
              : "Loyalty Strategy & Reward Economics"}
          </DialogTitle>
          <DialogDescription>
            {isAr
              ? "استخدم الاستبيان ومحاكي العائد لاختيار عدد زيارات ومكافأة متوازنة مع هوامش ربحك."
              : "Use the optional questionnaire and ROI simulator to pick a sustainable visit threshold and reward."}
          </DialogDescription>
          <div className="mt-4 space-y-5">
            <StrategyQuestionnaire
              locale={locale}
              onApplyRecommendation={(rec) => {
                updateOffer({
                  programName: isAr ? rec.programNameAr : rec.programNameEn,
                  offerTitle: isAr ? rec.offerTitleAr : rec.offerTitleEn,
                  rewardTitle: isAr ? rec.rewardTitleAr : rec.rewardTitleEn,
                  rewardDescription: isAr ? rec.rewardDescriptionAr : rec.rewardDescriptionEn,
                  requiredVisits: rec.requiredVisits,
                  stampsPerVisit: rec.stampsPerVisit,
                });
                setShowStrategyModal(false);
              }}
            />
            <RoiSimulator
              locale={locale}
              initialRequiredVisits={snapshot.offer.requiredVisits}
              onChangeRequiredVisits={(v) => updateOffer({ requiredVisits: v })}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Publish Confirmation Dialog (with Rules-Change Warning + Custom Slug) */}
      <Dialog open={showPublishConfirmModal} onOpenChange={setShowPublishConfirmModal}>
        <DialogContent>
          <DialogTitle>
            {isAr ? "تأكيد نشر برنامج الولاء" : "Publish Loyalty Program"}
          </DialogTitle>
          <DialogDescription>
            {isAr
              ? "سيؤدي النشر إلى تفعيل رابط التسجيل العام ورمز QR وماسح الموظفين فوراً."
              : "Publishing activates your public customer enrollment page, QR code, and staff scanner immediately."}
          </DialogDescription>

          <div className="mt-4 space-y-4">
            {hasRuleChangesOnPublishedProgram && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {isAr ? "تحذير تغيير قواعد المكافأة" : "Business Rules Change Warning"}
                  </p>
                  <p className="mt-1 leading-relaxed">
                    {isAr
                      ? "تغيير عدد الزيارات أو المكافأة سينشئ إصداراً جديداً للبرنامج. لن يتم حذف أي مكافآت مكتسبة أو تقدم حالي للعملاء المسجلين."
                      : "You modified reward thresholds or terms. Publishing will create a new program version without removing earned rewards or invalidating existing customer progress."}
                  </p>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-slate-700 space-y-1">
              <p className="font-semibold text-slate-900">{snapshot.offer.programName}</p>
              <p>{offerExplanation}</p>
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "الرابط العام المخصص" : "Public Enrollment URL Slug"}</Label>
              <div className="flex items-center rounded-lg border border-zinc-200 bg-white overflow-hidden">
                <span className="bg-zinc-50 px-3 py-2 text-xs text-slate-500 border-e border-zinc-200">
                  /join/
                </span>
                <input
                  type="text"
                  value={requestedSlug}
                  onChange={(e) => setRequestedSlug(slugifyText(e.target.value))}
                  disabled={Boolean(initialPublicSlug)}
                  className="flex-1 px-3 py-2 text-sm text-slate-900 focus:outline-none disabled:bg-zinc-50 disabled:text-slate-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowPublishConfirmModal(false)}
              >
                {isAr ? "إلغاء" : "Cancel"}
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={executePublish}
                disabled={publishing}
              >
                {publishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {isAr ? "تأكيد ونشر الآن" : "Confirm & Publish"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Customer Experience Preview Modal */}
      <Dialog open={showFullPreviewModal} onOpenChange={setShowFullPreviewModal}>
        <DialogContent className="max-w-md">
          <DialogTitle>
            {isAr ? "معاينة تجربة العميل" : "Customer Experience Preview"}
          </DialogTitle>
          <DialogDescription>
            {isAr
              ? "هكذا تظهر بطاقتك الرقمية على هاتف العميل."
              : "Live preview of how your loyalty card renders on a customer's smartphone."}
          </DialogDescription>
          <div className="mt-4 space-y-4">
            <LoyaltyCardPreview
              design={snapshot.design}
              offer={snapshot.offer}
              filledStamps={previewMetrics.filledStamps}
              availableRewardsCount={previewMetrics.availableRewards}
              justRedeemed={previewMetrics.justRedeemed}
              customerFirstName="Customer"
              locale={locale}
            />
            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-xs text-slate-600">
              <p className="font-semibold text-slate-800">{offerExplanation}</p>
              {snapshot.offer.termsAndConditions && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {snapshot.offer.termsAndConditions}
                </p>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div className="flex h-9 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <span className="font-mono text-[11px] text-slate-600 uppercase">{value}</span>
      </div>
    </div>
  );
}
