"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  Palette,
  Printer,
  QrCode,
  RotateCcw,
  Share2,
  ShieldCheck,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import type {
  BusinessCategory,
  CardDesignConfig,
  LoyaltyOfferConfig,
  ProgramStatus,
} from "@/lib/loyalty/types";
import {
  buildBrandedQrSvg,
  buildEnrollmentUrlWithSource,
  buildSmartQrCopy,
  evaluateQrDesignSafety,
  formatLocalizedRewardText,
  getDefaultQrTemplateForCategory,
  inheritMerchantBrandPalette,
  inlineImageAsDataUrl,
  POSTER_FORMAT_SPECS,
  QR_CTA_OPTIONS,
  QR_SOURCE_OPTIONS,
  QR_TEMPLATES,
  QR_VISUAL_STYLES,
  type QrAttributionSource,
  type QrFinderStyle,
  type QrModuleStyle,
  type QrPreviewFormat,
  type QrTemplateId,
  type QrVisualStyleId,
} from "@/lib/qr/smart-qr-engine";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

interface SmartQrStudioProps {
  locale: AppLocale;
  appBaseUrl: string;
  organization: {
    id: string;
    name: string;
    category: BusinessCategory;
    logoUrl: string | null;
  };
  program: {
    id: string;
    name: string;
    status: ProgramStatus;
    publicSlug: string | null;
    design: CardDesignConfig;
    offer: LoyaltyOfferConfig;
  };
  subscriptionOperational: boolean;
}

interface StoredQrDraft {
  templateId: QrTemplateId;
  headline: string;
  rewardCopy: string;
  rewardRuleKey?: string;
  ctaText: string;
  qrForeground: string;
  qrBackground: string;
  accentColor: string;
  moduleStyle: QrModuleStyle;
  finderStyle: QrFinderStyle;
  showLogo: boolean;
  logoScalePct: number;
  source: QrAttributionSource;
}

const FORMAT_OPTIONS: Array<{
  id: QrPreviewFormat;
  labelAr: string;
  labelEn: string;
}> = [
  { id: "countertop", labelAr: POSTER_FORMAT_SPECS.countertop.labelAr, labelEn: POSTER_FORMAT_SPECS.countertop.labelEn },
  { id: "poster_a4", labelAr: POSTER_FORMAT_SPECS.poster_a4.labelAr, labelEn: POSTER_FORMAT_SPECS.poster_a4.labelEn },
  { id: "poster_a5", labelAr: POSTER_FORMAT_SPECS.poster_a5.labelAr, labelEn: POSTER_FORMAT_SPECS.poster_a5.labelEn },
  { id: "square_1080x1080", labelAr: POSTER_FORMAT_SPECS.square_1080x1080.labelAr, labelEn: POSTER_FORMAT_SPECS.square_1080x1080.labelEn },
  { id: "story_1080x1920", labelAr: POSTER_FORMAT_SPECS.story_1080x1920.labelAr, labelEn: POSTER_FORMAT_SPECS.story_1080x1920.labelEn },
  { id: "table_tent", labelAr: POSTER_FORMAT_SPECS.table_tent.labelAr, labelEn: POSTER_FORMAT_SPECS.table_tent.labelEn },
  { id: "standalone", labelAr: POSTER_FORMAT_SPECS.standalone.labelAr, labelEn: POSTER_FORMAT_SPECS.standalone.labelEn },
];

export function SmartQrStudio({
  locale,
  appBaseUrl,
  organization,
  program,
  subscriptionOperational,
}: SmartQrStudioProps) {
  const isAr = locale === "ar";
  const storageKey = `recall_smart_qr_draft_v2_${program.id}`;

  const defaultTemplateId = getDefaultQrTemplateForCategory(organization.category);
  const defaultTemplate =
    QR_TEMPLATES.find((t) => t.id === defaultTemplateId) ?? QR_TEMPLATES[0];
  const inherited = inheritMerchantBrandPalette(defaultTemplate, program.design);
  const effectiveLogoUrl = program.design.logoUrl || organization.logoUrl || null;

  const currentRuleKey = `${program.offer.programType ?? "VISITS"}|${program.offer.requiredVisits}|${program.offer.rewardTitle}|${locale}`;
  const [templateId, setTemplateId] = React.useState<QrTemplateId>(defaultTemplate.id);
  const [headline, setHeadline] = React.useState<string>(
    isAr ? defaultTemplate.headlineAr : defaultTemplate.headlineEn,
  );
  const [rewardCopy, setRewardCopy] = React.useState<string>(
    buildSmartQrCopy(program.offer, locale),
  );
  const [ctaText, setCtaText] = React.useState<string>(
    isAr ? QR_CTA_OPTIONS[0].labelAr : QR_CTA_OPTIONS[4].labelEn,
  );
  const [qrForeground, setQrForeground] = React.useState<string>(inherited.qrFg);
  const [qrBackground, setQrBackground] = React.useState<string>(inherited.qrBg);
  const [accentColor, setAccentColor] = React.useState<string>(inherited.accent);
  const [moduleStyle, setModuleStyle] = React.useState<QrModuleStyle>(
    defaultTemplate.moduleStyle,
  );
  const [finderStyle, setFinderStyle] = React.useState<QrFinderStyle>(
    defaultTemplate.finderStyle,
  );
  const [showLogo, setShowLogo] = React.useState<boolean>(Boolean(effectiveLogoUrl));
  const [logoScalePct, setLogoScalePct] = React.useState<number>(15);
  const [source, setSource] = React.useState<QrAttributionSource>("counter");
  const [previewFormat, setPreviewFormat] = React.useState<QrPreviewFormat>("countertop");

  const [customizeOpen, setCustomizeOpen] = React.useState<boolean>(false);
  const [advancedOpen, setAdvancedOpen] = React.useState<boolean>(false);

  // Inlined data URL for logo so SVG -> Canvas export & ZXing never taint or fail
  const [logoDataUrl, setLogoDataUrl] = React.useState<string | null>(
    effectiveLogoUrl?.startsWith("data:") ? effectiveLogoUrl : null,
  );

  const [copied, setCopied] = React.useState(false);
  const [actionState, setActionState] = React.useState<"idle" | "preparing" | "ready" | "error">("idle");
  const [actionMessage, setActionMessage] = React.useState<string | null>(null);
  const [fallbackAssetUrl, setFallbackAssetUrl] = React.useState<string | null>(null);
  const [preparedShareFile, setPreparedShareFile] = React.useState<File | null>(null);
  const [scanStatus, setScanStatus] = React.useState<"checking" | "verified" | "needs_fix" | "error">("checking");

  const actionBusyRef = React.useRef(false);

  React.useEffect(() => {
    let cancelled = false;
    async function loadLogo() {
      if (!effectiveLogoUrl) {
        setLogoDataUrl(null);
        return;
      }
      const dataUrl = await inlineImageAsDataUrl(effectiveLogoUrl);
      if (!cancelled) {
        setLogoDataUrl(dataUrl);
      }
    }
    void loadLogo();
    return () => {
      cancelled = true;
    };
  }, [effectiveLogoUrl]);

  // Restore saved draft if present; refresh rewardCopy if program rules changed or draft had raw tokens
  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const d = JSON.parse(raw) as Partial<StoredQrDraft>;
      queueMicrotask(() => {
        if (d.templateId) setTemplateId(d.templateId);
        if (d.headline) setHeadline(d.headline);
        if (d.rewardCopy && d.rewardRuleKey === currentRuleKey) {
          setRewardCopy(formatLocalizedRewardText(d.rewardCopy, locale));
        }
        if (d.ctaText) setCtaText(d.ctaText);
        if (d.qrForeground) setQrForeground(d.qrForeground);
        if (d.qrBackground) setQrBackground(d.qrBackground);
        if (d.accentColor) setAccentColor(d.accentColor);
        if (d.moduleStyle) setModuleStyle(d.moduleStyle);
        if (d.finderStyle) setFinderStyle(d.finderStyle);
        if (typeof d.showLogo === "boolean") setShowLogo(d.showLogo);
        if (typeof d.logoScalePct === "number") setLogoScalePct(Math.min(18, Math.max(12, d.logoScalePct)));
        if (d.source) setSource(d.source);
      });
    } catch {
      // Ignore storage errors
    }
  }, [storageKey, currentRuleKey, locale]);

  // Persist draft edits
  React.useEffect(() => {
    try {
      const payload: StoredQrDraft = {
        templateId,
        headline,
        rewardCopy,
        rewardRuleKey: currentRuleKey,
        ctaText,
        qrForeground,
        qrBackground,
        accentColor,
        moduleStyle,
        finderStyle,
        showLogo,
        logoScalePct,
        source,
      };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [
    storageKey,
    currentRuleKey,
    templateId,
    headline,
    rewardCopy,
    ctaText,
    qrForeground,
    qrBackground,
    accentColor,
    moduleStyle,
    finderStyle,
    showLogo,
    logoScalePct,
    source,
  ]);

  React.useEffect(() => {
    return () => {
      if (fallbackAssetUrl) {
        URL.revokeObjectURL(fallbackAssetUrl);
      }
    };
  }, [fallbackAssetUrl]);

  const activeTemplate =
    QR_TEMPLATES.find((t) => t.id === templateId) ?? QR_TEMPLATES[0];

  const isOperational =
    subscriptionOperational && program.status === "PUBLISHED" && Boolean(program.publicSlug);
  const effectiveSlug = program.publicSlug || "preview-program";
  const enrollmentUrl = buildEnrollmentUrlWithSource(appBaseUrl, effectiveSlug, source);

  const safety = React.useMemo(
    () =>
      evaluateQrDesignSafety({
        qrForeground,
        qrBackground,
        showLogo: showLogo && Boolean(logoDataUrl),
        logoScalePct,
        quietZoneModules: 4,
      }),
    [qrForeground, qrBackground, showLogo, logoDataUrl, logoScalePct],
  );

  const qrSvgString = React.useMemo(
    () =>
      buildBrandedQrSvg({
        url: enrollmentUrl,
        foreground: qrForeground,
        background: qrBackground,
        moduleStyle,
        finderStyle,
        quietZoneModules: 4,
        showLogo: showLogo && Boolean(logoDataUrl),
        logoScalePct,
        logoDataUrl,
        responsive: false,
      }),
    [
      enrollmentUrl,
      qrForeground,
      qrBackground,
      moduleStyle,
      finderStyle,
      showLogo,
      logoDataUrl,
      logoScalePct,
    ],
  );

  const previewQrSvgString = React.useMemo(
    () =>
      buildBrandedQrSvg({
        url: enrollmentUrl,
        foreground: qrForeground,
        background: qrBackground,
        moduleStyle,
        finderStyle,
        quietZoneModules: 4,
        showLogo: showLogo && Boolean(logoDataUrl),
        logoScalePct,
        logoDataUrl,
        responsive: true,
      }),
    [
      enrollmentUrl,
      qrForeground,
      qrBackground,
      moduleStyle,
      finderStyle,
      showLogo,
      logoDataUrl,
      logoScalePct,
    ],
  );

  // Real lazy-loaded ZXing decode verification of the rendered QR SVG
  React.useEffect(() => {
    let cancelled = false;

    async function verifyLiveQr() {
      try {
        await Promise.resolve();
        if (!cancelled) setScanStatus("checking");
        const [{ validateCompositeQrCanvasAsync }, blob] = [
          await import("@/lib/qr/qr-verifier"),
          new Blob([qrSvgString], { type: "image/svg+xml;charset=utf-8" }),
        ];
        const url = URL.createObjectURL(blob);
        try {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error("svg_load_error"));
            img.src = url;
          });
          const canvas = document.createElement("canvas");
          canvas.width = 600;
          canvas.height = 600;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            if (!cancelled) setScanStatus("error");
            return;
          }
          ctx.fillStyle = qrBackground;
          ctx.fillRect(0, 0, 600, 600);
          ctx.drawImage(img, 0, 0, 600, 600);
          const check = await validateCompositeQrCanvasAsync(canvas, enrollmentUrl);
          if (!cancelled) {
            if (check.ok && safety.safe) {
              setScanStatus("verified");
            } else {
              setScanStatus("needs_fix");
            }
          }
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch {
        if (!cancelled) setScanStatus("error");
      }
    }

    void verifyLiveQr();
    return () => {
      cancelled = true;
    };
  }, [qrSvgString, qrBackground, enrollmentUrl, safety.safe]);

  function applyTemplate(tId: QrTemplateId) {
    const tpl = QR_TEMPLATES.find((t) => t.id === tId) ?? QR_TEMPLATES[0];
    setTemplateId(tpl.id);
    setHeadline(isAr ? tpl.headlineAr : tpl.headlineEn);
    setQrForeground(tpl.qrFgDefault);
    setQrBackground(tpl.qrBgDefault);
    setAccentColor(tpl.accentColor);
    setModuleStyle(tpl.moduleStyle);
    setFinderStyle(tpl.finderStyle);
    setActionState("idle");
    setActionMessage(null);
  }

  function applyVisualStyle(styleId: QrVisualStyleId) {
    const preset = QR_VISUAL_STYLES.find((s) => s.id === styleId);
    if (!preset) return;
    setModuleStyle(preset.moduleStyle);
    setFinderStyle(preset.finderStyle);
    setActionState("idle");
    setActionMessage(null);
  }

  function applySafeBwFallback() {
    setQrForeground("#142431");
    setQrBackground("#FFFFFF");
    setModuleStyle("square");
    setFinderStyle("square");
    setShowLogo(false);
    setActionState("idle");
    setActionMessage(null);
  }

  async function handleCopyUrl() {
    if (!isOperational) return;
    try {
      await navigator.clipboard.writeText(enrollmentUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  }

  async function generateVerifiedPosterBlob(format: QrPreviewFormat) {
    const { renderPosterToPngBlob } = await import("@/lib/qr/poster-renderer");
    return renderPosterToPngBlob({
      format,
      template: activeTemplate,
      organizationName: organization.name,
      logoDataUrl,
      headline,
      rewardCopy,
      ctaText,
      accentColor,
      qrBackground,
      qrSvgString,
      enrollmentUrl,
    });
  }

  async function handleDownloadDesign() {
    if (!isOperational || actionBusyRef.current) return;
    if (scanStatus === "needs_fix" || scanStatus === "error") {
      setActionState("error");
      setActionMessage(
        isAr
          ? "التصميم يحتاج تعديل عشان الكود يتقري بشكل صحيح. استخدم الوضع الآمن أولاً."
          : "Design needs adjustment so the QR can be decoded reliably. Apply Safe QR first.",
      );
      return;
    }

    actionBusyRef.current = true;
    setActionState("preparing");
    setActionMessage(isAr ? "جاري تجهيز التصميم..." : "Preparing design...");
    setPreparedShareFile(null);
    setFallbackAssetUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    try {
      const {
        isLikelyIosOrInAppBrowser,
        shareImageFileIfSupported,
        triggerBlobDownload,
      } = await import("@/lib/qr/poster-renderer");

      const { blob, verifiedComposite } = await generateVerifiedPosterBlob(previewFormat);
      if (!verifiedComposite) {
        setActionState("error");
        setActionMessage(
          isAr
            ? "التصميم يحتاج تعديل عشان الكود يتقري بشكل صحيح."
            : "Exported poster failed QR verification.",
        );
        return;
      }

      const filename = `${effectiveSlug}-${previewFormat}.png`;

      if (isLikelyIosOrInAppBrowser()) {
        const shareRes = await shareImageFileIfSupported(blob, filename, organization.name);
        const objUrl = URL.createObjectURL(blob);
        setFallbackAssetUrl(objUrl);
        if (shareRes.ok) {
          setActionState("ready");
          setActionMessage(isAr ? "التصميم جاهز" : "Design ready");
          return;
        }
        if (shareRes.userActivationRequired) {
          setPreparedShareFile(new File([blob], filename, { type: "image/png" }));
          setActionState("ready");
          setActionMessage(
            isAr
              ? "التصميم جاهز — اضغط «حفظ / مشاركة الآن» لإتمام الحفظ على جهازك."
              : "Design ready — tap Save / Share Now to save to your device.",
          );
          return;
        }
        triggerBlobDownload(blob, filename);
        setActionState("ready");
        setActionMessage(
          isAr
            ? "التصميم جاهز — لو مبدأش التحميل اضغط «فتح الصورة» بالأسفل."
            : "Design ready — tap Open Image below if download did not start.",
        );
        return;
      }

      const objUrl = triggerBlobDownload(blob, filename);
      setFallbackAssetUrl(objUrl);
      setActionState("ready");
      setActionMessage(isAr ? "تم تجهيز وتنزيل التصميم بنجاح" : "Design downloaded successfully");
    } catch {
      setActionState("error");
      setActionMessage(
        isAr
          ? "تعذر تجهيز الملف، حاول مرة أخرى."
          : "Could not prepare file, please try again.",
      );
    } finally {
      actionBusyRef.current = false;
    }
  }

  async function handleDownloadSvg() {
    if (!isOperational || actionBusyRef.current) return;
    if (scanStatus === "needs_fix" || scanStatus === "error") {
      setActionState("error");
      setActionMessage(
        isAr
          ? "التصميم يحتاج تعديل عشان الكود يتقري بشكل صحيح."
          : "Design needs adjustment before SVG export.",
      );
      return;
    }

    actionBusyRef.current = true;
    setActionState("preparing");
    setActionMessage(isAr ? "جاري تجهيز التصميم..." : "Preparing SVG...");

    try {
      const { triggerBlobDownload } = await import("@/lib/qr/poster-renderer");
      const blob = new Blob([qrSvgString], { type: "image/svg+xml;charset=utf-8" });
      const objUrl = triggerBlobDownload(blob, `${effectiveSlug}-qr-only.svg`);
      setFallbackAssetUrl(objUrl);
      setActionState("ready");
      setActionMessage(isAr ? "تم تنزيل ملف SVG بنجاح" : "SVG downloaded");
    } catch {
      setActionState("error");
      setActionMessage(
        isAr ? "تعذر تجهيز الملف، حاول مرة أخرى." : "Could not prepare SVG, please try again.",
      );
    } finally {
      actionBusyRef.current = false;
    }
  }

  async function handlePrintDesign() {
    if (!isOperational || actionBusyRef.current) return;
    if (scanStatus === "needs_fix" || scanStatus === "error") {
      setActionState("error");
      setActionMessage(
        isAr
          ? "التصميم يحتاج تعديل عشان الكود يتقري بشكل صحيح."
          : "Design needs adjustment before printing.",
      );
      return;
    }

    actionBusyRef.current = true;
    setActionState("preparing");
    setActionMessage(isAr ? "جاري تجهيز التصميم للطباعة..." : "Preparing print layout...");

    try {
      const { printPosterBlobInIsolation } = await import("@/lib/qr/poster-renderer");
      const { blob, verifiedComposite } = await generateVerifiedPosterBlob(previewFormat);
      if (!verifiedComposite) {
        setActionState("error");
        setActionMessage(
          isAr
            ? "التصميم يحتاج تعديل عشان الكود يتقري بشكل صحيح."
            : "Poster failed QR verification.",
        );
        return;
      }

      const printRes = await printPosterBlobInIsolation(
        blob,
        previewFormat,
        `${organization.name} — Recall QR`,
      );
      if (!printRes.ok && printRes.fallbackUrl) {
        setFallbackAssetUrl(printRes.fallbackUrl);
        setActionState("error");
        setActionMessage(
          isAr
            ? "الطباعة المباشرة غير مدعومة في هذا المتصفح. افتح الصورة للطباعة أو الحفظ."
            : "Direct print is unavailable in this browser. Open the image to print or save.",
        );
        return;
      }
      setActionState("ready");
      setActionMessage(
        isAr
          ? "تم فتح نافذة الطباعة — اختر الطابعة أو الحفظ كـ PDF."
          : "Print dialog opened — choose your printer or Save as PDF.",
      );
    } catch (err) {
      setActionState("error");
      const msg = err instanceof Error ? err.message : "";
      setActionMessage(
        msg === "QR_VERIFICATION_FAILED"
          ? isAr
            ? "التصميم يحتاج تعديل عشان الكود يتقري بشكل صحيح."
            : "Design needs adjustment so the QR can be decoded."
          : isAr
            ? "تعذر تجهيز الملف، حاول مرة أخرى."
            : "Could not prepare print file, please try again.",
      );
    } finally {
      actionBusyRef.current = false;
    }
  }

  async function handleShareDesign() {
    if (!isOperational || actionBusyRef.current) return;
    actionBusyRef.current = true;
    setActionState("preparing");
    setActionMessage(isAr ? "جاري تجهيز التصميم..." : "Preparing design...");
    setPreparedShareFile(null);
    try {
      const { shareImageFileIfSupported } = await import("@/lib/qr/poster-renderer");
      const { blob } = await generateVerifiedPosterBlob(previewFormat);
      const filename = `${effectiveSlug}-${previewFormat}.png`;
      const shareRes = await shareImageFileIfSupported(blob, filename, organization.name);
      if (shareRes.ok) {
        setActionState("ready");
        setActionMessage(isAr ? "التصميم جاهز" : "Ready");
      } else {
        const objUrl = URL.createObjectURL(blob);
        setFallbackAssetUrl(objUrl);
        if (shareRes.userActivationRequired) {
          setPreparedShareFile(new File([blob], filename, { type: "image/png" }));
        }
        setActionState("ready");
        setActionMessage(
          isAr
            ? "التصميم جاهز — اضغط «حفظ / مشاركة الآن» أو «فتح الصورة»."
            : "Tap Save / Share Now or Open Image to save.",
        );
      }
    } catch {
      setActionState("error");
      setActionMessage(isAr ? "تعذر تجهيز الملف، حاول مرة أخرى." : "Failed to prepare file.");
    } finally {
      actionBusyRef.current = false;
    }
  }

  async function handleDirectSharePreparedFile() {
    if (!preparedShareFile || typeof navigator.share !== "function") return;
    try {
      await navigator.share({ files: [preparedShareFile], title: organization.name });
      setPreparedShareFile(null);
      setActionMessage(isAr ? "تمت المشاركة بنجاح" : "Shared successfully");
    } catch {
      // Keep fallback link visible
    }
  }

  const activeVisualStyle: QrVisualStyleId =
    QR_VISUAL_STYLES.find(
      (s) => s.moduleStyle === moduleStyle && s.finderStyle === finderStyle,
    )?.id ?? "soft";

  return (
    <>
      <div className="no-print mx-auto max-w-4xl space-y-5 overflow-x-hidden">
      {/* 1. Compact Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-[#142431]">
            {isAr ? "دعوة العملاء" : "Invite Customers"}
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B]">
            {isAr
              ? "جهزنا لك تصميم باسم محلك، نزله أو اطبعه وابدأ سجل عملاءك."
              : "We prepared a branded design for your shop. Download or print it to start enrolling customers."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isOperational ? (
            <Badge variant="warning">{isAr ? "معاينة قبل النشر" : "Preview Only"}</Badge>
          ) : scanStatus === "checking" ? (
            <Badge variant="neutral">
              <Loader2 className="h-3 w-3 animate-spin me-1" />
              {isAr ? "جاري فحص الكود" : "Checking QR"}
            </Badge>
          ) : scanStatus === "verified" ? (
            <Badge variant="success">
              <ShieldCheck className="h-3 w-3 me-1" />
              {isAr ? "تم التحقق من الكود رقميًا" : "Digitally Verified"}
            </Badge>
          ) : scanStatus === "needs_fix" ? (
            <Badge variant="warning">
              <AlertTriangle className="h-3 w-3 me-1" />
              {isAr
                ? "التصميم يحتاج تعديل عشان الكود يتقري بشكل صحيح"
                : "Design needs adjustment"}
            </Badge>
          ) : (
            <Badge variant="danger">
              <AlertTriangle className="h-3 w-3 me-1" />
              {isAr ? "تعذر التحقق من الكود" : "Verification failed"}
            </Badge>
          )}
        </div>
      </div>

      {!isOperational && (
        <Card className="p-4 border-amber-200 bg-amber-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <Lock className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              {!subscriptionOperational
                ? isAr
                  ? "يمكنك معاينة التصميم الآن. التنزيل والطباعة يتطلبان اشتراكاً نشطاً."
                  : "Preview is available. Downloading and printing require an active subscription."
                : isAr
                  ? "انشر برنامج الولاء أولاً لتفعيل التنزيل والطباعة."
                  : "Publish your loyalty program first to activate download and print."}
            </span>
          </div>
          <Button asChild size="sm" variant="primary">
            <Link
              href={
                !subscriptionOperational
                  ? "/merchant/subscription"
                  : `/merchant/cards/${program.id}/editor`
              }
            >
              {!subscriptionOperational
                ? isAr
                  ? "تفعيل الاشتراك"
                  : "Activate Plan"
                : isAr
                  ? "نشر البرنامج"
                  : "Publish Program"}
            </Link>
          </Button>
        </Card>
      )}

      {/* 2. Design Format Selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        {FORMAT_OPTIONS.map((fmt) => (
          <button
            key={fmt.id}
            type="button"
            onClick={() => {
              setPreviewFormat(fmt.id);
              setActionState("idle");
              setActionMessage(null);
            }}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
              previewFormat === fmt.id
                ? "border-[#123E5C] bg-[#123E5C] text-white shadow-xs"
                : "border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#123E5C]",
            )}
          >
            {isAr ? fmt.labelAr : fmt.labelEn}
          </button>
        ))}
      </div>

      {/* 3. Fully Visible Responsive Design Preview */}
      <Card className="p-2.5 sm:p-6 flex flex-col items-center justify-center bg-[#F1F5F9]/70 overflow-hidden">
        {previewFormat === "standalone" ? (
          <div className="w-full max-w-[270px] rounded-2xl bg-white p-4 sm:p-5 shadow-md text-center space-y-3 border border-[#E2E8F0]">
            <div
              className="w-full aspect-square overflow-hidden rounded-xl [&>svg]:w-full [&>svg]:h-full [&>svg]:block"
              dangerouslySetInnerHTML={{ __html: previewQrSvgString }}
            />
            <p className="text-[11px] font-mono text-slate-500 break-all" dir="ltr">
              {enrollmentUrl}
            </p>
          </div>
        ) : (
          <div
            data-testid="qr-poster-preview"
            className={cn(
              "w-full rounded-2xl p-3.5 sm:p-5 shadow-lg border-2 flex flex-col items-center justify-between text-center gap-2.5 sm:gap-3.5 transition-all",
              previewFormat === "story_1080x1920"
                ? "max-w-[290px] min-h-[460px]"
                : previewFormat === "square_1080x1080"
                  ? "max-w-[330px] min-h-[330px]"
                  : "max-w-[330px] min-h-[410px]",
            )}
            style={{
              backgroundColor: activeTemplate.posterBg,
              borderColor: activeTemplate.posterBorder,
              color: activeTemplate.textColor,
            }}
          >
            {/* Top Branding + Offer */}
            <div className="space-y-1 w-full min-w-0">
              {effectiveLogoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoDataUrl || effectiveLogoUrl}
                  alt={organization.name}
                  className="mx-auto mb-1 h-8 w-8 sm:h-10 sm:w-10 rounded-xl object-cover bg-white border border-black/10"
                />
              )}
              <p className="text-[11px] sm:text-xs font-bold tracking-wide truncate" style={{ color: accentColor }}>
                {organization.name}
              </p>
              <h2
                className={cn(
                  "font-extrabold leading-snug line-clamp-2",
                  previewFormat === "square_1080x1080"
                    ? "text-sm sm:text-base"
                    : "text-base sm:text-lg",
                )}
              >
                {headline}
              </h2>
              <p
                className="text-[11px] sm:text-xs leading-relaxed line-clamp-2"
                style={{ color: activeTemplate.mutedColor }}
              >
                {rewardCopy}
              </p>
            </div>

            {/* Strictly Constrained Square QR Container */}
            <div
              data-testid="qr-code-box"
              className={cn(
                "rounded-2xl p-2 sm:p-2.5 shadow-sm shrink-0 mx-auto",
                previewFormat === "square_1080x1080"
                  ? "w-[44%] min-w-[118px] max-w-[148px]"
                  : "w-[56%] min-w-[136px] max-w-[180px]",
              )}
              style={{ backgroundColor: qrBackground }}
            >
              <div
                className="w-full aspect-square [&>svg]:w-full [&>svg]:h-full [&>svg]:block"
                dangerouslySetInnerHTML={{ __html: previewQrSvgString }}
              />
            </div>

            {/* Bottom CTA + Recall Attribution */}
            <div className="w-full space-y-1 shrink-0">
              <div
                className="mx-auto inline-flex max-w-full items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] sm:text-xs font-bold text-white shadow-xs"
                style={{ backgroundColor: accentColor }}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{ctaText}</span>
              </div>
              <p className="text-[10px]" style={{ color: activeTemplate.mutedColor }}>
                Powered by Recall
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* Safe fallback alert when verification needs adjustment */}
      {(scanStatus === "needs_fix" || scanStatus === "error") && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              {isAr
                ? "التصميم يحتاج تعديل عشان الكود يتقري بشكل صحيح."
                : "Design needs adjustment for reliable QR decoding."}
            </span>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={applySafeBwFallback}>
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{isAr ? "تطبيق QR قياسي آمن" : "Use Safe QR"}</span>
          </Button>
        </div>
      )}

      {/* 4. Primary Download & Print Actions */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Button
            type="button"
            variant="primary"
            size="lg"
            disabled={!isOperational || actionState === "preparing"}
            onClick={handleDownloadDesign}
          >
            {actionState === "preparing" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>{isAr ? "تنزيل التصميم" : "Download Design"}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={!isOperational || actionState === "preparing"}
            onClick={handlePrintDesign}
          >
            <Printer className="h-4 w-4" />
            <span>{isAr ? "طباعة التصميم" : "Print Design"}</span>
          </Button>
        </div>

        {/* Download / Print Feedback Banner */}
        {actionMessage && (
          <div
            role="status"
            aria-live="polite"
            className={cn(
              "rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2",
              actionState === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : actionState === "ready"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-slate-200 bg-white text-slate-700",
            )}
          >
            <span>{actionMessage}</span>
            <div className="flex items-center gap-2">
              {preparedShareFile && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={handleDirectSharePreparedFile}
                >
                  {isAr ? "حفظ / مشاركة الآن" : "Save / Share Now"}
                </Button>
              )}
              {fallbackAssetUrl && (
                <a
                  href={fallbackAssetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold underline text-[#123E5C]"
                >
                  {isAr ? "فتح الصورة" : "Open Image"}
                </a>
              )}
            </div>
          </div>
        )}

        {/* 5. Share, Copy Link & Standalone SVG */}
        {isOperational && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleCopyUrl}>
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? (isAr ? "تم النسخ" : "Copied") : isAr ? "نسخ الرابط" : "Copy Link"}</span>
            </Button>

            <Button asChild variant="outline" size="sm">
              <Link href={`/join/${program.publicSlug}`} target="_blank">
                <ExternalLink className="h-4 w-4" />
                <span>{isAr ? "فتح صفحة الدعوة" : "Open Invite"}</span>
              </Link>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={actionState === "preparing"}
              onClick={handleShareDesign}
            >
              <Share2 className="h-4 w-4" />
              <span>{isAr ? "مشاركة" : "Share"}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={actionState === "preparing"}
              onClick={handleDownloadSvg}
            >
              <QrCode className="h-4 w-4" />
              <span>{isAr ? "تنزيل QR (SVG)" : "Download QR (SVG)"}</span>
            </Button>
          </div>
        )}
      </div>

      {/* 6. Secondary Collapsible: Basic Customization */}
      <Card className="p-4 sm:p-5">
        <button
          type="button"
          onClick={() => setCustomizeOpen((v) => !v)}
          className="flex w-full items-center justify-between text-sm font-bold text-[#142431] cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[#123E5C]" />
            <span>{isAr ? "تخصيص التصميم" : "Customize Design"}</span>
          </span>
          {customizeOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {customizeOpen && (
          <div className="mt-4 space-y-4 border-t border-zinc-100 pt-4">
            {/* Simple Style Selector */}
            <div className="space-y-1.5">
              <Label>{isAr ? "نمط الكود" : "QR Style"}</Label>
              <div className="grid grid-cols-4 gap-2">
                {QR_VISUAL_STYLES.map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => applyVisualStyle(style.id)}
                    className={cn(
                      "rounded-xl border py-2 px-2 text-xs font-semibold transition cursor-pointer",
                      activeVisualStyle === style.id
                        ? "border-[#123E5C] bg-[#123E5C]/10 text-[#123E5C]"
                        : "border-zinc-200 bg-white text-slate-600 hover:bg-zinc-50",
                    )}
                  >
                    {isAr ? style.labelAr : style.labelEn}
                  </button>
                ))}
              </div>
            </div>

            {/* Templates */}
            <div className="space-y-1.5">
              <Label>{isAr ? "قالب التصميم" : "Template"}</Label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {QR_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl.id)}
                    className={cn(
                      "rounded-xl border p-2.5 text-start transition cursor-pointer",
                      templateId === tpl.id
                        ? "border-[#123E5C] bg-[#123E5C]/8 ring-1 ring-[#123E5C]"
                        : "border-zinc-200 bg-white hover:bg-zinc-50",
                    )}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold text-[#142431]">
                        {isAr ? tpl.nameAr : tpl.nameEn}
                      </span>
                      <span
                        className="h-3 w-3 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: tpl.accentColor }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{isAr ? "العنوان الرئيسي" : "Headline"}</Label>
                <Input value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={90} />
              </div>

              <div className="space-y-1.5">
                <Label>{isAr ? "عبارة المسح" : "Scan CTA"}</Label>
                <select
                  value={ctaText}
                  onChange={(e) => setCtaText(e.target.value)}
                  className="flex h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-[#142431]"
                >
                  {QR_CTA_OPTIONS.map((c) => (
                    <option key={c.id} value={c.labelAr}>
                      {c.labelAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "تفاصيل المكافأة" : "Reward Copy"}</Label>
              <Input
                value={rewardCopy}
                onChange={(e) => setRewardCopy(e.target.value)}
                maxLength={140}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Label>{isAr ? "لون الكود" : "QR Color"}</Label>
                <input
                  type="color"
                  value={qrForeground}
                  onChange={(e) => setQrForeground(e.target.value)}
                  className="h-9 w-11 rounded-lg border border-zinc-200 cursor-pointer"
                />
              </div>

              {effectiveLogoUrl && (
                <div className="flex items-center gap-2">
                  <Label>{isAr ? "إظهار الشعار" : "Show Logo"}</Label>
                  <Switch checked={showLogo} onCheckedChange={setShowLogo} />
                </div>
              )}
            </div>

            {/* 7. Collapsed Advanced Settings */}
            <div className="border-t border-zinc-100 pt-3">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex w-full items-center justify-between py-1 text-xs font-bold text-[#64748B] hover:text-[#123E5C] cursor-pointer"
              >
                <span>{isAr ? "إعدادات متقدمة" : "Advanced Settings"}</span>
                {advancedOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {advancedOpen && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">{isAr ? "مكان العرض" : "Placement Source"}</Label>
                      <select
                        value={source}
                        onChange={(e) => setSource(e.target.value as QrAttributionSource)}
                        className="flex h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-[#142431]"
                      >
                        {QR_SOURCE_OPTIONS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {isAr ? s.labelAr : s.labelEn}
                          </option>
                        ))}
                      </select>
                    </div>

                    {showLogo && logoDataUrl && (
                      <div className="space-y-1">
                        <Label className="text-xs">
                          {isAr ? `حجم الشعار (${logoScalePct}%)` : `Logo Size (${logoScalePct}%)`}
                        </Label>
                        <input
                          type="range"
                          min={12}
                          max={18}
                          value={logoScalePct}
                          onChange={(e) => setLogoScalePct(Number(e.target.value))}
                          className="w-full accent-[#123E5C]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={applySafeBwFallback}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{isAr ? "استعادة QR قياسي آمن" : "Reset Safe B&W QR"}</span>
                    </Button>
                    {isOperational && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={actionState === "preparing"}
                        onClick={handleDownloadSvg}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>{isAr ? "تنزيل QR فيكتور (SVG)" : "Download QR SVG"}</span>
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Card>
      </div>
    </>
  );
}
