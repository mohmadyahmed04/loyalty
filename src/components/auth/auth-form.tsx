"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { BRAND_CONFIG, type AppLocale } from "@/config/brand";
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
}: {
  mode: "login" | "signup";
  locale: AppLocale;
  nextPath?: string;
  templateSlug?: string;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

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
        const targetAfterAuth = sanitizeNextPath(
          nextPath,
          templateSlug ? `/onboarding?template=${encodeURIComponent(templateSlug)}` : "/onboarding",
        );

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              preferred_locale: locale,
            },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(targetAfterAuth)}`,
          },
        });

        if (signUpError) {
          setError(signUpError.message);
          return;
        }

        if (data.session) {
          router.push(targetAfterAuth);
          router.refresh();
          return;
        }

        setInfoMessage(
          isAr
            ? "تم إنشاء الحساب بنجاح. يرجى تأكيد بريدك الإلكتروني ثم تسجيل الدخول."
            : "Account created. Please check your email to confirm your address before signing in.",
        );
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (signInError) {
          setError(signInError.message);
          return;
        }

        const target = sanitizeNextPath(nextPath, "/dashboard");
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
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAFAFA] px-4 py-12">
      <Link href="/" className="mb-8 flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
          <Sparkles className="h-5 w-5 text-indigo-300" />
        </div>
        <span className="text-lg font-bold tracking-tight text-slate-900">
          {isAr ? BRAND_CONFIG.productNameAr : BRAND_CONFIG.productName}
        </span>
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
        <p className="mt-1.5 text-sm text-slate-500">
          {mode === "signup"
            ? isAr
              ? "ابدأ بتجربة مجانية ١٤ يوماً وأطلق بطاقتك في دقائق."
              : "Start your 14-day free trial and build your loyalty card."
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

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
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
            <div className="space-y-1.5">
              <Label htmlFor="fullName">{isAr ? "الاسم الكامل" : "Full name"}</Label>
              <Input
                id="fullName"
                type="text"
                required
                minLength={2}
                placeholder={isAr ? "أحمد محمد" : "Alex Morgan"}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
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
                className="font-semibold text-indigo-600 hover:underline"
              >
                {isAr ? "سجل الدخول" : "Sign in"}
              </Link>
            </>
          ) : (
            <>
              {isAr ? "جديد على المنصة؟ " : "New to Loyalty Studio? "}
              <Link
                href={nextPath ? `/signup?next=${encodeURIComponent(nextPath)}` : "/signup"}
                className="font-semibold text-indigo-600 hover:underline"
              >
                {isAr ? "أنشئ حساباً مجانياً" : "Create a free account"}
              </Link>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
