import Link from "next/link";
import { Lock } from "lucide-react";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { NewCardClient } from "@/components/dashboard/new-card-client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { BusinessCategory } from "@/lib/loyalty/types";

export const dynamic = "force-dynamic";

export default async function MerchantNewCardPage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const isAr = locale === "ar";
  const entitlements = await getMerchantEntitlements(auth);

  if (!entitlements.canCreateProgram) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <Card className="p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            {!entitlements.operational
              ? isAr
                ? "الاشتراك غير نشط"
                : "Active Subscription Required"
              : isAr
                ? "تم بلوغ الحد الأقصى لبرامج الولاء"
                : "Starter Plan Program Limit Reached"}
          </h1>
          <p className="text-xs text-slate-600">
            {!entitlements.operational
              ? isAr
                ? "يرجى تجديد اشتراكك عبر InstaPay لإعادة تفعيل إنشاء أو نشر برامج الولاء."
                : "Your subscription is inactive or expired. Renew via InstaPay to create or publish loyalty programs."
              : isAr
                ? `تتيح لك باقة ${entitlements.planNameAr} إنشاء برنامج ولاء نشط واحد كحد أقصى (${entitlements.activeProgramsCount}/${entitlements.maxLoyaltyPrograms}).`
                : `Your ${entitlements.planName} plan includes up to ${entitlements.maxLoyaltyPrograms} active loyalty program (${entitlements.activeProgramsCount}/${entitlements.maxLoyaltyPrograms} used).`}
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <Button asChild variant="outline">
              <Link href="/merchant/cards">
                {isAr ? "عرض بطاقتي الحالية" : "Back to My Cards"}
              </Link>
            </Button>
            <Button asChild variant="primary">
              <Link href="/merchant/subscription">
                {isAr ? "إدارة الاشتراك" : "Manage Subscription"}
              </Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <NewCardClient
      locale={locale}
      defaultCategory={auth.membership.organization.category as BusinessCategory}
    />
  );
}
