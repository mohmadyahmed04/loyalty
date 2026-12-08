import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Clock } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { runSubscriptionLifecycleSweepSafe } from "@/lib/webhooks/dispatcher";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function MerchantOwnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const isAr = locale === "ar";
  await runSubscriptionLifecycleSweepSafe();

  const supabase = await createSupabaseServerClient();
  const [entitlements, { data: programs }] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("loyalty_programs")
      .select("id")
      .eq("organization_id", auth.membership.organizationId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const expiringSoon =
    entitlements.operational &&
    entitlements.daysRemaining !== null &&
    entitlements.daysRemaining <= 7 &&
    entitlements.daysRemaining >= 0;

  return (
    <DashboardShell
      locale={locale}
      organizationName={auth.membership.organization.name}
      subscriptionStatus={entitlements.status}
      isPlatformAdmin={auth.profile.platform_role === "PLATFORM_ADMIN"}
      firstProgramId={programs?.[0]?.id ?? null}
    >
      {!entitlements.operational && (
        <div className="mb-6 rounded-2xl border border-[#E4AD45]/45 bg-[#E4AD45]/12 px-4 py-3 text-xs text-[#142431] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#B7791F]" />
            <span>
              {entitlements.organizationSuspended
                ? isAr
                  ? "تم تعليق حساب المتجر. الوصول للبيانات متاح للقراءة فقط."
                  : "Merchant account suspended. Data remains preserved in read-only mode."
                : entitlements.status === "EXPIRED" || entitlements.status === "SUSPENDED"
                  ? isAr
                    ? "اشتراكك انتهى. بيانات عملائك وبطاقاتهم محفوظة، وجدد اشتراكك علشان تكمل استخدام النظام."
                    : "Your subscription has expired or is suspended. Customer data is preserved; renew to resume."
                  : entitlements.status === "PENDING_PAYMENT"
                    ? isAr
                      ? "تم استلام طلب الدفع وبانتظار مراجعة الإدارة. يمكنك تصميم ومعاينة بطاقتك الآن."
                      : "Payment request received and pending admin review. You can design and preview your draft card."
                    : isAr
                      ? "بطاقة الولاء الخاصة بمحلك جاهزة للتصميم. فعّل اشتراكك مقابل 300 جنيه شهريًا علشان تبدأ تسجيل العملاء والزيارات والمكافآت."
                      : "Design your draft loyalty card for free. Activate your Starter subscription (300 EGP/mo) to publish and accept customers."}
            </span>
          </div>
          <Link
            href="/merchant/subscription"
            className="rounded-[10px] bg-[#123E5C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0E314A]"
          >
            {entitlements.status === "EXPIRED" || entitlements.status === "SUSPENDED"
              ? isAr
                ? "جدد اشتراكك"
                : "Renew Subscription"
              : isAr
                ? "فعّل اشتراكك الآن"
                : "Activate Subscription"}
          </Link>
        </div>
      )}

      {expiringSoon && (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              {isAr
                ? `ينتهي اشتراكك خلال ${entitlements.daysRemaining} يوم. الجدّد مبكراً ليُضاف الشهر الجديد على تاريخ انتهائك الحالي.`
                : `Your subscription expires in ${entitlements.daysRemaining} day(s). Early renewal extends directly from your current expiration date.`}
            </span>
          </div>
          <Link
            href="/merchant/subscription"
            className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950"
          >
            {isAr ? "تجديد مبكر" : "Renew Early"}
          </Link>
        </div>
      )}

      {children}
    </DashboardShell>
  );
}
