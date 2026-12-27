import Link from "next/link";
import { Lock } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function LockedFeatureCard({
  locale,
  status,
  featureNameAr,
  featureNameEn,
}: {
  locale: AppLocale;
  status: string;
  featureNameAr?: string;
  featureNameEn?: string;
}) {
  const isAr = locale === "ar";
  const isExpiredOrSuspended = status === "EXPIRED" || status === "SUSPENDED" || status === "CANCELLED";

  const title = isAr
    ? isExpiredOrSuspended
      ? "اشتراكك واقف دلوقتي"
      : "فعّل برنامج المكافآت لزباينك"
    : isExpiredOrSuspended
      ? "Your Subscription Is Paused"
      : "Activate Your Rewards Program";

  const description = isAr
    ? isExpiredOrSuspended
      ? "كل زباينك وكروتهم محفوظين — جدّد اشتراكك عشان ترجع تحسب الزيارات وتسلم الهدايا فوراً."
      : "برنامجك جاهز! فعّل اشتراكك بـ 300 جنيه شهرياً عشان تبدأ تستقبل زباينك وتحسب زياراتهم."
    : isExpiredOrSuspended
      ? "All customer cards and balances are preserved. Renew your plan to resume scanning and enrollments."
      : "Your program is ready! Activate Starter (300 EGP/month) to go live and start scanning customer codes.";

  const ctaLabel = isAr
    ? isExpiredOrSuspended
      ? "جدّد اشتراكك"
      : "فعّل اشتراكك دلوقتي"
    : isExpiredOrSuspended
      ? "Renew Subscription"
      : "Activate Subscription";

  return (
    <Card variant="highlight" className="p-8 text-center space-y-4 animate-recall-fade-up">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-white text-[var(--brand-primary)] shadow-[var(--shadow-card)]">
        <Lock className="h-6 w-6" />
      </div>
      {(featureNameAr || featureNameEn) && (
        <p className="text-xs font-semibold text-[var(--warning)]">
          {isAr ? featureNameAr : featureNameEn}
        </p>
      )}
      <div className="space-y-2 max-w-lg mx-auto">
        <h2 className="text-xl font-bold text-[var(--foreground)]">{title}</h2>
        <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">{description}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3 pt-1">
        <Button asChild variant="primary">
          <Link href="/merchant/subscription">{ctaLabel}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/merchant/cards">
            {isAr ? "شوف كارت محلك" : "Preview Your Card"}
          </Link>
        </Button>
      </div>
    </Card>
  );
}
