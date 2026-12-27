"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, ShieldCheck, Smartphone } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export function CardRecoveryClient({
  locale,
  initialSlug,
  programs,
}: {
  locale: AppLocale;
  initialSlug: string;
  programs: Array<{ slug: string; name: string; businessName: string }>;
}) {
  const router = useRouter();
  const isAr = locale === "ar";

  const [slug, setSlug] = React.useState(initialSlug || programs[0]?.slug || "");
  const [phone, setPhone] = React.useState("");
  const [method, setMethod] = React.useState<"pin" | "code">("pin");
  const [pin, setPin] = React.useState("");
  const [recoveryCode, setRecoveryCode] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!slug.trim()) {
      setError(isAr ? "يرجى اختيار أو إدخال رمز البرنامج." : "Select or enter the program slug.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/public/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: slug.trim(),
          phone: phone.trim(),
          pin: method === "pin" ? pin.trim() : undefined,
          recoveryCode: method === "code" ? recoveryCode.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.cardToken) {
        setError(
          data.error ||
            (isAr
              ? "تعذر استرجاع البطاقة. تأكد من البيانات أو راجع الكاشير."
              : "Could not recover card. Verify your details or ask staff in-store."),
        );
        return;
      }

      try {
        localStorage.setItem(
          `recall_card_ref:${slug.trim().toLowerCase()}`,
          JSON.stringify({ cardUrl: data.cardUrl, savedAt: new Date().toISOString() }),
        );
      } catch {
        // Ignore storage errors
      }

      router.push(data.cardUrl || `/card/${data.cardToken}`);
    } catch {
      setError(isAr ? "حدث خطأ في الاتصال. حاول مرة أخرى." : "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="p-6 space-y-5">
      <div className="space-y-1">
        <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#6555DC]/10 text-[#6555DC] mb-2">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <h1 className="text-xl font-bold text-[#171D2B]">
          {isAr ? "افتح كارتك تاني" : "Recover Your Rewards Card"}
        </h1>
        <p className="text-xs text-[#5C6378]">
          {isAr
            ? "عشان نحافظ على أمان كارتك، افتحه برقم موبايلك مع الرقم السري أو بكود سريع من الكاشير."
            : "For your privacy, cards cannot be opened with a phone number alone. Verify with your PIN or a one-time staff recovery code."}
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="recover-slug">{isAr ? "المتجر / رمز البرنامج" : "Store / Program"}</Label>
          {programs.length > 0 ? (
            <select
              id="recover-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-slate-900"
            >
              {programs.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.businessName} — {p.name}
                </option>
              ))}
            </select>
          ) : (
            <Input
              id="recover-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="program-slug"
              dir="ltr"
              required
            />
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="recover-phone">{isAr ? "رقم الموبايل المسجل" : "Registered Phone"}</Label>
          <Input
            id="recover-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) =>
              setPhone(
                e.target.value
                  .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
                  .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0)),
              )
            }
            placeholder="01012345678"
            dir="ltr"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMethod("pin")}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
              method === "pin"
                ? "border-[#6555DC] bg-[#6555DC] text-white"
                : "border-[#E5E7EF] bg-white text-[#171D2B] hover:bg-[#F7F7FA]"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{isAr ? "الرقم السري (PIN)" : "Personal PIN"}</span>
          </button>
          <button
            type="button"
            onClick={() => setMethod("code")}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
              method === "code"
                ? "border-[#6555DC] bg-[#6555DC] text-white"
                : "border-[#E5E7EF] bg-white text-[#171D2B] hover:bg-[#F7F7FA]"
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>{isAr ? "كود من الكاشير" : "Staff Recovery Code"}</span>
          </button>
        </div>

        {method === "pin" ? (
          <div className="space-y-1.5">
            <Label htmlFor="recover-pin">
              {isAr ? "الرمز السري (٤ إلى ٦ أرقام)" : "4–6 Digit PIN"}
            </Label>
            <Input
              id="recover-pin"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) =>
                setPin(
                  e.target.value
                    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
                    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
                    .replace(/\D/g, "")
                    .slice(0, 6),
                )
              }
              placeholder="••••"
              dir="ltr"
              required
            />
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="recover-code">
              {isAr ? "رمز الاسترجاع من الكاشير (صالح ١٥ دقيقة)" : "Staff Recovery Code (15 min TTL)"}
            </Label>
            <Input
              id="recover-code"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
              placeholder="ABCD-1234"
              dir="ltr"
              required
            />
          </div>
        )}

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{isAr ? "فتح بطاقتي الآن" : "Recover My Card"}</span>
        </Button>
      </form>

      {slug && (
        <div className="border-t border-zinc-100 pt-3 text-center">
          <Link
            href={`/join/${encodeURIComponent(slug)}`}
            className="text-xs font-semibold text-[#123E5C] hover:underline"
          >
            {isAr ? "العودة إلى صفحة البرنامج" : "Back to program page"}
          </Link>
        </div>
      )}
    </Card>
  );
}
