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
        <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>
              {entitlements.organizationSuspended
                ? isAr
                  ? "تم تعليق حساب المتجر. الوصول للبيانات متاح للقراءة فقط."
                  : "Merchant account suspended. Data remains preserved in read-only mode."
                : isAr
                  ? "انتهى الاشتراك أو لم يتم تفعيله. يمكنك استعراض البيانات أو تجديد الاشتراك الآن."
                  : "Subscription inactive or expired. Read-only mode active; renewals restore visit scanning & enrollments."}
            </span>
          </div>
          <Link
            href="/merchant/subscription"
            className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
          >
            {isAr ? "تجديد الاشتراك" : "Renew Subscription"}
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
