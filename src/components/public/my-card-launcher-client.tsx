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
    <div dir={isAr ? "rtl" : "ltr"} className="min-h-dvh bg-[#F7F7FA] px-4 py-10">
      <div className="mx-auto max-w-md space-y-5">
        <div className="text-center space-y-1.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#6555DC] text-white">
            <CreditCard className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-[#171D2B]">
            {isAr ? "كل كروتك في مكان واحد." : "All Your Cards in One Place"}
          </h1>
          <p className="text-xs text-[#5C6378]">
            {isAr
              ? "اختار كارتك عشان تشوف زياراتك وفاضلك كام على هديتك."
              : "Pick a card to check your progress and rewards, or recover a card with your PIN."}
          </p>
        </div>

        {!loaded ? (
          <Card className="p-6 text-center text-xs text-[#5C6378]">
            {isAr ? "ثواني وهنجهزلك كروتك..." : "Getting your cards ready..."}
          </Card>
        ) : cards.length === 0 ? (
          <Card className="p-6 text-center space-y-4">
            <p className="text-sm text-[#5C6378]">
              {isAr
                ? "لسه مفيش كروت محفوظة هنا. لو عندك كارت قبل كده، تقدر تفتحه برقم موبايلك والرقم السري."
                : "No saved cards found on this browser yet. Recover your card using your phone and PIN."}
            </p>
            <Button asChild variant="primary" className="w-full">
              <Link href="/card/recover">
                <KeyRound className="h-4 w-4" />
                <span>{isAr ? "افتح كارتك" : "Recover My Card"}</span>
              </Link>
            </Button>
          </Card>
        ) : (
          <div className="space-y-3">
            {cards.map((c) => (
              <Link key={c.cardPath} href={c.cardPath} className="block">
                <Card className="p-4 hover:border-[#6555DC] transition-colors flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#171D2B] truncate">{c.orgName}</p>
                    <p className="text-xs text-[#5C6378] truncate">{c.programName}</p>
                  </div>
                  <Chevron className="h-5 w-5 shrink-0 text-[#6555DC]" />
                </Card>
              </Link>
            ))}

            <Button asChild variant="outline" className="w-full">
              <Link href="/card/recover">
                <KeyRound className="h-4 w-4" />
                <span>{isAr ? "افتح كارت تاني" : "Recover Another Card"}</span>
              </Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
