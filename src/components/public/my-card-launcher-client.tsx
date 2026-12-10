"use client";

import * as React from "react";
import Link from "next/link";
import { CreditCard, KeyRound, ChevronLeft, ChevronRight } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export interface SavedCardRef {
  slug: string;
  orgName: string;
  programName: string;
  cardPath: string;
  updatedAt: string;
}

export const SAVED_CARDS_STORAGE_KEY = "recall_saved_cards_v1";

export function MyCardLauncherClient({ locale }: { locale: AppLocale }) {
  const isAr = locale === "ar";
  const Chevron = isAr ? ChevronLeft : ChevronRight;
  const [cards, setCards] = React.useState<SavedCardRef[]>([]);
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SAVED_CARDS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedCardRef[];
        if (Array.isArray(parsed)) {
          queueMicrotask(() => {
            setCards(
              parsed.filter(
                (c) =>
                  c &&
                  typeof c.cardPath === "string" &&
                  c.cardPath.startsWith("/card/") &&
                  typeof c.orgName === "string",
              ),
            );
          });
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      queueMicrotask(() => setLoaded(true));
    }
  }, []);

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="min-h-dvh bg-[#F8F9FB] px-4 py-10">
      <div className="mx-auto max-w-md space-y-5">
        <div className="text-center space-y-1.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#123E5C] text-white">
            <CreditCard className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-[#142431]">
            {isAr ? "بطاقات الولاء المحفوظة" : "Your Saved Loyalty Cards"}
          </h1>
          <p className="text-xs text-[#8196A5]">
            {isAr
              ? "اختر بطاقة المتجر لفتح رصيدك الحالي أو استرجع بطاقتك بالرمز السري."
              : "Select a merchant card to view your live balance, or recover a card with your PIN."}
          </p>
        </div>

        {!loaded ? (
          <Card className="p-6 text-center text-xs text-slate-500">
            {isAr ? "جارٍ تحميل البطاقات..." : "Loading your cards..."}
          </Card>
        ) : cards.length === 0 ? (
          <Card className="p-6 text-center space-y-4">
            <p className="text-sm text-slate-600">
              {isAr
                ? "لا توجد بطاقات محفوظة على هذا المتصفح حالياً. يمكنك استرجاع بطاقتك باستخدام رقم الهاتف والرمز السري (PIN)."
                : "No saved loyalty cards were found in this browser. Recover your card using your phone and PIN."}
            </p>
            <Button asChild variant="primary" className="w-full">
              <Link href="/card/recover">
                <KeyRound className="h-4 w-4" />
                <span>{isAr ? "استرجاع بطاقتي" : "Recover My Card"}</span>
              </Link>
            </Button>
          </Card>
        ) : (
          <div className="space-y-3">
            {cards.map((c) => (
              <Link key={c.cardPath} href={c.cardPath} className="block">
                <Card className="p-4 hover:border-[#123E5C] transition-colors flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#142431] truncate">{c.orgName}</p>
                    <p className="text-xs text-[#8196A5] truncate">{c.programName}</p>
                  </div>
                  <Chevron className="h-5 w-5 shrink-0 text-[#123E5C]" />
                </Card>
              </Link>
            ))}

            <Button asChild variant="outline" className="w-full">
              <Link href="/card/recover">
                <KeyRound className="h-4 w-4" />
                <span>{isAr ? "استرجاع بطاقة أخرى" : "Recover Another Card"}</span>
              </Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
