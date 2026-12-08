"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import type { AppLocale } from "@/config/brand";
import { RecallLogo } from "@/components/brand/recall-logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export function AdminLoginClient({ locale }: { locale: AppLocale }) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const envConfigured = getSupabasePublicEnv().isConfigured;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!envConfigured) {
      setError(
        isAr
          ? "إعدادات Supabase غير مكتملة."
          : "Supabase public environment variables are not configured.",
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInErr) {
        setError(signInErr.message);
        return;
      }

      const verifyRes = await fetch("/api/admin/verify-session", { method: "POST" });
      const verifyBody = (await verifyRes.json()) as { ok: boolean; error?: string };

      if (!verifyRes.ok || !verifyBody.ok) {
        setError(
          verifyBody.error ||
            (isAr
              ? "هذا الحساب لا يملك صلاحية Super Admin."
              : "Unauthorized: Super Admin access required."),
        );
        return;
      }

      router.push("/admin");
      router.refresh();
    } catch {
      setError(isAr ? "حدث خطأ أثناء تسجيل الدخول." : "Unexpected sign-in error.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#142431] px-4 py-12">
      <Link href="/" className="mb-8 flex items-center">
        <RecallLogo variant="horizontal" theme="dark" size="lg" />
      </Link>

      <Card className="w-full max-w-md p-6 sm:p-8 border-[#123E5C]">
        <div className="flex items-center gap-2 mb-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#123E5C]/10 px-2.5 py-0.5 text-xs font-semibold text-[#123E5C]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#E4AD45]" />
            <span>SUPER_ADMIN</span>
          </span>
        </div>

        <h1 className="text-xl font-bold text-[#142431]">
          {isAr ? "دخول إدارة المنصة" : "Super Admin Console Sign In"}
        </h1>
        <p className="mt-1 text-xs text-[#64748B]">
          {isAr
            ? "دخول مخصص لمالك المنصة لمراجعة مدفوعات InstaPay وإدارة اشتراكات المتاجر."
            : "Restricted to authorized platform administrators."}
        </p>

        {error && (
          <div className="mt-4 rounded-[10px] border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-[#DC3545]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="admin-email">{isAr ? "البريد الإلكتروني" : "Admin Email"}</Label>
            <Input
              id="admin-email"
              type="email"
              required
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mohmadyahmed04@gmail.com"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-password">{isAr ? "كلمة المرور" : "Password"}</Label>
            <Input
              id="admin-password"
              type="password"
              required
              dir="ltr"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isAr ? "تسجيل دخول الإدارة" : "Sign in to Super Admin"}</span>
          </Button>
        </form>
      </Card>
    </div>
  );
}
