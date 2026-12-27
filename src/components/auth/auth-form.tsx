"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { type AppLocale } from "@/config/brand";
import { loadPublicCardDraft, type PublicCardDraft } from "@/lib/loyalty/draft-storage";
import { RecallLogo } from "@/components/brand/recall-logo";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card } from "@/components/ui/card";

function sanitizeNextPath(nextPath: string | null | undefined, fallback: string): string {
  if (!nextPath || !nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return fallback;
  }
  return nextPath;
}

export function AuthForm({
  mode,
  locale,
  nextPath,
  templateSlug,
  planCode,
}: {
  mode: "login" | "signup";
  locale: AppLocale;
  nextPath?: string;
  templateSlug?: string;
  planCode?: string;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [fullName, setFullName] = React.useState("");
  const [businessName, setBusinessName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [acceptTerms, setAcceptTerms] = React.useState(false);
  const [savedDraft, setSavedDraft] = React.useState<PublicCardDraft | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (mode !== "signup") return;
    const draft = loadPublicCardDraft();
    if (draft) {
      queueMicrotask(() => {
        setSavedDraft(draft);
        if (draft.businessName) {
          setBusinessName((prev) => prev || draft.businessName);
        }
      });
    }
  }, [mode]);

  const envConfigured = getSupabasePublicEnv().isConfigured;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!envConfigured) {
      setError(
        isAr
          ? "إعدادات Supabase غير مكتملة في متغيرات البيئة."
          : "Supabase environment credentials are not configured yet (.env.local).",
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === "signup") {
        if (password !== confirmPassword) {
          setError(
            isAr
              ? "كلمة المرور وتأكيد كلمة المرور غير متطابقتين."
              : "Password and confirm password do not match.",
          );
          return;
        }
        const regRes = await fetch("/api/public/merchant-register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: fullName.trim(),
            businessName: businessName.trim(),
            category: savedDraft?.category ?? "retail_store",
            planCode: planCode || "starter",
            email: email.trim(),
            phone: phone.trim(),
            password,
            confirmPassword,
            acceptTerms,
            preferredLocale: locale,
          }),
        });
        const regBody = (await regRes.json()) as { ok: boolean; error?: string };
        if (!regRes.ok || !regBody.ok) {
          setError(regBody.error || (isAr ? "تعذر إنشاء الحساب." : "Failed to create account."));
          return;
        }

        const { error: signInAfterRegErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInAfterRegErr) {
          setError(signInAfterRegErr.message);
          return;
        }

        const targetAfterAuth = sanitizeNextPath(
          nextPath,
          savedDraft
            ? "/merchant/cards/new?from=designer"
            : templateSlug
              ? `/merchant/cards/new?template=${encodeURIComponent(templateSlug)}`
              : "/merchant",
        );
        router.push(targetAfterAuth);
        router.refresh();
        return;
      } else {
        const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (signInError) {
          setError(signInError.message);
          return;
        }

        let defaultDest = "/merchant";
        if (signInData.user) {
          const { data: prof } = await supabase
            .from("profiles")
            .select("platform_role")
            .eq("user_id", signInData.user.id)
            .maybeSingle();
          if (prof?.platform_role === "PLATFORM_ADMIN") {
            defaultDest = "/admin";
          }
        }

        const target = sanitizeNextPath(nextPath, defaultDest);
        router.push(target);
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--background)] px-4 py-12">
      <Link href="/" className="mb-8 flex items-center">
        <RecallLogo variant="horizontal" theme="light" size="lg" />
      </Link>

      <Card className="w-full max-w-md p-6 sm:p-8">
        <h1 className="text-xl font-bold text-slate-900">
          {mode === "signup"
            ? isAr
              ? "إنشاء حساب تاجر جديد"
              : "Create your merchant account"
            : isAr
              ? "تسجيل الدخول"
              : "Sign in to your account"}
        </h1>
        <p className="mt-1.5 text-sm text-[#64748B]">
          {mode === "signup"
            ? isAr
              ? "أنشئ حساب محلك مجاناً، صمّم بطاقة الولاء، وفعّل الاشتراك وقتما تكون جاهزاً."
              : "Create your merchant account, design your draft loyalty card, and activate when ready."
            : isAr
              ? "لأصحاب المتاجر والموظفين ومديري المنصة."
              : "For merchant owners, staff scanners, and admins."}
        </p>

        {!envConfigured && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            {isAr
              ? "ملاحظة: لم يتم ضبط NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_ANON_KEY بعد."
              : "Setup required: configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local to authenticate."}
          </div>
        )}

        {savedDraft && mode === "signup" && (
          <div className="mt-4 rounded-xl border border-[#123E5C]/20 bg-[#123E5C]/5 p-3 text-xs font-medium text-[#142431] flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#E4AD45]" />
            <span>
              {isAr
                ? `تصميم بطاقة "${savedDraft.businessName}" محفوظ — هيتنقل لحسابك فور التسجيل.`
                : `Your card design for "${savedDraft.businessName}" is saved and will carry over after signup.`}
            </span>
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {infoMessage && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
            {infoMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === "signup" && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="fullName">{isAr ? "الاسم الكامل" : "Full name"}</Label>
                <Input
                  id="fullName"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  placeholder={isAr ? "أحمد محمد" : "Alex Morgan"}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="businessName">{isAr ? "اسم المحل أو النشاط" : "Business name"}</Label>
                <Input
                  id="businessName"
                  type="text"
                  autoComplete="organization"
                  required
                  minLength={2}
                  placeholder={isAr ? "كافيه أو متجر..." : "Cairo Coffee"}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">{isAr ? "رقم الموبايل" : "Mobile phone"}</Label>
                <Input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  dir="ltr"
                  placeholder="01012345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="email">{isAr ? "البريد الإلكتروني" : "Work email"}</Label>
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              placeholder="owner@coffeeshop.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">{isAr ? "كلمة المرور" : "Password"}</Label>
            <Input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {mode === "signup" && (
            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">
                {isAr ? "تأكيد كلمة المرور" : "Confirm password"}
              </Label>
              <Input
                id="confirmPassword"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
          )}

          {mode === "signup" && (
            <label className="flex items-start gap-2.5 text-xs text-[#64748B] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#E2E8F0] text-[#123E5C]"
              />
              <span>
                {isAr ? (
                  <>
                    أوافق على{" "}
                    <Link href="/terms" className="underline text-[#123E5C]">
                      الشروط والأحكام
                    </Link>{" "}
                    و{" "}
                    <Link href="/privacy" className="underline text-[#123E5C]">
                      سياسة الخصوصية
                    </Link>
                    .
                  </>
                ) : (
                  <>
                    I agree to the{" "}
                    <Link href="/terms" className="underline text-[#123E5C]">
                      Terms
                    </Link>{" "}
                    and{" "}
                    <Link href="/privacy" className="underline text-[#123E5C]">
                      Privacy Policy
                    </Link>
                    .
                  </>
                )}
              </span>
            </label>
          )}

          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "signup"
              ? isAr
                ? "إنشاء الحساب والمتابعة"
                : "Create Account & Continue"
              : isAr
                ? "دخول"
                : "Sign In"}
          </Button>
        </form>

        <div className="mt-6 text-center text-xs text-slate-600">
          {mode === "signup" ? (
            <>
              {isAr ? "لديك حساب بالفعل؟ " : "Already have an account? "}
              <Link
                href={nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login"}
                className="font-semibold text-[#123E5C] hover:underline"
              >
                {isAr ? "سجل الدخول" : "Sign in"}
              </Link>
            </>
          ) : (
            <>
              {isAr ? "ليس لديك حساب بعد؟ " : "New to Recall? "}
              <Link href="/signup" className="font-semibold text-[#123E5C] hover:underline">
                {isAr ? "إنشاء حساب تاجر مجاني" : "Create a merchant account"}
              </Link>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
