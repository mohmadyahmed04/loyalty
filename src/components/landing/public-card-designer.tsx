"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Gift,
  Plus,
  QrCode,
  RotateCcw,
  Sparkles,
  Upload,
} from "lucide-react";
import type { BusinessCategory, CardDesignConfig, StampIconKey } from "@/lib/loyalty/types";

type CardLayoutStyle = CardDesignConfig["cardLayout"];
import {
  loadPublicCardDraft,
  savePublicCardDraft,
} from "@/lib/loyalty/draft-storage";
import { trackFunnelClient } from "@/lib/analytics/funnel-client";
import { cn } from "@/lib/utils";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { StampIcon } from "@/components/loyalty/stamp-icon";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

interface CategoryPreset {
  value: BusinessCategory;
  label: string;
  icon: StampIconKey;
  defaultBizName: string;
  defaultProgramType: "VISITS" | "POINTS";
  defaultReward: string;
  defaultTarget: number;
  defaultPaletteIdx: number;
  quickRewards: string[];
}

const CATEGORY_PRESETS: CategoryPreset[] = [
  {
    value: "coffee_shop",
    label: "كافيه / قهوة",
    icon: "coffee",
    defaultBizName: "كافيه المزاج",
    defaultProgramType: "VISITS",
    defaultReward: "مشروبك المفضل مجاناً",
    defaultTarget: 6,
    defaultPaletteIdx: 0,
    quickRewards: ["مشروبك المفضل مجاناً", "قهوة + كرواسون هدية", "خصم 50% على الطلب"],
  },
  {
    value: "restaurant",
    label: "مطعم / أكل",
    icon: "burger",
    defaultBizName: "مطعم الأصالة",
    defaultProgramType: "VISITS",
    defaultReward: "وجبة أو خصم 25%",
    defaultTarget: 5,
    defaultPaletteIdx: 1,
    quickRewards: ["وجبة هدية", "خصم 25% على الفاتورة", "حلو أو مشروب مجاناً"],
  },
  {
    value: "bakery",
    label: "مخبز / حلويات",
    icon: "gift",
    defaultBizName: "حلواني الشام",
    defaultProgramType: "VISITS",
    defaultReward: "علبة حلويات هدية",
    defaultTarget: 6,
    defaultPaletteIdx: 0,
    quickRewards: ["علبة حلويات هدية", "قطعة جاتوه مجاناً", "خصم 20% على الطلب"],
  },
  {
    value: "retail_store",
    label: "ملابس / أحذية / عطور",
    icon: "star",
    defaultBizName: "أونيكس ستور",
    defaultProgramType: "POINTS",
    defaultReward: "خصم 150 ج.م على مشترياتك",
    defaultTarget: 100,
    defaultPaletteIdx: 2,
    quickRewards: ["خصم 150 ج.م على مشترياتك", "خصم 20% على الفاتورة", "هدية مميزة من اختيارك"],
  },
  {
    value: "barbershop",
    label: "حلاق / عناية رجالية",
    icon: "scissors",
    defaultBizName: "صالون النخبة",
    defaultProgramType: "VISITS",
    defaultReward: "قصة مجانية",
    defaultTarget: 5,
    defaultPaletteIdx: 1,
    quickRewards: ["قصة مجانية", "تنظيف بشرة هدية", "خصم 50% على الزيارة"],
  },
  {
    value: "beauty_salon",
    label: "صالون تجميل",
    icon: "heart",
    defaultBizName: "بيوتي لاونج",
    defaultProgramType: "VISITS",
    defaultReward: "جلسة عناية مجانية",
    defaultTarget: 5,
    defaultPaletteIdx: 4,
    quickRewards: ["جلسة عناية مجانية", "خصم 25% على الخدمة", "هدية عناية بالشعر"],
  },
  {
    value: "car_wash",
    label: "مغسلة / خدمات سيارات",
    icon: "car",
    defaultBizName: "توب كلين أوتو",
    defaultProgramType: "VISITS",
    defaultReward: "غسلة كاملة مجاناً",
    defaultTarget: 5,
    defaultPaletteIdx: 2,
    quickRewards: ["غسلة كاملة مجاناً", "تلميع داخلي هدية", "خصم 30% على الباقة"],
  },
  {
    value: "gym",
    label: "جيم / لياقة",
    icon: "dumbbell",
    defaultBizName: "باور فت جيم",
    defaultProgramType: "VISITS",
    defaultReward: "حصة تدريب أو مشروب بروتين",
    defaultTarget: 8,
    defaultPaletteIdx: 3,
    quickRewards: ["حصة تدريب مجانية", "مشروب بروتين هدية", "خصم 20% على التجديد"],
  },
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
    name: "كحلي Recall",
    bgStart: "#FFFFFF",
    bgEnd: "#EEF3F7",
    primary: "#123E5C",
    text: "#142431",
  },
  {
    name: "أخضر هادئ",
    bgStart: "#F4F7F4",
    bgEnd: "#DCFCE7",
    primary: "#16805D",
    text: "#064E3B",
  },
  {
    name: "وردي ناعم",
    bgStart: "#FFF1F5",
    bgEnd: "#FCE7F3",
    primary: "#BE185D",
    text: "#500724",
  },
];

const STEP_LABELS = [
  { step: 1 as const, label: "١. النشاط" },
  { step: 2 as const, label: "٢. الطريقة" },
  { step: 3 as const, label: "٣. المكافأة" },
  { step: 4 as const, label: "٤. الشكل" },
];

export function PublicCardDesigner() {
  const router = useRouter();
  const [step, setStep] = React.useState<1 | 2 | 3 | 4>(1);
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
  const [cardLayout, setCardLayout] = React.useState<CardLayoutStyle>("classic_grid");
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const [simProgress, setSimProgress] = React.useState(2);
  const [designStarted, setDesignStarted] = React.useState(false);
  const startedAtRef = React.useRef<number>(0);

  React.useEffect(() => {
    if (designStarted && startedAtRef.current === 0) {
      startedAtRef.current = Date.now();
      trackFunnelClient("card_design_started");
    }
  }, [designStarted]);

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
  const activePreset =
    CATEGORY_PRESETS.find((p) => p.value === category) ?? CATEGORY_PRESETS[0];

  function markStarted() {
    if (!designStarted) {
      setDesignStarted(true);
    }
  }

  function persistDraft(
    next?: Partial<{
      businessName: string;
      category: BusinessCategory;
      programType: "VISITS" | "POINTS";
      egpPerPoint: number;
      logoDataUrl: string | null;
      primary: string;
      bgStart: string;
      bgEnd: string;
      text: string;
      rewardTitle: string;
      requiredVisits: number;
      stampIcon: StampIconKey;
    }>,
  ) {
    savePublicCardDraft({
      templateSlug: "minimal-coffee",
      businessName: next?.businessName ?? businessName,
      category: next?.category ?? category,
      programType: next?.programType ?? programType,
      pointsEarningMode: "PER_PURCHASE",
      pointsPerUnit: 1,
      egpPerPoint: next?.egpPerPoint ?? egpPerPoint,
      logoDataUrl: next?.logoDataUrl !== undefined ? next.logoDataUrl : logoDataUrl,
      backgroundStart: next?.bgStart ?? palette.bgStart,
      backgroundEnd: next?.bgEnd ?? palette.bgEnd,
      primaryColor: next?.primary ?? customPrimary,
      accentColor: next?.primary ?? customPrimary,
      textColor: next?.text ?? palette.text,
      stampIcon: next?.stampIcon ?? stampIcon,
      rewardTitle: next?.rewardTitle ?? rewardTitle,
      requiredVisits: next?.requiredVisits ?? requiredVisits,
      updatedAt: new Date().toISOString(),
    });
  }

  function handleSelectCategory(preset: CategoryPreset) {
    markStarted();
    const pal = PALETTES[preset.defaultPaletteIdx] ?? PALETTES[0];
    setCategory(preset.value);
    setStampIcon(preset.icon);
    setProgramType(preset.defaultProgramType);
    setRewardTitle(preset.defaultReward);
    setRequiredVisits(preset.defaultTarget);
    setPaletteIdx(preset.defaultPaletteIdx);
    setCustomPrimary(pal.primary);
    setSimProgress(preset.defaultProgramType === "POINTS" ? 40 : 2);
    if (
      !businessName.trim() ||
      CATEGORY_PRESETS.some((p) => p.defaultBizName === businessName)
    ) {
      setBusinessName(preset.defaultBizName);
    }
    persistDraft({
      category: preset.value,
      stampIcon: preset.icon,
      programType: preset.defaultProgramType,
      rewardTitle: preset.defaultReward,
      requiredVisits: preset.defaultTarget,
      primary: pal.primary,
      bgStart: pal.bgStart,
      bgEnd: pal.bgEnd,
      text: pal.text,
    });
    setStep(2);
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
    if (programType === "POINTS") {
      const stepPts = Math.max(10, Math.round(requiredVisits / 4));
      setSimProgress((prev) => (prev >= requiredVisits ? stepPts : Math.min(requiredVisits, prev + stepPts)));
    } else {
      setSimProgress((prev) => (prev >= requiredVisits ? 1 : prev + 1));
    }
  }

  function handleSaveAndStart() {
    markStarted();
    persistDraft();
    const durationMs =
      startedAtRef.current > 0 ? Math.max(0, Date.now() - startedAtRef.current) : 0;
    trackFunnelClient("card_design_completed", {
      category,
      programType,
      requiredVisits,
      duration_ms: durationMs,
    });
    trackFunnelClient("checkout_started", { source: "card_designer" });
    router.push("/signup?plan=starter&from=designer");
  }

  const rewardUnlocked = simProgress >= requiredVisits;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Guided 4-step Builder + Step 5 CTA */}
      <Card className="lg:col-span-6 p-5 sm:p-6 space-y-5">
        {/* Step Navigation Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3.5">
          <div className="flex flex-wrap gap-1.5">
            {STEP_LABELS.map((item) => {
              const isCurrent = step === item.step;
              const isPast = step > item.step;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setStep(item.step)}
                  className={cn(
                    "min-h-[34px] rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer",
                    isCurrent
                      ? "bg-[#123E5C] text-white"
                      : isPast
                        ? "bg-[#16805D]/12 text-[#16805D]"
                        : "bg-[#F1F5F9] text-[#526575] hover:text-[#142431]",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <Badge variant="gold">معاينة مجانية</Badge>
        </div>

        {/* STEP 1: Business Category */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[#142431]">نوع نشاطك إيه؟</h3>
              <p className="text-xs text-[#526575]">
                اختار نشاطك وهنجهزلك قالب مناسب وتقدر تعدّل كل تفصيلة بعد كده.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {CATEGORY_PRESETS.map((preset) => {
                const active = category === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => handleSelectCategory(preset)}
                    className={cn(
                      "flex min-h-[52px] items-center gap-2.5 rounded-xl border p-3 text-start transition-all cursor-pointer",
                      active
                        ? "border-[#123E5C] bg-[#123E5C]/6 text-[#123E5C] ring-1 ring-[#123E5C]/30"
                        : "border-[#E2E8F0] bg-white text-[#142431] hover:bg-[#F8F9FB]",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                        active ? "bg-[#123E5C] text-white" : "bg-[#F1F5F9] text-[#123E5C]",
                      )}
                    >
                      <StampIcon icon={preset.icon} className="h-4 w-4" />
                    </span>
                    <span className="text-xs font-bold leading-snug">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: Program Type */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[#142431]">تحب تكافئ عملاءك إزاي؟</h3>
              <p className="text-xs text-[#526575]">
                اختر الطريقة الأسهل لعملائك والكاشير في محلك.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <button
                type="button"
                onClick={() => {
                  markStarted();
                  const nextVisits = requiredVisits > 15 ? 6 : requiredVisits;
                  setProgramType("VISITS");
                  setRequiredVisits(nextVisits);
                  setSimProgress(2);
                  persistDraft({ programType: "VISITS", requiredVisits: nextVisits });
                }}
                className={cn(
                  "rounded-xl border p-4 text-start transition-all cursor-pointer",
                  programType === "VISITS"
                    ? "border-[#123E5C] bg-[#123E5C]/6 ring-1 ring-[#123E5C]/30"
                    : "border-[#E2E8F0] bg-white hover:bg-[#F8F9FB]",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#142431]">بعد عدد زيارات أو مشتريات</p>
                  {programType === "VISITS" && <Badge variant="brand">مختار</Badge>}
                </div>
                <p className="mt-1 text-xs text-[#526575]">
                  مثلاً: اشتري ٥ مشروبات وخد السادس هدية. مناسب للكافيهات والحلاقين والمغاسل.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  markStarted();
                  const nextPts = requiredVisits < 20 ? 100 : requiredVisits;
                  setProgramType("POINTS");
                  setRequiredVisits(nextPts);
                  setSimProgress(40);
                  persistDraft({ programType: "POINTS", requiredVisits: nextPts });
                }}
                className={cn(
                  "rounded-xl border p-4 text-start transition-all cursor-pointer",
                  programType === "POINTS"
                    ? "border-[#123E5C] bg-[#123E5C]/6 ring-1 ring-[#123E5C]/30"
                    : "border-[#E2E8F0] bg-white hover:bg-[#F8F9FB]",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#142431]">بنقاط بيجمعها العميل على الفاتورة</p>
                  {programType === "POINTS" && <Badge variant="brand">مختار</Badge>}
                </div>
                <p className="mt-1 text-xs text-[#526575]">
                  كل ما العميل يصرف أكتر ياخد نقاط أكتر. مناسب للملابس والأحذية والعطور والمطاعم.
                </p>
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Reward Configuration */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[#142431]">العميل هيكسب إيه؟</h3>
              <p className="text-xs text-[#526575]">
                اختار مكافأة واضحة تحمس عميلك يرجعلك تاني.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="demo-reward">المكافأة</Label>
              <Input
                id="demo-reward"
                value={rewardTitle}
                onChange={(e) => {
                  markStarted();
                  setRewardTitle(e.target.value);
                  persistDraft({ rewardTitle: e.target.value });
                }}
                placeholder="مثال: قهوة مجانية أو خصم 20%"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activePreset.quickRewards.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      markStarted();
                      setRewardTitle(chip);
                      persistDraft({ rewardTitle: chip });
                    }}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                      rewardTitle === chip
                        ? "border-[#123E5C] bg-[#123E5C] text-white"
                        : "border-[#E2E8F0] bg-[#F8F9FB] text-[#142431] hover:bg-slate-100",
                    )}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {programType === "VISITS" ? (
              <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8F9FB] p-3.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="demo-visits">عدد الزيارات المطلوبة للمكافأة</Label>
                  <span className="text-sm font-extrabold text-[#123E5C] tabular-nums">
                    {requiredVisits} زيارات
                  </span>
                </div>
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
                    setSimProgress((prev) => Math.min(prev, n));
                    persistDraft({ requiredVisits: n });
                  }}
                  className="w-full accent-[#123E5C]"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="demo-egp-per-pt">كل كام جنيه = ١ نقطة</Label>
                  <Input
                    id="demo-egp-per-pt"
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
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
                    inputMode="numeric"
                    dir="ltr"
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
        )}

        {/* STEP 4: Personalize Card */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[#142431]">خصّص بطاقة محلك</h3>
              <p className="text-xs text-[#526575]">
                اكتب اسم المحل واختار ألوانك — البطاقة بتتحدّث قدامك فوراً.
              </p>
            </div>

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

            <div className="space-y-2">
              <Label>ألوان البطاقة</Label>
              <div className="flex flex-wrap items-center gap-2.5">
                {PALETTES.map((p, idx) => (
                  <button
                    key={p.name}
                    type="button"
                    aria-label={p.name}
                    onClick={() => {
                      markStarted();
                      setPaletteIdx(idx);
                      setCustomPrimary(p.primary);
                      persistDraft({
                        primary: p.primary,
                        bgStart: p.bgStart,
                        bgEnd: p.bgEnd,
                        text: p.text,
                      });
                    }}
                    className={cn(
                      "h-8 w-8 rounded-full border cursor-pointer transition-transform hover:scale-110",
                      paletteIdx === idx
                        ? "ring-2 ring-[#123E5C] ring-offset-2 border-slate-400"
                        : "border-zinc-300",
                    )}
                    style={{
                      background: `linear-gradient(135deg, ${p.bgStart} 50%, ${p.primary} 50%)`,
                    }}
                    title={p.name}
                  />
                ))}
                <label className="inline-flex items-center gap-1.5 text-xs text-[#526575] ms-2">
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

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8F9FB] px-3.5 py-2 text-xs font-semibold text-[#142431] hover:bg-slate-100 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <span>{logoDataUrl ? "تغيير الشعار" : "رفع شعار المحل (اختياري)"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoChange}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#526575] hover:text-[#123E5C] cursor-pointer"
              >
                <span>إعدادات شكل البطاقة</span>
                {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>

            {showAdvanced && (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FB] p-3 space-y-2">
                <Label>توزيع الأختام</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "classic_grid", label: "شبكة كلاسيكية" },
                      { id: "compact_badge", label: "شريط تقدم" },
                      { id: "minimal_row", label: "صف بسيط" },
                    ] as Array<{ id: CardLayoutStyle; label: string }>
                  ).map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setCardLayout(l.id)}
                      className={cn(
                        "rounded-lg border px-2 py-2 text-[11px] font-semibold cursor-pointer",
                        cardLayout === l.id
                          ? "border-[#123E5C] bg-[#123E5C] text-white"
                          : "border-[#E2E8F0] bg-white text-[#142431]",
                      )}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step Footer Controls */}
        <div className="flex items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
          {step > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="default"
              onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : 1))}
            >
              <ArrowRight className="h-4 w-4" />
              <span>السابق</span>
            </Button>
          ) : (
            <span className="text-[11px] text-[#526575]">معاينة فورية بدون تسجيل</span>
          )}

          {step < 4 ? (
            <Button
              type="button"
              variant="primary"
              size="default"
              onClick={() => {
                markStarted();
                setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : 4));
              }}
            >
              <span>التالي</span>
              <ArrowLeft className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="gold"
              size="lg"
              onClick={handleSaveAndStart}
              className="flex-1 sm:flex-initial font-bold"
            >
              <Sparkles className="h-4 w-4" />
              <span>احفظ بطاقتك وابدأ</span>
            </Button>
          )}
        </div>
      </Card>

      {/* Live Preview + Step 5 Always-Reachable Ownership CTA */}
      <div className="lg:col-span-6 space-y-4">
        <Card className="p-5 sm:p-6 space-y-4 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
            <span className="text-xs font-semibold text-[#526575]">
              معاينة حية لبطاقة عميلك على الموبايل
            </span>
            <Badge variant={rewardUnlocked ? "success" : "neutral"}>
              {rewardUnlocked
                ? "مكافأة جاهزة للاستبدال!"
                : programType === "POINTS"
                  ? `${simProgress} / ${requiredVisits} نقطة`
                  : `${simProgress} / ${requiredVisits} زيارات`}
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
              secondaryTextColor: palette.text === "#FAFAF9" ? "#A8A29E" : "#526575",
              accentColor: customPrimary,
              stampIcon,
              filledStampStyle: "solid",
              emptyStampStyle: "dashed",
              rewardIcon: "gift",
              cardRadius: "xl",
              cardLayout,
              fontFamily: "cairo",
              welcomeMessage: "كل زيارة تقرّبك من هديتك.",
              rewardBadgeText: "",
            }}
            offer={{
              programName: "نادي العملاء الدائمين",
              rewardTitle: rewardTitle || "مكافأة مجانية",
              rewardDescription: "",
              requiredVisits,
            }}
            programType={programType}
            egpPerPoint={egpPerPoint}
            pointsPerUnit={1}
            isPreview={true}
            filledStamps={simProgress}
            locale="ar"
          />

          {/* Simulation strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8F9FB] p-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#123E5C]">
                <QrCode className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#142431]">جرّب تسجيل زيارة للعميل</p>
                <p className="text-[11px] text-[#526575]">
                  شوف إزاي البطاقة بتتحدث قدام عميلك
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="primary" onClick={handleSimVisit}>
                <Plus className="h-3.5 w-3.5" />
                <span>{programType === "POINTS" ? "إضافة نقاط" : "تجربة زيارة"}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSimProgress(0)}
                aria-label="إعادة ضبط"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {rewardUnlocked && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <Gift className="h-4 w-4 text-[#16805D] shrink-0" />
              <span>
                مبروك! العميل وصل لهدفه ومكافأته ({rewardTitle}) جاهزة للاستبدال.
              </span>
            </div>
          )}

          {/* Step 5 Ownership CTA */}
          <div className="rounded-2xl border border-[#123E5C]/15 bg-[#123E5C]/5 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#123E5C] shrink-0 mt-0.5" />
              <p className="text-xs font-semibold text-[#142431] leading-relaxed">
                تصميمك بيتحفظ تلقائياً على جهازك — أنشئ حسابك وهننقل البطاقة لحساب محلك فوراً.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="lg"
              className="w-full font-bold"
              onClick={handleSaveAndStart}
            >
              <span>احفظ بطاقتك وابدأ</span>
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
