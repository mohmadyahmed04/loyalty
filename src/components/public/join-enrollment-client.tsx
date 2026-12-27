"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronDown, ChevronUp, Info, KeyRound, Loader2, Lock, ShieldCheck, Sparkles, UserPlus } from "lucide-react";
import type { CardDesignConfig } from "@/lib/loyalty/types";
import { resolveBrandInvitationTheme } from "@/lib/loyalty/brand-themes";
import { formatLocalizedRewardText } from "@/lib/loyalty/localization";
import { buildHumanReadableOfferSummary } from "@/lib/loyalty/schemas";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card } from "@/components/ui/card";

function normalizeDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

interface JoinEnrollmentClientProps {
  slug: string;
  enrollmentOpen: boolean;
  programStatus: string;
  initialMode?: "enroll" | "recover";
  organization: {
    name: string;
    category?: string;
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
    program_type?: "VISITS" | "POINTS";
    points_earning_mode?: "PER_PURCHASE" | "FIXED_PER_VISIT";
    points_per_unit?: number;
    egp_per_point?: number;
    required_stamps: number;
    stamps_per_visit: number;
    minimum_purchase_amount: number | null;
    terms_and_conditions: string;
    welcome_stamp: boolean;
    design_config: CardDesignConfig;
  };
}

export function JoinEnrollmentClient({
  slug,
  enrollmentOpen,
  initialMode = "enroll",
  organization,
  version,
}: JoinEnrollmentClientProps) {
  const router = useRouter();
  // Default customer-facing journey to Egyptian Arabic per product standard; allow manual toggle
  const [locale, setLocale] = React.useState<"ar" | "en">("ar");
  const isAr = locale === "ar";

  const [mode, setMode] = React.useState<"enroll" | "recover">(initialMode);

  // Registration fields (single full-name input split cleanly for API compatibility)
  const [customerName, setCustomerName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [showOptionalPin, setShowOptionalPin] = React.useState(false);
  const [recoveryPin, setRecoveryPin] = React.useState("");
  const [privacyConsent, setPrivacyConsent] = React.useState(false);
  const [marketingConsent, setMarketingConsent] = React.useState(false);

  // Recovery fields
  const [recoverPhone, setRecoverPhone] = React.useState("");
  const [recoverMethod, setRecoverMethod] = React.useState<"pin" | "code">("pin");
  const [recoverPin, setRecoverPin] = React.useState("");
  const [recoverCode, setRecoverCode] = React.useState("");

  // Non-sensitive local UI reference (never used for authorization)
  const [savedRef, setSavedRef] = React.useState<{ cardCode?: string } | null>(null);

  const [submitting, setSubmitting] = React.useState(false);
  const submittingRef = React.useRef(false);
  const idempotencyKeyRef = React.useRef<string | null>(null);
  const formStartMsRef = React.useRef<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [incidentRef, setIncidentRef] = React.useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = React.useState<string | null>(null);

  const nameParts = customerName.trim().split(/\s+/).filter(Boolean);
  const derivedFirstName = nameParts[0] || "";
  const derivedLastName = nameParts.slice(1).join(" ");
  const normalizedPhoneInput = normalizeDigits(phone).replace(/[\s()-]/g, "");
  const isEgyptianMobileValid = /^(\+?20)?0?1[0125]\d{8}$/.test(normalizedPhoneInput);
  const brandTheme = resolveBrandInvitationTheme(
    organization.category,
    version.design_config,
    locale,
  );

  React.useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [slug, customerName, phone]);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`ls_card_ref_${slug}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { cardCode?: string };
        if (parsed?.cardCode) queueMicrotask(() => setSavedRef(parsed));
      }
    } catch {
      // Ignore storage access errors
    }
  }, [slug]);

  const isPointsProgram = version.program_type === "POINTS";
  const offerSummary = buildHumanReadableOfferSummary(
    {
      programType: version.program_type ?? "VISITS",
      pointsEarningMode: version.points_earning_mode,
      pointsPerUnit: version.points_per_unit,
      egpPerPoint: version.egp_per_point,
      requiredVisits: version.required_stamps,
      stampsPerVisit: version.stamps_per_visit,
      rewardTitle: version.reward_title,
      minimumPurchaseAmount: version.minimum_purchase_amount,
      welcomeStamp: isPointsProgram ? false : version.welcome_stamp,
    },
    locale,
  );

  function saveNonSensitiveCardRef(cardCode?: string) {
    if (!cardCode) return;
    try {
      window.localStorage.setItem(
        `ls_card_ref_${slug}`,
        JSON.stringify({ cardCode, orgName: organization.name, slug }),
      );
    } catch {
      // Ignore storage errors
    }
  }

  function markFormStarted() {
    if (formStartMsRef.current === null) {
      formStartMsRef.current = typeof performance !== "undefined" ? performance.now() : Date.now();
    }
  }

  async function handleEnrollSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;

    setError(null);
    setIncidentRef(null);
    setRecoveryNotice(null);

    if (!derivedFirstName) {
      setError(isAr ? "من فضلك اكتب اسمك." : "Please enter your name.");
      return;
    }

    const trimmedPin = recoveryPin.trim();
    if (trimmedPin.length > 0 && !/^\d{4,6}$/.test(trimmedPin)) {
      setError(
        isAr
          ? "الرمز السري لازم يكون من ٤ لـ ٦ أرقام."
          : "Recovery PIN must be 4-6 digits.",
      );
      return;
    }

    if (!privacyConsent) {
      setError(
        isAr
          ? "لازم توافق على حفظ بياناتك عشان نطلعلك كارت المكافآت."
          : "Please accept the privacy policy to receive your card.",
      );
      return;
    }

    if (!idempotencyKeyRef.current) {
      const rand =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID().replace(/-/g, "")
          : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      idempotencyKeyRef.current = `web_${rand}`;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          firstName: derivedFirstName,
          lastName: derivedLastName,
          phone: normalizedPhoneInput,
          recoveryPin: trimmedPin || undefined,
          privacyConsent,
          marketingConsent,
          idempotencyKey: idempotencyKeyRef.current,
        }),
      });
      const json = await res.json();

      if (!res.ok) {
        if (json.incidentRef) {
          setIncidentRef(String(json.incidentRef));
        }
        setError(
          json.error ||
            (isAr
              ? "حصلت مشكلة أثناء التسجيل. حاول مرة تانية أو تواصل مع المحل."
              : "Could not complete registration."),
        );
        return;
      }

      if (json.status === "ENROLLED" && json.cardPath) {
        saveNonSensitiveCardRef(json.cardCode);
        router.push(json.cardPath);
        router.refresh();
        return;
      }

      // Existing membership or verification required: guide cleanly into Secure Card Recovery
      setRecoverPhone(phone);
      setMode("recover");
      setRecoveryNotice(
        json.message ||
          (isAr
            ? "لو عندك بطاقة مسجّلة بالفعل في المتجر ده، تقدر تفتحها فوراً برقم موبايلك مع الرمز السري (PIN) أو رمز الاسترجاع من الكاشير."
            : "If you already hold a card with this business, verify your phone with your PIN or a staff-issued recovery code."),
      );
    } catch {
      setError(
        isAr
          ? "الاتصال بالإنترنت ضعيف. حاول مرة تانية."
          : "Network error while enrolling. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleRecoverSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setRecoveryNotice(null);

    if (recoverMethod === "pin" && !/^\d{4,6}$/.test(recoverPin.trim())) {
      setError(
        isAr
          ? "اكتب الرمز السري المكون من ٤ إلى ٦ أرقام."
          : "Enter your 4-6 digit recovery PIN.",
      );
      return;
    }

    if (recoverMethod === "code" && recoverCode.trim().length < 6) {
      setError(
        isAr
          ? "اكتب رمز الاسترجاع الصحيح (من بطاقتك أو من الكاشير)."
          : "Enter a valid recovery code.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          phone: recoverPhone,
          pin: recoverMethod === "pin" ? recoverPin.trim() : undefined,
          recoveryCode: recoverMethod === "code" ? recoverCode.trim() : undefined,
        }),
      });
      const json = await res.json();

      if (!res.ok) {
        setError(
          json.error ||
            (isAr
              ? "البيانات غير مطابقة. تأكد من رقم الموبايل والرمز السري أو اطلب رمز من الكاشير."
              : "Verification failed. Please check your details or ask staff."),
        );
        return;
      }

      if (json.cardPath) {
        saveNonSensitiveCardRef(json.cardCode);
        router.push(json.cardPath);
        router.refresh();
      }
    } catch {
      setError(
        isAr
          ? "في مشكلة في الاتصال. حاول مرة تانية."
          : "Network error during recovery.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="min-h-dvh px-4 py-6 sm:py-10 flex flex-col items-center"
      style={{ backgroundColor: brandTheme.pageBackground }}
    >
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold"
            style={{
              backgroundColor: brandTheme.headerTint,
              color: brandTheme.accentColor,
              border: `1px solid ${brandTheme.surfaceBorder}`,
            }}
          >
            <Sparkles className="h-3 w-3" />
            <span>{brandTheme.eyebrow}</span>
          </span>
          <button
            type="button"
            onClick={() => setLocale((prev) => (prev === "ar" ? "en" : "ar"))}
            className="rounded-full border border-black/10 bg-white px-3 py-1 text-[11px] font-semibold text-[#142431] hover:bg-white/80 cursor-pointer"
          >
            {isAr ? "English" : "عربي"}
          </button>
        </div>

        {/* Merchant Identity & Reward Promise (First Screen) */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          {organization.logo_url ? (
            <img
              src={organization.logo_url}
              alt={organization.name}
              className="h-16 w-16 rounded-2xl object-cover border border-black/10 bg-white shadow-sm"
            />
          ) : (
            <div
              className="flex h-16 w-16 items-center justify-center rounded-2xl text-xl font-extrabold shadow-sm"
              style={{
                backgroundColor: brandTheme.accentColor,
                color: brandTheme.accentForeground,
              }}
            >
              {organization.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <h1 className="text-2xl font-extrabold tracking-tight text-[#142431]">
            {organization.name}
          </h1>
          <p className="text-sm font-semibold text-[#142431]/85 max-w-sm">
            {formatLocalizedRewardText(version.reward_title, locale)}
          </p>
          <p className="text-xs font-medium text-[#526575]">{offerSummary}</p>
        </div>

        {/* Live Branded Card Preview (Clearly Labeled Preview) */}
        <div className="space-y-1.5">
          <LoyaltyCardPreview
            design={{
              ...version.design_config,
              businessName: organization.name,
              logoUrl: organization.logo_url ?? version.design_config.logoUrl,
            }}
            offer={{
              programName: version.program_name,
              rewardTitle: version.reward_title,
              rewardDescription: version.reward_description,
              requiredVisits: version.required_stamps,
            }}
            programType={version.program_type ?? "VISITS"}
            egpPerPoint={version.egp_per_point}
            pointsPerUnit={version.points_per_unit}
            isPreview={true}
            customerFirstName={derivedFirstName || undefined}
            filledStamps={!isPointsProgram && version.welcome_stamp ? 1 : 0}
            locale={locale}
          />
          <p className="text-center text-[11px] font-medium text-[#5C6378]">
            {isAr
              ? "ده شكل كارتك — هيشتغل معاك فوراً بعد ما تسجل"
              : "Card preview — your official card is ready right after signup"}
          </p>
        </div>

        {/* Enrollment / Recovery Card */}
        <Card className="p-5 sm:p-6 space-y-5 bg-white">
          {savedRef?.cardCode && mode === "enroll" && (
            <div
              className="rounded-xl border p-3 text-xs text-[#142431] flex items-center justify-between gap-2"
              style={{
                backgroundColor: brandTheme.headerTint,
                borderColor: brandTheme.surfaceBorder,
              }}
            >
              <span>
                {isAr
                  ? `عندك بطاقة سابقة (${savedRef.cardCode})؟`
                  : `Have an existing card (${savedRef.cardCode})?`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setMode("recover");
                  setError(null);
                }}
                className="font-bold underline shrink-0 cursor-pointer"
                style={{ color: brandTheme.accentColor }}
              >
                {isAr ? "افتحها من هنا" : "Recover it"}
              </button>
            </div>
          )}

          {/* Mode Tabs: New Customer vs Returning Customer Recovery */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F1F5F9] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("enroll");
                setError(null);
                setRecoveryNotice(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                mode === "enroll"
                  ? "bg-white text-[#142431] shadow-xs"
                  : "text-[#526575] hover:text-[#142431]"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>{isAr ? "اشترك دلوقتي" : "New Card"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("recover");
                setError(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                mode === "recover"
                  ? "bg-white text-[#171D2B] shadow-xs"
                  : "text-[#5C6378] hover:text-[#171D2B]"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{isAr ? "عندي كارت قبل كده" : "Recover Card"}</span>
            </button>
          </div>

          {mode === "enroll" && !enrollmentOpen ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex gap-2.5">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {isAr ? "التسجيل الجديد متوقف مؤقتاً" : "New enrollment is currently paused"}
                </p>
                <p className="mt-1 leading-relaxed">
                  {isAr
                    ? "لو معاك بطاقة سابقة، تقدر تضغط على «عندي بطاقة بالفعل» لاسترجاعها، أو اسأل الكاشير في المكان."
                    : "If you already have a card, switch to Recover Card above or check with store staff."}
                </p>
              </div>
            </div>
          ) : mode === "enroll" ? (
            <form onSubmit={handleEnrollSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 leading-relaxed space-y-1"
                >
                  <p>{error}</p>
                  {incidentRef && (
                    <p className="text-[11px] font-mono text-rose-600">
                      {isAr ? `رقم المرجع: ${incidentRef}` : `Incident ref: ${incidentRef}`}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="customerName">{isAr ? "اسمك *" : "Your name *"}</Label>
                <Input
                  id="customerName"
                  required
                  minLength={1}
                  maxLength={120}
                  autoComplete="name"
                  placeholder={isAr ? "مثال: أحمد محمد" : "Sara Hassan"}
                  value={customerName}
                  onChange={(e) => {
                    markFormStarted();
                    setCustomerName(e.target.value);
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="phone">{isAr ? "رقم الموبايل *" : "Mobile phone number *"}</Label>
                  {isEgyptianMobileValid && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16805D]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isAr ? "رقم صحيح" : "Valid"}
                    </span>
                  )}
                </div>
                <Input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  required
                  placeholder="01001234567"
                  value={phone}
                  onChange={(e) => {
                    markFormStarted();
                    setPhone(normalizeDigits(e.target.value));
                  }}
                />
                <p className="text-[11px] text-[#526575]">
                  {isAr
                    ? "اكتب رقم موبايلك المصري (010 / 011 / 012 / 015) — بيُستخدم لربط زياراتك فقط."
                    : "Egyptian mobile (010/011/012/015) or international E.164 format."}
                </p>
              </div>

              {/* Optional Recovery PIN (collapsed for faster 15-30s enrollment) */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FB] p-3 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowOptionalPin((prev) => !prev)}
                  className="flex w-full items-center justify-between text-xs font-semibold text-[#142431] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-[#526575]" />
                    <span>
                      {isAr
                        ? "إضافة رقم سري لاسترجاع البطاقة من أي جهاز (اختياري)"
                        : "Set a 4-6 digit recovery PIN (optional)"}
                    </span>
                  </span>
                  {showOptionalPin ? (
                    <ChevronUp className="h-4 w-4 text-[#526575]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#526575]" />
                  )}
                </button>
                {showOptionalPin && (
                  <div className="space-y-1.5 pt-1">
                    <Input
                      id="recoveryPin"
                      type="password"
                      inputMode="numeric"
                      pattern="\d{4,6}"
                      minLength={4}
                      maxLength={6}
                      dir="ltr"
                      placeholder="••••"
                      value={recoveryPin}
                      onChange={(e) =>
                        setRecoveryPin(
                          normalizeDigits(e.target.value).replace(/\D/g, "").slice(0, 6),
                        )
                      }
                    />
                    <p className="text-[11px] text-[#526575]">
                      {isAr
                        ? "تقدر تضيفه دلوقتي أو من داخل بطاقتك لاحقاً."
                        : "You can set this now or anytime from inside your card."}
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-2.5 text-xs text-[#171D2B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={privacyConsent}
                    onChange={(e) => setPrivacyConsent(e.target.checked)}
                    required
                    className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] accent-[#6555DC]"
                  />
                  <span>
                    {isAr
                      ? "موافق على حفظ اسمي ورقم موبايلي عشان أستخدم كارت المكافآت والهدايا."
                      : "I agree to store my name and phone number to use my rewards card."}
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-[#5C6378] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] accent-[#6555DC]"
                  />
                  <span>
                    {isAr
                      ? "حابب أعرف عن العروض والهدايا الجديدة (اختياري)."
                      : "I'd like to hear about special offers from this business (optional)."}
                  </span>
                </label>
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full font-bold shadow-sm"
                style={{
                  backgroundColor: brandTheme.accentColor,
                  color: brandTheme.accentForeground,
                }}
                disabled={submitting}
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{isAr ? "اشترك وخد كارتك" : brandTheme.ctaLabel}</span>
              </Button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#5C6378]">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  {isAr ? "من غير تحميل تطبيق • كارتك بيتحفظ على موبايلك فوراً" : "No app needed • Your card saves right to your phone"}
                </span>
              </p>
            </form>
          ) : (
            <form onSubmit={handleRecoverSubmit} className="space-y-4">
              {recoveryNotice && (
                <div
                  aria-live="polite"
                  className="rounded-xl border border-[#123E5C]/20 bg-[#123E5C]/5 p-3.5 text-xs text-[#142431] leading-relaxed"
                >
                  {recoveryNotice}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 leading-relaxed space-y-1"
                >
                  <p>{error}</p>
                  {incidentRef && (
                    <p className="text-[11px] font-mono text-rose-600">
                      {isAr ? `رقم المرجع: ${incidentRef}` : `Incident ref: ${incidentRef}`}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="recoverPhone">{isAr ? "رقم الموبايل المسجّل *" : "Registered Phone *"}</Label>
                <Input
                  id="recoverPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  required
                  placeholder="01001234567"
                  value={recoverPhone}
                  onChange={(e) => setRecoverPhone(normalizeDigits(e.target.value))}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRecoverMethod("pin")}
                  className={`min-h-[42px] rounded-lg border px-2.5 py-2 text-xs font-semibold cursor-pointer ${
                    recoverMethod === "pin"
                      ? "border-[#123E5C] bg-[#123E5C]/8 text-[#123E5C]"
                      : "border-[#E2E8F0] bg-white text-[#526575]"
                  }`}
                >
                  {isAr ? "بالرمز السري (PIN)" : "Recovery PIN"}
                </button>
                <button
                  type="button"
                  onClick={() => setRecoverMethod("code")}
                  className={`min-h-[42px] rounded-lg border px-2.5 py-2 text-xs font-semibold cursor-pointer ${
                    recoverMethod === "code"
                      ? "border-[#123E5C] bg-[#123E5C]/8 text-[#123E5C]"
                      : "border-[#E2E8F0] bg-white text-[#526575]"
                  }`}
                >
                  {isAr ? "برمز استرجاع / الكاشير" : "Backup / Staff Code"}
                </button>
              </div>

              {recoverMethod === "pin" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="recoverPinInput">
                    {isAr ? "الرمز السري (٤–٦ أرقام) *" : "4-6 Digit Recovery PIN *"}
                  </Label>
                  <Input
                    id="recoverPinInput"
                    type="password"
                    inputMode="numeric"
                    dir="ltr"
                    required
                    minLength={4}
                    maxLength={6}
                    placeholder="••••"
                    value={recoverPin}
                    onChange={(e) =>
                      setRecoverPin(normalizeDigits(e.target.value).replace(/\D/g, "").slice(0, 6))
                    }
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="recoverCodeInput">
                    {isAr ? "رمز الاسترجاع (RC-XXXX-XXXX) *" : "Recovery Code *"}
                  </Label>
                  <Input
                    id="recoverCodeInput"
                    required
                    dir="ltr"
                    placeholder="RC-XXXX-XXXX"
                    className="font-mono uppercase"
                    value={recoverCode}
                    onChange={(e) => setRecoverCode(e.target.value)}
                  />
                  <p className="text-[11px] text-[#526575]">
                    {isAr
                      ? "لو نسيت الرمز السري، اطلب من الكاشير رمز استرجاع سريع بعد التأكد من بياناتك."
                      : "Forgot your PIN? Ask staff in-store to issue a 15-minute one-time recovery code."}
                  </p>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full font-bold"
                style={{
                  backgroundColor: brandTheme.accentColor,
                  color: brandTheme.accentForeground,
                }}
                disabled={submitting}
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{isAr ? "افتح بطاقتي" : "Open My Card"}</span>
              </Button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#526575]">
                <Lock className="h-3.5 w-3.5" />
                <span>
                  {isAr
                    ? "حماية كاملة: لا يتم عرض أي بطاقة برقم الموبايل فقط"
                    : "Protected: cards are never exposed via unverified phone numbers"}
                </span>
              </p>
            </form>
          )}

          {version.terms_and_conditions && (
            <div className="border-t border-zinc-100 pt-3 text-[11px] text-[#526575] space-y-1">
              <p className="font-semibold text-[#142431]">
                {isAr ? "الشروط والأحكام" : "Terms & Conditions"}
              </p>
              <p className="leading-relaxed">{version.terms_and_conditions}</p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
