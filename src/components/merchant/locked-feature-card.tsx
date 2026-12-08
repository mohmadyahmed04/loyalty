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
      ? "اشتراكك انتهى"
      : "فعّل اشتراكك وابدأ استقبال عملائك"
    : isExpiredOrSuspended
      ? "Subscription Expired or Suspended"
      : "Activate Your Subscription to Unlock Live Operations";

  const description = isAr
    ? isExpiredOrSuspended
      ? "اشتراكك انتهى. بيانات عملائك وبطاقاتهم محفوظة، وجدد اشتراكك علشان تكمل استخدام النظام."
      : "بطاقة الولاء الخاصة بمحلك جاهزة. فعّل اشتراكك مقابل 300 جنيه شهريًا علشان تبدأ تسجيل العملاء والزيارات والمكافآت."
    : isExpiredOrSuspended
      ? "Your subscription has expired. All existing customer cards and balances are preserved. Renew to resume scanning and enrollments."
      : "Your loyalty card draft is ready. Activate your Starter subscription (300 EGP/month) to publish your program and start scanning customers.";

  const ctaLabel = isAr
    ? isExpiredOrSuspended
      ? "جدد اشتراكك"
      : "فعّل اشتراكك الآن"
    : isExpiredOrSuspended
      ? "Renew Subscription"
      : "Activate Subscription";

  return (
    <Card className="p-8 text-center space-y-4 border-[#E2E8F0] bg-white">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#123E5C]/10 text-[#123E5C]">
        <Lock className="h-6 w-6" />
      </div>
      {(featureNameAr || featureNameEn) && (
        <p className="text-xs font-semibold text-[#B7791F]">
          {isAr ? featureNameAr : featureNameEn}
        </p>
      )}
      <div className="space-y-2 max-w-lg mx-auto">
        <h2 className="text-xl font-bold text-[#142431]">{title}</h2>
        <p className="text-sm text-[#64748B] leading-relaxed">{description}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3 pt-1">
        <Button asChild variant="primary">
          <Link href="/merchant/subscription">{ctaLabel}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/merchant/cards">
            {isAr ? "تصميم ومعاينة البطاقة" : "Design & Preview Card"}
          </Link>
        </Button>
      </div>
    </Card>
  );
}
