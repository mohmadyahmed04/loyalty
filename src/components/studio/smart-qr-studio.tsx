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
  Lock,
  Printer,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import type { BusinessCategory, CardDesignConfig, LoyaltyOfferConfig, ProgramStatus } from "@/lib/loyalty/types";
import {
  buildBrandedQrSvg,
  buildEnrollmentUrlWithSource,
  buildSmartQrCopy,
  evaluateQrDesignSafety,
  getDefaultQrTemplateForCategory,
  inheritMerchantBrandPalette,
  QR_CTA_OPTIONS,
  QR_SOURCE_OPTIONS,
  QR_TEMPLATES,
  validateCompositeQrCanvas,
  type QrAttributionSource,
  type QrFinderStyle,
  type QrModuleStyle,
  type QrPreviewFormat,
  type QrTemplateId,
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
  dims?: string;
}> = [
  { id: "countertop", labelAr: "ستاند كاشير", labelEn: "Countertop", dims: "1500×2100" },
  { id: "poster_a4", labelAr: "بوستر A4", labelEn: "A4 Poster", dims: "2480×3508" },
  { id: "poster_a5", labelAr: "بوستر A5", labelEn: "A5 Poster", dims: "1748×2480" },
  { id: "square_1080x1080", labelAr: "بوست سوشيال", labelEn: "Social Square", dims: "1080×1080" },
  { id: "story_1080x1920", labelAr: "ستوري إنستجرام", labelEn: "IG Story", dims: "1080×1920" },
  { id: "table_tent", labelAr: "ستاند طاولة", labelEn: "Table Tent", dims: "1500×2100" },
  { id: "standalone", labelAr: "كود QR فقط", labelEn: "Standalone QR", dims: "1200×1200 / SVG" },
];

export function SmartQrStudio({
  locale,
  appBaseUrl,
  organization,
  program,
  subscriptionOperational,
}: SmartQrStudioProps) {
  const isAr = locale === "ar";
  const storageKey = `recall_smart_qr_draft_v1_${program.id}`;

  const defaultTemplateId = getDefaultQrTemplateForCategory(organization.category);
  const defaultTemplate =
    QR_TEMPLATES.find((t) => t.id === defaultTemplateId) ?? QR_TEMPLATES[0];
  const inherited = inheritMerchantBrandPalette(defaultTemplate, program.design);
  const effectiveLogo = program.design.logoUrl || organization.logoUrl || null;

  const [templateId, setTemplateId] = React.useState<QrTemplateId>(defaultTemplate.id);
  const [headline, setHeadline] = React.useState<string>(
    isAr ? defaultTemplate.headlineAr : defaultTemplate.headlineEn,
  );
  const [rewardCopy, setRewardCopy] = React.useState<string>(
    buildSmartQrCopy(program.offer, locale),
  );
  const [ctaText, setCtaText] = React.useState<string>(QR_CTA_OPTIONS[0].labelAr);
  const [qrForeground, setQrForeground] = React.useState<string>(inherited.qrFg);
  const [qrBackground, setQrBackground] = React.useState<string>(inherited.qrBg);
  const [accentColor, setAccentColor] = React.useState<string>(inherited.accent);
  const [moduleStyle, setModuleStyle] = React.useState<QrModuleStyle>(
    defaultTemplate.moduleStyle,
  );
  const [finderStyle, setFinderStyle] = React.useState<QrFinderStyle>(
    defaultTemplate.finderStyle,
  );
  const [showLogo, setShowLogo] = React.useState<boolean>(Boolean(effectiveLogo));
  const [logoScalePct, setLogoScalePct] = React.useState<number>(16);
  const [source, setSource] = React.useState<QrAttributionSource>("counter");
  const [previewFormat, setPreviewFormat] = React.useState<QrPreviewFormat>("countertop");
  const [advancedOpen, setAdvancedOpen] = React.useState<boolean>(false);

  const [copied, setCopied] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [scanVerified, setScanVerified] = React.useState<"pending" | "ok" | "fail">("pending");
  const [exportError, setExportError] = React.useState<string | null>(null);

  // Restore saved draft if present
  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const d = JSON.parse(raw) as Partial<StoredQrDraft>;
      queueMicrotask(() => {
        if (d.templateId) setTemplateId(d.templateId);
        if (d.headline) setHeadline(d.headline);
        if (d.rewardCopy) setRewardCopy(d.rewardCopy);
        if (d.ctaText) setCtaText(d.ctaText);
        if (d.qrForeground) setQrForeground(d.qrForeground);
        if (d.qrBackground) setQrBackground(d.qrBackground);
        if (d.accentColor) setAccentColor(d.accentColor);
        if (d.moduleStyle) setModuleStyle(d.moduleStyle);
        if (d.finderStyle) setFinderStyle(d.finderStyle);
        if (typeof d.showLogo === "boolean") setShowLogo(d.showLogo);
        if (typeof d.logoScalePct === "number") setLogoScalePct(d.logoScalePct);
        if (d.source) setSource(d.source);
      });
    } catch {
      // Ignore storage errors
    }
  }, [storageKey]);

  // Persist draft edits
  React.useEffect(() => {
    try {
      const payload: StoredQrDraft = {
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
      };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [
    storageKey,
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

  const activeTemplate =
    QR_TEMPLATES.find((t) => t.id === templateId) ?? QR_TEMPLATES[0];

  const isOperational = subscriptionOperational && program.status === "PUBLISHED" && Boolean(program.publicSlug);
  const effectiveSlug = program.publicSlug || "preview-program";
  const enrollmentUrl = buildEnrollmentUrlWithSource(appBaseUrl, effectiveSlug, source);

  const safety = React.useMemo(
    () =>
      evaluateQrDesignSafety({
        qrForeground,
        qrBackground,
        showLogo: showLogo && Boolean(effectiveLogo),
        logoScalePct,
        quietZoneModules: 4,
      }),
    [qrForeground, qrBackground, showLogo, effectiveLogo, logoScalePct],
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
        showLogo: showLogo && Boolean(effectiveLogo),
        logoScalePct,
        logoDataUrl: effectiveLogo,
      }),
    [
      enrollmentUrl,
      qrForeground,
      qrBackground,
      moduleStyle,
      finderStyle,
      showLogo,
      effectiveLogo,
      logoScalePct,
    ],
  );

  // Verify live SVG renders into a decodable composite QR using ZXing
  React.useEffect(() => {
    let cancelled = false;
    async function verifyLiveQr() {
      try {
        const blob = new Blob([qrSvgString], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("svg_load_error"));
          img.src = url;
        });
        const canvas = document.createElement("canvas");
        canvas.width = 600;
        canvas.height = 600;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = qrBackground;
          ctx.fillRect(0, 0, 600, 600);
          ctx.drawImage(img, 0, 0, 600, 600);
          const check = validateCompositeQrCanvas(canvas, enrollmentUrl);
          if (!cancelled) {
            setScanVerified(check.ok ? "ok" : "fail");
          }
        }
        URL.revokeObjectURL(url);
      } catch {
        if (!cancelled) setScanVerified("fail");
      }
    }
    void verifyLiveQr();
    return () => {
      cancelled = true;
    };
  }, [qrSvgString, qrBackground, enrollmentUrl]);

  function applyTemplate(tId: QrTemplateId) {
    const tpl = QR_TEMPLATES.find((t) => t.id === tId) ?? QR_TEMPLATES[0];
    setTemplateId(tpl.id);
    setHeadline(isAr ? tpl.headlineAr : tpl.headlineEn);
    setQrForeground(tpl.qrFgDefault);
    setQrBackground(tpl.qrBgDefault);
    setAccentColor(tpl.accentColor);
    setModuleStyle(tpl.moduleStyle);
    setFinderStyle(tpl.finderStyle);
    setExportError(null);
  }

  function applySafeBwFallback() {
    setQrForeground("#142431");
    setQrBackground("#FFFFFF");
    setModuleStyle("square");
    setFinderStyle("square");
    setShowLogo(false);
    setExportError(null);
  }

  async function handleCopyUrl() {
    if (!isOperational) return;
    await navigator.clipboard.writeText(enrollmentUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function renderQrCanvas(sizePx: number): Promise<HTMLCanvasElement> {
    const blob = new Blob([qrSvgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Failed to render QR SVG"));
        img.src = url;
      });
      const c = document.createElement("canvas");
      c.width = sizePx;
      c.height = sizePx;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.fillStyle = qrBackground;
      ctx.fillRect(0, 0, sizePx, sizePx);
      ctx.drawImage(img, 0, 0, sizePx, sizePx);
      return c;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function handleDownloadSvg() {
    if (!isOperational) return;
    setExportError(null);
    const qrCanvas = await renderQrCanvas(800);
    const decoded = validateCompositeQrCanvas(qrCanvas, enrollmentUrl);
    if (!decoded.ok || !safety.safe) {
      setExportError(
        isAr
          ? "التصميم الحالي قد يصعب مسحه بالكاميرا. استخدم «QR قياسي آمن» أو حسّن التباين قبل التصدير."
          : "Current QR design failed scan verification. Apply Safe Standard QR or increase contrast before exporting.",
      );
      return;
    }
    const blob = new Blob([qrSvgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${effectiveSlug}-smart-qr.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDownloadRaster(format: QrPreviewFormat) {
    if (!isOperational) return;
    setExporting(true);
    setExportError(null);
    try {
      const qrCanvas = await renderQrCanvas(900);
      const decoded = validateCompositeQrCanvas(qrCanvas, enrollmentUrl);
      if (!decoded.ok || !safety.safe) {
        setExportError(
          isAr
            ? "فشل التحقق من قراءة الكود بعد التخصيص. اضغط «تطبيق QR قياسي آمن» ثم أعد المحاولة."
            : "Composite QR failed ZXing scan verification. Click 'Use Safe Standard QR' and retry.",
        );
        return;
      }

      if (format === "standalone") {
        const hiRes = await renderQrCanvas(1200);
        const a = document.createElement("a");
        a.href = hiRes.toDataURL("image/png");
        a.download = `${effectiveSlug}-qr-1200.png`;
        a.click();
        return;
      }

      const dimsMap: Record<Exclude<QrPreviewFormat, "standalone">, [number, number]> = {
        countertop: [1500, 2100],
        table_tent: [1500, 2100],
        poster_a5: [1748, 2480],
        poster_a4: [2480, 3508],
        square_1080x1080: [1080, 1080],
        story_1080x1920: [1080, 1920],
      };
      const [W, H] = dimsMap[format];
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable");

      // Background
      ctx.fillStyle = activeTemplate.posterBg;
      ctx.fillRect(0, 0, W, H);

      // Subtle border frame
      const pad = Math.round(W * 0.045);
      ctx.strokeStyle = activeTemplate.posterBorder;
      ctx.lineWidth = Math.max(4, Math.round(W * 0.005));
      ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

      // Business name
      ctx.fillStyle = accentColor;
      ctx.textAlign = "center";
      ctx.font = `700 ${Math.round(W * 0.04)}px Cairo, Plus Jakarta Sans, sans-serif`;
      ctx.fillText(organization.name, W / 2, Math.round(H * 0.11));

      // Headline
      ctx.fillStyle = activeTemplate.textColor;
      ctx.font = `800 ${Math.round(W * 0.052)}px Cairo, Plus Jakarta Sans, sans-serif`;
      ctx.fillText(headline, W / 2, Math.round(H * 0.185), W - pad * 3);

      // Reward Copy
      ctx.fillStyle = activeTemplate.mutedColor;
      ctx.font = `600 ${Math.round(W * 0.028)}px Cairo, Plus Jakarta Sans, sans-serif`;
      ctx.fillText(rewardCopy, W / 2, Math.round(H * 0.245), W - pad * 3);

      // White card behind QR
      const qrSize = Math.round(Math.min(W * 0.58, H * 0.42));
      const qrPad = Math.round(qrSize * 0.08);
      const boxSize = qrSize + qrPad * 2;
      const bx = Math.round((W - boxSize) / 2);
      const by = Math.round(H * 0.32);

      ctx.fillStyle = qrBackground;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxSize, boxSize, Math.round(boxSize * 0.06));
      ctx.fill();

      ctx.drawImage(qrCanvas, bx + qrPad, by + qrPad, qrSize, qrSize);

      // CTA Pill
      const ctaY = by + boxSize + Math.round(H * 0.075);
      ctx.fillStyle = accentColor;
      const pillW = Math.round(W * 0.62);
      const pillH = Math.round(W * 0.078);
      ctx.beginPath();
      ctx.roundRect(Math.round((W - pillW) / 2), ctaY - Math.round(pillH * 0.68), pillW, pillH, pillH / 2);
      ctx.fill();

      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 ${Math.round(W * 0.03)}px Cairo, Plus Jakarta Sans, sans-serif`;
      ctx.fillText(ctaText, W / 2, ctaY, pillW - 40);

      // Discreet Powered by Recall
      ctx.fillStyle = activeTemplate.mutedColor;
      ctx.font = `500 ${Math.round(W * 0.02)}px Plus Jakarta Sans, sans-serif`;
      ctx.fillText("Powered by Recall", W / 2, H - Math.round(pad * 1.45));

      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = `${effectiveSlug}-${format}.png`;
      a.click();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="gold">
              <Sparkles className="h-3 w-3 me-1" />
              Recall Smart QR Studio
            </Badge>
            {isOperational ? (
              <Badge variant="success">
                {scanVerified === "ok" && safety.safe
                  ? isAr
                    ? "تم التحقق من قابلية المسح"
                    : "Scan Verified"
                  : isAr
                    ? "تحقق التباين"
                    : "Check Contrast"}
              </Badge>
            ) : (
              <Badge variant="warning">{isAr ? "معاينة قبل النشر" : "Preview Only"}</Badge>
            )}
          </div>
          <h1 className="mt-1.5 text-2xl font-bold text-[#142431]">
            {isAr ? "استوديو دعوة العملاء وQR الذكي" : "Smart QR & Customer Invite Studio"}
          </h1>
          <p className="text-xs text-[#8196A5]">
            {isAr
              ? "تصميم جاهز بهوية محلك يجذب العملاء للمسح والانضمام لبرنامج الولاء بدون تغيير رابط التسجيل."
              : "Brand-adaptive QR posters ready for counter display, print, and social media without changing your stable enrollment link."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOperational && (
            <>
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
            </>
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
                  ? "يمكنك معاينة تصميم الـ QR الآن. تصدير كود التسجيل الفعلي يتطلب تفعيل الاشتراك."
                  : "You can preview QR designs freely. Exporting operational enrollment QRs requires an active subscription."
                : isAr
                  ? "انشر برنامج الولاء أولاً من استوديو البطاقة لتفعيل رابط التصدير الفعلي."
                  : "Publish your loyalty program first to activate operational QR downloads."}
            </span>
          </div>
          <Button asChild size="sm" variant="primary">
            <Link href={!subscriptionOperational ? "/merchant/subscription" : `/merchant/cards/${program.id}/editor`}>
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

      {exportError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{exportError}</span>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={applySafeBwFallback}>
            {isAr ? "تطبيق QR قياسي آمن" : "Use Safe Standard QR"}
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Controls Column */}
        <Card className="lg:col-span-5 p-5 space-y-5">
          {/* Basic Controls */}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{isAr ? "اختر قالب التصميم" : "Design Template"}</Label>
              <div className="grid grid-cols-2 gap-2">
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
                    <p className="mt-0.5 text-[10px] text-[#8196A5] truncate">{tpl.industriesAr}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "العنوان الرئيسي الجاذب" : "Headline"}</Label>
              <Input value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={90} />
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "تفاصيل المكافأة (من برنامجك)" : "Reward Copy"}</Label>
              <Input
                value={rewardCopy}
                onChange={(e) => setRewardCopy(e.target.value)}
                maxLength={140}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "عبارة الحث على المسح (CTA)" : "Scan CTA"}</Label>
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

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{isAr ? "لون الكود" : "QR Color"}</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={qrForeground}
                    onChange={(e) => setQrForeground(e.target.value)}
                    className="h-9 w-11 rounded-lg border border-zinc-200 cursor-pointer"
                  />
                  <span className="font-mono text-xs text-slate-600" dir="ltr">
                    {qrForeground}
                  </span>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>{isAr ? "مكان العرض (اختياري)" : "Placement Attribution"}</Label>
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
            </div>

            {effectiveLogo && (
              <div className="flex items-center justify-between py-1">
                <Label>{isAr ? "إظهار شعار المحل داخل الـ QR" : "Show Merchant Logo in QR"}</Label>
                <Switch checked={showLogo} onCheckedChange={setShowLogo} />
              </div>
            )}
          </div>

          {/* Advanced Controls (Collapsed by Default) */}
          <div className="border-t border-zinc-100 pt-3">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="flex w-full items-center justify-between py-1.5 text-xs font-bold text-[#123E5C] cursor-pointer"
            >
              <span>{isAr ? "إعدادات متقدمة لشكل الـ QR" : "Advanced QR Styling"}</span>
              {advancedOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {advancedOpen && (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">{isAr ? "شكل النقاط" : "Module Style"}</Label>
                    <select
                      value={moduleStyle}
                      onChange={(e) => setModuleStyle(e.target.value as QrModuleStyle)}
                      className="flex h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
                    >
                      <option value="rounded">{isAr ? "دائري ناعم" : "Rounded"}</option>
                      <option value="square">{isAr ? "مربع قياسي" : "Square"}</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{isAr ? "زوايا الـ QR" : "Finder Corners"}</Label>
                    <select
                      value={finderStyle}
                      onChange={(e) => setFinderStyle(e.target.value as QrFinderStyle)}
                      className="flex h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
                    >
                      <option value="rounded">{isAr ? "حواف ناعمة" : "Rounded"}</option>
                      <option value="square">{isAr ? "مربع" : "Square"}</option>
                      <option value="dots">{isAr ? "دائري" : "Dots"}</option>
                    </select>
                  </div>
                </div>

                {showLogo && effectiveLogo && (
                  <div className="space-y-1">
                    <Label className="text-xs">
                      {isAr ? `حجم الشعار (${logoScalePct}% — الحد الآمن 20%)` : `Logo Size (${logoScalePct}%)`}
                    </Label>
                    <input
                      type="range"
                      min={12}
                      max={20}
                      value={logoScalePct}
                      onChange={(e) => setLogoScalePct(Number(e.target.value))}
                      className="w-full accent-[#123E5C]"
                    />
                  </div>
                )}

                <Button type="button" size="sm" variant="outline" className="w-full" onClick={applySafeBwFallback}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{isAr ? "استعادة QR أبيض وأسود عالي التباين" : "Reset to Safe B&W QR"}</span>
                </Button>
              </div>
            )}
          </div>

          {/* Scan Safety Status */}
          <div
            className={cn(
              "rounded-xl border p-3 text-xs flex items-start gap-2",
              safety.safe && scanVerified === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900",
            )}
          >
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">
                {safety.safe && scanVerified === "ok"
                  ? isAr
                    ? `جاهز للمسح الفوري (تباين ${safety.contrastRatio.toFixed(1)}:1)`
                    : `Verified Scannable (Contrast ${safety.contrastRatio.toFixed(1)}:1)`
                  : isAr
                    ? "تحذير قابلية المسح — يُنصح بتطبيق الوضع الآمن"
                    : "Scan Warning — Safe Fallback Recommended"}
              </p>
              {safety.issues.length > 0 && <p className="text-[11px]">{safety.issues[0]}</p>}
            </div>
          </div>

          {/* Export Buttons */}
          <div className="space-y-2 pt-1">
            <Label>{isAr ? "تنزيل التصميم الجاهز" : "Download Branded Asset"}</Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="primary"
                disabled={!isOperational || exporting}
                onClick={() => handleDownloadRaster(previewFormat)}
              >
                <Download className="h-4 w-4" />
                <span>
                  {exporting
                    ? isAr
                      ? "جارٍ التصدير..."
                      : "Exporting..."
                    : isAr
                      ? "تحميل PNG عالي الجودة"
                      : "Download High-Res PNG"}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!isOperational || exporting}
                onClick={handleDownloadSvg}
              >
                <QrCode className="h-4 w-4" />
                <span>{isAr ? "تحميل QR فيكتور (SVG)" : "Download Vector SVG"}</span>
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full no-print"
              disabled={!isOperational}
              onClick={() => window.print()}
            >
              <Printer className="h-4 w-4" />
              <span>{isAr ? "طباعة مباشرة للكاشير" : "Print Counter Poster"}</span>
            </Button>
          </div>
        </Card>

        {/* Live Format Preview Column */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 no-print">
            {FORMAT_OPTIONS.map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => setPreviewFormat(fmt.id)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
                  previewFormat === fmt.id
                    ? "border-[#123E5C] bg-[#123E5C] text-white"
                    : "border-zinc-200 bg-white text-slate-600 hover:bg-zinc-50",
                )}
              >
                {isAr ? fmt.labelAr : fmt.labelEn}
              </button>
            ))}
          </div>

          <Card className="p-4 sm:p-8 flex items-center justify-center bg-slate-100/70">
            {previewFormat === "standalone" ? (
              <div className="rounded-2xl bg-white p-6 shadow-md text-center space-y-3">
                <div
                  className="mx-auto w-64 h-64 overflow-hidden rounded-xl"
                  dangerouslySetInnerHTML={{ __html: qrSvgString }}
                />
                <p className="text-[11px] font-mono text-slate-500 break-all max-w-xs" dir="ltr">
                  {enrollmentUrl}
                </p>
              </div>
            ) : (
              <div
                className={cn(
                  "w-full rounded-2xl p-6 sm:p-8 shadow-lg border-2 flex flex-col items-center justify-between text-center gap-5 transition-all",
                  previewFormat === "story_1080x1920"
                    ? "max-w-[340px] aspect-[9/16]"
                    : previewFormat === "square_1080x1080"
                      ? "max-w-[420px] aspect-square"
                      : "max-w-[420px] aspect-[3/4]",
                )}
                style={{
                  backgroundColor: activeTemplate.posterBg,
                  borderColor: activeTemplate.posterBorder,
                  color: activeTemplate.textColor,
                }}
              >
                <div className="space-y-2 w-full">
                  <p className="text-xs font-bold tracking-wide" style={{ color: accentColor }}>
                    {organization.name}
                  </p>
                  <h2 className="text-xl sm:text-2xl font-extrabold leading-snug">{headline}</h2>
                  <p className="text-xs leading-relaxed" style={{ color: activeTemplate.mutedColor }}>
                    {rewardCopy}
                  </p>
                </div>

                <div
                  className="rounded-2xl p-3.5 shadow-sm"
                  style={{ backgroundColor: qrBackground }}
                >
                  <div
                    className="w-44 h-44 sm:w-48 sm:h-48"
                    dangerouslySetInnerHTML={{ __html: qrSvgString }}
                  />
                </div>

                <div className="w-full space-y-2.5">
                  <div
                    className="mx-auto inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold text-white shadow-xs"
                    style={{ backgroundColor: accentColor }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{ctaText}</span>
                  </div>
                  <p className="text-[10px]" style={{ color: activeTemplate.mutedColor }}>
                    Powered by Recall
                  </p>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
