"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Gift,
  Plus,
  QrCode,
  RotateCcw,
  Sparkles,
  Upload,
} from "lucide-react";
import type { BusinessCategory, StampIconKey } from "@/lib/loyalty/types";
import {
  loadPublicCardDraft,
  savePublicCardDraft,
} from "@/lib/loyalty/draft-storage";
import { trackFunnelClient } from "@/lib/analytics/funnel-client";
import { cn } from "@/lib/utils";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

const ARABIC_CATEGORIES: Array<{ value: BusinessCategory; label: string; icon: StampIconKey }> = [
  { value: "coffee_shop", label: "كافيه / قهوة", icon: "coffee" },
  { value: "restaurant", label: "مطعم / أكل", icon: "burger" },
  { value: "bakery", label: "مخبز / حلويات", icon: "gift" },
  { value: "retail_store", label: "محل ملابس / أحذية / تجزئة", icon: "star" },
  { value: "barbershop", label: "حلاق / عناية رجالية", icon: "scissors" },
  { value: "beauty_salon", label: "صالون تجميل", icon: "heart" },
  { value: "car_wash", label: "مغسلة سيارات", icon: "car" },
  { value: "gym", label: "جيم / لياقة", icon: "dumbbell" },
];

const PALETTES = [
  {
    name: "لاتيه وكريمي",
    bgStart: "#FAF7F2",
    bgEnd: "#EFE7DA",
    primary: "#854D0E",
    text: "#1C1917",
  },
  {
    name: "أسود وذهبي",
    bgStart: "#141416",
    bgEnd: "#27231F",
    primary: "#D4AF37",
    text: "#FAFAF9",
  },
  {
    name: "أبيض ونيلي",
    bgStart: "#FFFFFF",
    bgEnd: "#EEF2FF",
    primary: "#4F46E5",
    text: "#0F172A",
  },
  {
    name: "أخضر هادئ",
    bgStart: "#F4F7F4",
    bgEnd: "#DCFCE7",
    primary: "#059669",
    text: "#064E3B",
  },
  {
    name: "وردي ناعم",
    bgStart: "#FFF1F5",
    bgEnd: "#FCE7F3",
    primary: "#DB2777",
    text: "#500724",
  },
];

export function PublicCardDesigner() {
  const [businessName, setBusinessName] = React.useState("كافيه المزاج");
  const [category, setCategory] = React.useState<BusinessCategory>("coffee_shop");
  const [logoDataUrl, setLogoDataUrl] = React.useState<string | null>(null);
  const [paletteIdx, setPaletteIdx] = React.useState(0);
  const [customPrimary, setCustomPrimary] = React.useState(PALETTES[0].primary);
  const [programType, setProgramType] = React.useState<"VISITS" | "POINTS">("VISITS");
  const [egpPerPoint, setEgpPerPoint] = React.useState(10);
  const [rewardTitle, setRewardTitle] = React.useState("مشروبك المفضل مجاناً");
  const [requiredVisits, setRequiredVisits] = React.useState(6);
  const [stampIcon, setStampIcon] = React.useState<StampIconKey>("coffee");
  const [simStamps, setSimStamps] = React.useState(2);
  const [designCompleted, setDesignCompleted] = React.useState(false);
  const startedRef = React.useRef(false);

  React.useEffect(() => {
    const existing = loadPublicCardDraft();
    if (existing) {
      queueMicrotask(() => {
        setBusinessName(existing.businessName);
        setCategory(existing.category);
        setProgramType(existing.programType);
        setEgpPerPoint(existing.egpPerPoint);
        setLogoDataUrl(existing.logoDataUrl);
        setCustomPrimary(existing.primaryColor);
        setRewardTitle(existing.rewardTitle);
        setRequiredVisits(existing.requiredVisits);
        setStampIcon(existing.stampIcon);
      });
    }
  }, []);

  const palette = PALETTES[paletteIdx];

  function markStarted() {
    if (!startedRef.current) {
      startedRef.current = true;
      trackFunnelClient("card_design_started");
    }
  }

  function persistDraft(next?: Partial<{
    businessName: string;
    category: BusinessCategory;
    programType: "VISITS" | "POINTS";
    egpPerPoint: number;
    logoDataUrl: string | null;
    primary: string;
    rewardTitle: string;
    requiredVisits: number;
    stampIcon: StampIconKey;
  }>) {
    savePublicCardDraft({
      templateSlug: "minimal-coffee",
      businessName: next?.businessName ?? businessName,
      category: next?.category ?? category,
      programType: next?.programType ?? programType,
      pointsEarningMode: "PER_PURCHASE",
      pointsPerUnit: 1,
      egpPerPoint: next?.egpPerPoint ?? egpPerPoint,
      logoDataUrl: next?.logoDataUrl !== undefined ? next.logoDataUrl : logoDataUrl,
      backgroundStart: palette.bgStart,
      backgroundEnd: palette.bgEnd,
      primaryColor: next?.primary ?? customPrimary,
      accentColor: next?.primary ?? customPrimary,
      textColor: palette.text,
      stampIcon: next?.stampIcon ?? stampIcon,
      rewardTitle: next?.rewardTitle ?? rewardTitle,
      requiredVisits: next?.requiredVisits ?? requiredVisits,
      updatedAt: new Date().toISOString(),
    });
  }

  function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || file.size > 1_000_000) return;
    markStarted();
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      setLogoDataUrl(dataUrl);
      persistDraft({ logoDataUrl: dataUrl });
    };
    reader.readAsDataURL(file);
  }

  function handleSimVisit() {
    markStarted();
    setSimStamps((prev) => (prev >= requiredVisits ? 1 : prev + 1));
  }

  function handleSavePreview() {
    markStarted();
    persistDraft();
    setDesignCompleted(true);
    trackFunnelClient("card_design_completed", {
      category,
      requiredVisits,
    });
  }

  const rewardUnlocked = simStamps >= requiredVisits;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
      {/* Controls */}
      <Card className="lg:col-span-6 p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <Badge variant="indigo">معاينة مجانية قبل الاشتراك</Badge>
            <h3 className="mt-2 text-lg font-bold text-slate-900">
              صمّم بطاقة الولاء الخاصة بمحلك الآن
            </h3>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="demo-biz-name">اسم المحل</Label>
            <Input
              id="demo-biz-name"
              value={businessName}
              onChange={(e) => {
                markStarted();
                setBusinessName(e.target.value);
                persistDraft({ businessName: e.target.value });
              }}
              placeholder="مثال: كافيه المزاج"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="demo-category">نوع النشاط</Label>
            <select
              id="demo-category"
              value={category}
              onChange={(e) => {
                markStarted();
                const val = e.target.value as BusinessCategory;
                const found = ARABIC_CATEGORIES.find((c) => c.value === val);
                setCategory(val);
                if (found) setStampIcon(found.icon);
                persistDraft({ category: val, stampIcon: found?.icon ?? stampIcon });
              }}
              className="flex h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-slate-900"
            >
              {ARABIC_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <Label>تحب تكافئ عملاءك إزاي؟</Label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                markStarted();
                setProgramType("VISITS");
                const nextVisits = requiredVisits > 30 ? 6 : requiredVisits;
                setRequiredVisits(nextVisits);
                persistDraft({ programType: "VISITS", requiredVisits: nextVisits });
              }}
              className={cn(
                "rounded-xl border p-3 text-right transition",
                programType === "VISITS"
                  ? "border-[#123E5C] bg-[#123E5C]/5 text-[#123E5C]"
                  : "border-zinc-200 bg-white text-slate-700 hover:bg-zinc-50",
              )}
            >
              <p className="text-xs font-bold">بعد عدد زيارات أو مشتريات</p>
              <p className="mt-0.5 text-[11px] text-slate-500">مناسب للكافيهات والحلاقين والمغاسل</p>
            </button>
            <button
              type="button"
              onClick={() => {
                markStarted();
                setProgramType("POINTS");
                const nextPts = requiredVisits < 20 ? 100 : requiredVisits;
                setRequiredVisits(nextPts);
                persistDraft({ programType: "POINTS", requiredVisits: nextPts });
              }}
              className={cn(
                "rounded-xl border p-3 text-right transition",
                programType === "POINTS"
                  ? "border-[#123E5C] bg-[#123E5C]/5 text-[#123E5C]"
                  : "border-zinc-200 bg-white text-slate-700 hover:bg-zinc-50",
              )}
            >
              <p className="text-xs font-bold">بنقاط بيجمعها العميل</p>
              <p className="mt-0.5 text-[11px] text-slate-500">مناسب للملابس والأحذية والعطور والمطاعم</p>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="demo-reward">المكافأة التي يحصل عليها العميل</Label>
            <Input
              id="demo-reward"
              value={rewardTitle}
              onChange={(e) => {
                markStarted();
                setRewardTitle(e.target.value);
                persistDraft({ rewardTitle: e.target.value });
              }}
              placeholder="مثال: قهوة مجانية أو خصم ٢٠٪"
            />
          </div>

          {programType === "VISITS" ? (
            <div className="space-y-1.5">
              <Label htmlFor="demo-visits">عدد الزيارات المطلوبة ({requiredVisits})</Label>
              <input
                id="demo-visits"
                type="range"
                min={3}
                max={12}
                value={Math.min(12, Math.max(3, requiredVisits))}
                onChange={(e) => {
                  markStarted();
                  const n = Number(e.target.value);
                  setRequiredVisits(n);
                  setSimStamps((prev) => Math.min(prev, n));
                  persistDraft({ requiredVisits: n });
                }}
                className="w-full accent-indigo-600 mt-2"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="demo-egp-per-pt">كل كام جنيه = نقطة</Label>
                <Input
                  id="demo-egp-per-pt"
                  type="number"
                  min={1}
                  max={1000}
                  value={egpPerPoint}
                  onChange={(e) => {
                    markStarted();
                    const n = Math.max(1, Number(e.target.value) || 10);
                    setEgpPerPoint(n);
                    persistDraft({ egpPerPoint: n });
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="demo-pts-req">نقاط المكافأة</Label>
                <Input
                  id="demo-pts-req"
                  type="number"
                  min={10}
                  max={10000}
                  value={requiredVisits}
                  onChange={(e) => {
                    markStarted();
                    const n = Math.max(10, Number(e.target.value) || 100);
                    setRequiredVisits(n);
                    persistDraft({ requiredVisits: n });
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label>ألوان البطاقة</Label>
          <div className="flex flex-wrap items-center gap-2.5">
            {PALETTES.map((p, idx) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  markStarted();
                  setPaletteIdx(idx);
                  setCustomPrimary(p.primary);
                  savePublicCardDraft({
                    templateSlug: "minimal-coffee",
                    businessName,
                    category,
                    programType,
                    pointsEarningMode: "PER_PURCHASE",
                    pointsPerUnit: 1,
                    egpPerPoint,
                    logoDataUrl,
                    backgroundStart: p.bgStart,
                    backgroundEnd: p.bgEnd,
                    primaryColor: p.primary,
                    accentColor: p.primary,
                    textColor: p.text,
                    stampIcon,
                    rewardTitle,
                    requiredVisits,
                    updatedAt: new Date().toISOString(),
                  });
                }}
                className={`h-8 w-8 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                  paletteIdx === idx ? "ring-2 ring-indigo-600 ring-offset-2 border-slate-400" : "border-zinc-300"
                }`}
                style={{ background: `linear-gradient(135deg, ${p.bgStart} 50%, ${p.primary} 50%)` }}
                title={p.name}
              />
            ))}
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 ms-2">
              <span>لون مخصص:</span>
              <input
                type="color"
                value={customPrimary}
                onChange={(e) => {
                  markStarted();
                  setCustomPrimary(e.target.value);
                  persistDraft({ primary: e.target.value });
                }}
                className="h-7 w-9 rounded border border-zinc-200 cursor-pointer"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-zinc-100 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>{logoDataUrl ? "تغيير الشعار" : "رفع شعار المحل (معاينة)"}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoChange}
              className="hidden"
            />
          </label>

          <Button type="button" variant="primary" size="default" onClick={handleSavePreview}>
            <Sparkles className="h-4 w-4" />
            <span>حفظ ومعاينة بطاقتي</span>
          </Button>
        </div>

        <p className="text-[11px] text-slate-500">
          التصميم هنا للمعاينة المجانية ويتم حفظه على جهازك لاستيراده فوراً بعد تفعيل الاشتراك. لا يمكن نشر البرنامج أو تسجيل عملاء حقيقيين قبل تفعيل الباقة.
        </p>
      </Card>

      {/* Live Preview + Simulation */}
      <div className="lg:col-span-6 space-y-4">
        <Card className="p-5 sm:p-6 space-y-4 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
            <span className="text-xs font-semibold text-slate-600">
              معاينة حية لبطاقة عميلك على الموبايل
            </span>
            <Badge variant={rewardUnlocked ? "success" : "neutral"}>
              {rewardUnlocked ? "مكافأة جاهزة للاستبدال!" : `${simStamps} / ${requiredVisits} زيارات`}
            </Badge>
          </div>

          <LoyaltyCardPreview
            design={{
              businessName: businessName || "اسم المحل",
              logoUrl: logoDataUrl,
              cardTitle: "نادي العملاء الدائمين",
              backgroundColor: palette.bgStart,
              gradientEnabled: true,
              gradientColor: palette.bgEnd,
              gradientDirection: "to_br",
              backgroundImageUrl: null,
              backgroundOverlayOpacity: 0,
              primaryTextColor: palette.text,
              secondaryTextColor: palette.text === "#FAFAF9" ? "#A8A29E" : "#64748B",
              accentColor: customPrimary,
              stampIcon,
              filledStampStyle: "solid",
              emptyStampStyle: "dashed",
              rewardIcon: "gift",
              cardRadius: "xl",
              cardLayout: "classic_grid",
              fontFamily: "cairo",
              welcomeMessage: "كل زيارة تقرّبك من هديتك.",
              rewardBadgeText: "عميل مميز",
            }}
            offer={{
              programName: "نادي العملاء الدائمين",
              rewardTitle: rewardTitle || "مكافأة مجانية",
              rewardDescription: "",
              requiredVisits,
            }}
            filledStamps={simStamps}
            locale="ar"
          />

          {/* Sample Customer QR + Simulation */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-200 bg-white text-slate-800">
                <QrCode className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">رمز QR تجريبي للعميل</p>
                <p className="text-[11px] text-slate-500">
                  يمسحه الموظف في الكاشير لتسجيل الزيارة
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="primary" onClick={handleSimVisit}>
                <Plus className="h-3.5 w-3.5" />
                <span>تجربة تسجيل زيارة</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSimStamps(0)}
                aria-label="إعادة ضبط"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {rewardUnlocked && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <Gift className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>مبروك! العميل وصل للزيارة رقم {requiredVisits} ومكافأته ({rewardTitle}) جاهزة للاستبدال.</span>
            </div>
          )}
        </Card>

        {designCompleted && (
          <Card className="p-5 border-indigo-200 bg-indigo-50/80 space-y-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
              <p className="text-sm font-bold text-indigo-950">
                بطاقتك جاهزة! فعّل برنامج الولاء وابدأ استقبال عملائك مقابل 300 جنيه شهريًا.
              </p>
            </div>
            <Button
              asChild
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() => trackFunnelClient("checkout_started", { source: "card_designer" })}
            >
              <Link href="/signup?plan=starter&from=designer">
                <span>ابدأ التفعيل الآن بـ ٣٠٠ جنيه/شهر</span>
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}
