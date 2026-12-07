import Link from "next/link";
import { AlertTriangle, FileCheck2 } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { runSubscriptionLifecycleSweepSafe } from "@/lib/webhooks/dispatcher";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";
  await runSubscriptionLifecycleSweepSafe();

  const supabase = await createSupabaseServerClient();
  const { data: stats } = await supabase.rpc("admin_get_dashboard_analytics");

  const items = [
    {
      label: isAr ? "إجمالي التجار المسجلين" : "Registered Merchants",
      value: stats?.total_registered_merchants ?? 0,
    },
    {
      label: isAr ? "طلبات تسجيل معلقة" : "Pending Applications",
      value: stats?.pending_merchant_applications ?? 0,
    },
    {
      label: isAr ? "الاشتراكات النشطة" : "Active Subscriptions",
      value: stats?.active_subscriptions ?? 0,
    },
    {
      label: isAr ? "الاشتراكات المنتهية" : "Expired Subscriptions",
      value: stats?.expired_subscriptions ?? 0,
    },
    {
      label: isAr ? "التجار الموقوفون" : "Suspended Merchants",
      value: stats?.suspended_merchants ?? 0,
    },
    {
      label: isAr ? "إجمالي برامج الولاء" : "Total Loyalty Programs",
      value: stats?.total_loyalty_programs ?? 0,
    },
    {
      label: isAr ? "البطاقات المُصدرة" : "Total Issued Cards",
      value: stats?.total_issued_customer_cards ?? 0,
    },
    {
      label: isAr ? "إجمالي العملاء" : "Total Customers",
      value: stats?.total_customers ?? 0,
    },
    {
      label: isAr ? "الزيارات المسجلة" : "Total Recorded Visits",
      value: stats?.total_recorded_visits ?? 0,
    },
    {
      label: isAr ? "المكافآت المستبدلة" : "Total Redeemed Rewards",
      value: stats?.total_redeemed_rewards ?? 0,
    },
    {
      label: isAr ? "الإيراد الشهري المتكرر (MRR)" : "Monthly Recurring Revenue",
      value: `${Number(stats?.monthly_recurring_revenue ?? 0).toLocaleString()} EGP`,
    },
    {
      label: isAr ? "إجمالي الإيرادات المحصلة" : "Actual Collected Revenue",
      value: `${Number(stats?.actual_collected_revenue ?? 0).toLocaleString()} EGP`,
    },
    {
      label: isAr ? "نمو التجار (٣٠ يوماً)" : "Merchant Growth (30d)",
      value: `${stats?.merchant_growth_rate ?? 0}%`,
    },
    {
      label: isAr ? "معدل تجديد الاشتراكات" : "Subscription Renewal Rate",
      value: `${stats?.subscription_renewal_rate ?? 0}%`,
    },
    {
      label: isAr ? "معدل تسرب التجار (Churn)" : "Merchant Churn Rate",
      value: `${stats?.merchant_churn_rate ?? 0}%`,
    },
  ];

  const pendingPayments = Number(stats?.pending_payment_requests ?? 0);
  const legacyReview = Number(stats?.pending_migration_reviews ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "لوحة تحكم مدير المنصة" : "Platform SaaS Executive Overview"}
          </h1>
          <p className="text-sm text-slate-500">
            {isAr
              ? "مؤشرات الإيرادات والاشتراكات والتشغيل محسوبة مباشرة من قاعدة البيانات بدون بيانات وهمية."
              : "All 15 revenue, subscription, and loyalty metrics computed live from verified PostgreSQL records."}
          </p>
        </div>

        <Badge variant="indigo">
          {isAr ? "وصول إداري مُدقق" : "Audited Admin Access"}
        </Badge>
      </div>

      {pendingPayments > 0 && (
        <Card className="p-4 border-indigo-200 bg-indigo-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium text-indigo-950">
            <FileCheck2 className="h-4 w-4 text-indigo-600" />
            <span>
              {isAr
                ? `يوجد ${pendingPayments} طلب دفع عبر InstaPay بانتظار المراجعة والتحقق اليدوي.`
                : `${pendingPayments} InstaPay payment submission(s) waiting for manual bank reference verification.`}
            </span>
          </div>
          <Button asChild size="sm" variant="primary">
            <Link href="/admin/payments">
              {isAr ? "مراجعة المدفوعات" : "Review Payments Queue"}
            </Link>
          </Button>
        </Card>
      )}

      {legacyReview > 0 && (
        <Card className="p-4 border-amber-200 bg-amber-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium text-amber-950">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>
              {isAr
                ? `يوجد ${legacyReview} حساب تاجر سابق غير مدفوع يتطلب مراجعة الترحيل.`
                : `${legacyReview} pre-upgrade merchant account(s) flagged for legacy migration review.`}
            </span>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/merchants">
              {isAr ? "مراجعة الحسابات السابقة" : "Review Legacy Accounts"}
            </Link>
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {items.map((item) => (
          <Card key={item.label} className="p-5">
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{item.value}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
