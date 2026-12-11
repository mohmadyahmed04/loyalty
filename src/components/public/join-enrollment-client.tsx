"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Info, KeyRound, Loader2, Lock, ShieldCheck, UserPlus } from "lucide-react";
import type { CardDesignConfig } from "@/lib/loyalty/types";
import { formatLocalizedRewardText } from "@/lib/loyalty/localization";
import { buildHumanReadableOfferSummary } from "@/lib/loyalty/schemas";
import { LoyaltyCardPreview } from "@/components/loyalty/loyalty-card-preview";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card } from "@/components/ui/card";

interface JoinEnrollmentClientProps {
  slug: string;
  enrollmentOpen: boolean;
  programStatus: string;
  initialMode?: "enroll" | "recover";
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

  // Registration fields
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [phone, setPhone] = React.useState("");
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
  const [error, setError] = React.useState<string | null>(null);
  const [incidentRef, setIncidentRef] = React.useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [slug, firstName, lastName, phone]);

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

  async function handleEnrollSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;

    setError(null);
    setIncidentRef(null);
    setRecoveryNotice(null);

    if (!/^\d{4,6}$/.test(recoveryPin.trim())) {
      setError(
        isAr
          ? "اختار رقم سري من ٤ لـ ٦ أرقام عشان تقدر تسترجع بطاقتك من أي جهاز تاني."
          : "Please choose a 4-6 digit recovery PIN so you can recover your card on any device.",
      );
      return;
    }

    if (!privacyConsent) {
      setError(
        isAr
          ? "لازم توافق على حفظ بياناتك عشان نطلعلك بطاقة الولاء."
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
          firstName,
          lastName,
          phone,
          recoveryPin: recoveryPin.trim(),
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
      className="min-h-screen bg-[#FAFAFA] px-4 py-6 sm:py-10 flex flex-col items-center"
    >
      <div className="w-full max-w-md space-y-5">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setLocale((prev) => (prev === "ar" ? "en" : "ar"))}
            className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-600 hover:bg-zinc-50 cursor-pointer"
          >
            {isAr ? "English" : "مصري"}
          </button>
        </div>

        {/* Merchant Identity */}
        <div className="flex flex-col items-center text-center space-y-2">
          {organization.logo_url ? (
            <img
              src={organization.logo_url}
              alt={organization.name}
              className="h-14 w-14 rounded-2xl object-cover border border-zinc-200 bg-white shadow-xs"
            />
          ) : (
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-xs"
              style={{ backgroundColor: version.design_config.accentColor }}
            >
              {organization.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {organization.name}
          </h1>
          <p className="text-sm font-medium text-slate-600">{version.offer_title}</p>
        </div>

        {/* Live Card Preview */}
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
          filledStamps={!isPointsProgram && version.welcome_stamp ? 1 : 0}
          locale={locale}
        />

        {/* Offer & Auth/Registration Card */}
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-3.5 text-xs space-y-1">
            <p className="font-semibold text-slate-900">
              {formatLocalizedRewardText(version.reward_title, locale)}
            </p>
            <p className="text-slate-600 leading-relaxed">{version.reward_description}</p>
            <p className="text-indigo-700 font-medium pt-1">{offerSummary}</p>
          </div>

          {savedRef?.cardCode && mode === "enroll" && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-950 flex items-center justify-between gap-2">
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
                className="font-bold text-indigo-700 underline shrink-0 cursor-pointer"
              >
                {isAr ? "افتحها من هنا" : "Recover it"}
              </button>
            </div>
          )}

          {/* Mode Tabs: New Customer vs Returning Customer Recovery */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("enroll");
                setError(null);
                setRecoveryNotice(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                mode === "enroll"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>{isAr ? "عضو جديد" : "New Card"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("recover");
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                mode === "recover"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{isAr ? "عندي بطاقة بالفعل" : "Recover Card"}</span>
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
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 leading-relaxed space-y-1">
                  <p>{error}</p>
                  {incidentRef && (
                    <p className="text-[11px] font-mono text-rose-600">
                      {isAr ? `رقم المرجع: ${incidentRef}` : `Incident ref: ${incidentRef}`}
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="firstName">{isAr ? "الاسم الأول *" : "First name *"}</Label>
                  <Input
                    id="firstName"
                    required
                    minLength={1}
                    maxLength={80}
                    placeholder={isAr ? "أحمد" : "Sara"}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lastName">{isAr ? "اسم العيلة (اختياري)" : "Last name (optional)"}</Label>
                  <Input
                    id="lastName"
                    maxLength={80}
                    placeholder={isAr ? "محمد" : "Hassan"}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="phone">{isAr ? "رقم الموبايل *" : "Mobile phone number *"}</Label>
                <Input
                  id="phone"
                  type="tel"
                  required
                  placeholder="01001234567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <p className="text-[11px] text-slate-500">
                  {isAr
                    ? "اكتب رقمك المصري (010 / 011 / 012 / 015) أو رقم دولي."
                    : "Supports Egyptian numbers (e.g. 010...) and international E.164 formats."}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="recoveryPin">
                  {isAr ? "رقم سري لاسترجاع بطاقتك (٤–٦ أرقام) *" : "Recovery PIN (4-6 digits) *"}
                </Label>
                <Input
                  id="recoveryPin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  required
                  minLength={4}
                  maxLength={6}
                  placeholder="••••"
                  value={recoveryPin}
                  onChange={(e) =>
                    setRecoveryPin(
                      e.target.value
                        .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
                        .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
                        .replace(/\D/g, "")
                        .slice(0, 6),
                    )
                  }
                />
                <p className="text-[11px] text-slate-500">
                  {isAr
                    ? "احفظ الرقم ده — هتحتاجه لو غيرت موبايلك أو فتحت البطاقة من جهاز تاني."
                    : "Remember this PIN to securely recover your card on any new device."}
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={privacyConsent}
                    onChange={(e) => setPrivacyConsent(e.target.checked)}
                    required
                    className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-indigo-600"
                  />
                  <span>
                    {isAr
                      ? "موافق على حفظ اسمي ورقم موبايلي لإدارة بطاقة الولاء والمكافآت."
                      : "I agree to store my name and phone number to manage my digital loyalty card and rewards."}
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-indigo-600"
                  />
                  <span>
                    {isAr
                      ? "حابب أستلم عروض وخصومات المتجر (اختياري)."
                      : "I agree to receive occasional loyalty updates from this business (optional)."}
                  </span>
                </label>
              </div>

              <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isAr ? "طلّع بطاقة الولاء بتاعتي" : "Get My Loyalty Card"}
              </Button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  {isAr ? "بدون تحميل تطبيق • بطاقتك بتتحفظ تلقائياً" : "Instant web card • Automatically saved"}
                </span>
              </p>
            </form>
          ) : (
            <form onSubmit={handleRecoverSubmit} className="space-y-4">
              {recoveryNotice && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3.5 text-xs text-indigo-950 leading-relaxed">
                  {recoveryNotice}
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 leading-relaxed space-y-1">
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
                  required
                  placeholder="01001234567"
                  value={recoverPhone}
                  onChange={(e) => setRecoverPhone(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRecoverMethod("pin")}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer ${
                    recoverMethod === "pin"
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                      : "border-zinc-200 bg-white text-slate-600"
                  }`}
                >
                  {isAr ? "بالرمز السري (PIN)" : "Recovery PIN"}
                </button>
                <button
                  type="button"
                  onClick={() => setRecoverMethod("code")}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer ${
                    recoverMethod === "code"
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                      : "border-zinc-200 bg-white text-slate-600"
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
                    required
                    minLength={4}
                    maxLength={6}
                    placeholder="••••"
                    value={recoverPin}
                    onChange={(e) => setRecoverPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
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
                    placeholder="RC-XXXX-XXXX"
                    className="font-mono uppercase"
                    value={recoverCode}
                    onChange={(e) => setRecoverCode(e.target.value)}
                  />
                  <p className="text-[11px] text-slate-500">
                    {isAr
                      ? "لو نسيت الرمز السري، اطلب من الكاشير رمز استرجاع سريع بعد التأكد من بياناتك."
                      : "Forgot your PIN? Ask staff in-store to issue a 15-minute one-time recovery code."}
                  </p>
                </div>
              )}

              <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isAr ? "افتح بطاقتي" : "Open My Card"}
              </Button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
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
            <div className="border-t border-zinc-100 pt-3 text-[11px] text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">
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
