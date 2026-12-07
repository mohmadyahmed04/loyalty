"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Sparkles } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export function MerchantInviteClient({
  locale,
  token,
  email,
  ownerName,
  businessName,
  planName,
  planNameAr,
}: {
  locale: AppLocale;
  token: string;
  email: string;
  ownerName: string;
  businessName: string;
  planName: string;
  planNameAr: string;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [fullName, setFullName] = React.useState(ownerName);
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/public/merchant-invite/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          fullName,
          password,
          preferredLanguage: locale,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(
          data.error ||
            (isAr ? "تعذر تفعيل الحساب." : "Failed to complete invitation."),
        );
        return;
      }

      router.push(data.redirectUrl || "/merchant/onboarding");
      router.refresh();
    } catch {
      setError(isAr ? "حدث خطأ أثناء الاتصال بالخادم." : "Network error.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] px-4 py-12">
      <Card className="w-full max-w-md p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Sparkles className="h-4 w-4 text-indigo-300" />
          </div>
          <Badge variant="success">
            <CheckCircle2 className="h-3 w-3 me-1" />
            {isAr ? "تم تأكيد الدفع" : "Payment Verified"}
          </Badge>
        </div>

        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isAr ? `تفعيل حساب ${businessName}` : `Activate ${businessName}`}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {isAr ? planNameAr : planName} • <span dir="ltr" className="font-mono">{email}</span>
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>{isAr ? "البريد المعتمد (مقفل)" : "Approved Email"}</Label>
            <Input value={email} disabled dir="ltr" className="bg-zinc-50 font-mono text-xs" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fullName">{isAr ? "الاسم الكامل" : "Full Name"}</Label>
            <Input
              id="fullName"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">
              {isAr ? "كلمة المرور لحساب المتجر" : "Set Account Password"}
            </Label>
            <Input
              id="password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isAr ? "إنشاء وتفعيل حساب التاجر" : "Create & Activate Merchant Portal"}</span>
          </Button>
        </form>
      </Card>
    </div>
  );
}
