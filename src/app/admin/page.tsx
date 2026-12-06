import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const { data: stats } = await supabase.rpc("admin_get_platform_stats");

  const items = [
    { label: isAr ? "إجمالي المتاجر" : "Total Organizations", value: stats?.total_organizations ?? 0 },
    { label: isAr ? "المتاجر النشطة" : "Active Organizations", value: stats?.active_organizations ?? 0 },
    { label: isAr ? "البرامج المنشورة" : "Published Programs", value: stats?.published_programs ?? 0 },
    { label: isAr ? "إجمالي العملاء" : "Total Customers", value: stats?.total_customers ?? 0 },
    { label: isAr ? "إجمالي الزيارات" : "Total Visits Recorded", value: stats?.total_visits ?? 0 },
    { label: isAr ? "المكافآت المكتسبة" : "Rewards Earned", value: stats?.rewards_earned ?? 0 },
    { label: isAr ? "المكافآت المستبدلة" : "Rewards Redeemed", value: stats?.rewards_redeemed ?? 0 },
    { label: isAr ? "الاشتراكات النشطة" : "Active Paid Plans", value: stats?.active_subscriptions ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "إحصائيات المنصة (مُدققة)" : "Audited Platform Statistics"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "بيانات إجمالية خالية من البيانات الشخصية مع تسجيل تدقيق لكل وصول إداري."
            : "Aggregate non-PII platform counters fetched via audited administrative RPC."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
