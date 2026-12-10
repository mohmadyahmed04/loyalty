import Link from "next/link";
import { AlertTriangle, Clock, Sparkles, TrendingUp } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { formatMilestoneLabel, type ActivationMilestoneKey } from "@/lib/activation/milestones";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

interface ActivationStageRow {
  step: number;
  milestone_key: ActivationMilestoneKey;
  merchant_count: number;
  conversion_pct: number;
}

interface StuckMerchantRow {
  organization_id: string;
  organization_name: string;
  category: string;
  phone_e164: string | null;
  subscription_status: string;
  milestones_completed: number;
  days_since_last_progress: number;
  stuck_stage: string;
  recommended_intervention: string;
}

export default async function AdminActivationPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const { data: funnel } = await supabase
    .rpc("admin_get_activation_funnel")
    .then(
      (r) => r,
      () => ({ data: null }),
    );

  const stages = (funnel?.stages as ActivationStageRow[] | undefined) ?? [];
  const timings = (funnel?.timings as {
    avg_minutes_to_publish_from_activation?: number;
    avg_hours_to_first_customer_from_publish?: number;
    avg_hours_to_first_visit_from_customer?: number;
  } | undefined) ?? {};
  const stuckMerchants = (funnel?.stuck_merchants as StuckMerchantRow[] | undefined) ?? [];
  const totalMerchants = Number(funnel?.total_production_merchants ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "محرك تفعيل التجار والقيمة الأولى" : "Merchant Activation & First-Value Funnel"}
          </h1>
          <p className="text-sm text-slate-500">
            {isAr
              ? "تحليل ١٢ مرحلة للتفعيل (باستثناء الحسابات التجريبية) ورصد المتاجر المتعثرة."
              : "12-stage backend-verified activation funnel (excluding test accounts) and stuck-merchant interventions."}
          </p>
        </div>

        <Badge variant="indigo">
          {isAr ? `${totalMerchants} متجر إنتاجي` : `${totalMerchants} Production Merchants`}
        </Badge>
      </div>

      {/* Time-Between-Milestones vs Internal Targets */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">
              {isAr ? "متوسط وقت النشر بعد التفعيل" : "Avg. Publish Time (Post-Activation)"}
            </p>
            <Clock className="h-4 w-4 text-[#123E5C]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#142431]">
            {timings.avg_minutes_to_publish_from_activation ?? 0} {isAr ? "دقيقة" : "min"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {isAr ? "الهدف الداخلي: ≤ ٥ دقائق" : "Internal target: ≤ 5 min"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">
              {isAr ? "متوسط وقت تسجيل أول عميل" : "Avg. Time to 1st Customer"}
            </p>
            <Sparkles className="h-4 w-4 text-[#E4AD45]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#142431]">
            {timings.avg_hours_to_first_customer_from_publish ?? 0} {isAr ? "ساعة" : "hrs"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {isAr ? "الهدف الداخلي: ≤ ٢٤ ساعة من النشر" : "Internal target: ≤ 24h from publish"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">
              {isAr ? "متوسط وقت أول زيارة مؤكدة" : "Avg. Time to 1st Valid Visit"}
            </p>
            <TrendingUp className="h-4 w-4 text-[#16805D]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#142431]">
            {timings.avg_hours_to_first_visit_from_customer ?? 0} {isAr ? "ساعة" : "hrs"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {isAr ? "بعد تسجيل أول عميل" : "After first customer registration"}
          </p>
        </Card>
      </div>

      {/* 12-Stage Funnel Table */}
      <Card className="p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900">
          {isAr ? "مسار التفعيل الكامل (١٢ معلم)" : "12-Milestone Activation Funnel"}
        </h2>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">#</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "المعلم" : "Milestone"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "عدد المتاجر" : "Merchants"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "نسبة الإنجاز" : "Conversion"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {stages.map((s) => (
                <tr key={s.milestone_key}>
                  <td className="px-3 py-2 font-mono text-slate-500">{s.step}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900">
                    {formatMilestoneLabel(s.milestone_key, locale)}
                  </td>
                  <td className="px-3 py-2 font-bold text-slate-900">{s.merchant_count}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-24 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#123E5C]"
                          style={{ width: `${Math.min(100, s.conversion_pct)}%` }}
                        />
                      </div>
                      <span className="font-medium text-slate-700">{s.conversion_pct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
              {stages.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                    {isAr
                      ? "تُعرض البيانات بعد تطبيق الترحيل 0012 وتوافر بيانات المتاجر."
                      : "Apply migration 0012 to populate backend-verified activation funnel metrics."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Stuck Merchants Radar */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#B7791F]" />
            <h2 className="text-base font-bold text-slate-900">
              {isAr ? "متاجر متعثرة في التفعيل" : "Stuck Merchants & Recommended Interventions"}
            </h2>
          </div>
          <Badge variant={stuckMerchants.length > 0 ? "warning" : "success"}>
            {stuckMerchants.length}
          </Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "المتجر" : "Merchant"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "مرحلة التوقف" : "Stuck Stage"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "أيام التوقف" : "Days Stuck"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "التدخل الموصى به" : "Recommended Intervention"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "إجراء" : "Action"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {stuckMerchants.map((m) => (
                <tr key={m.organization_id}>
                  <td className="px-3 py-2.5">
                    <p className="font-semibold text-slate-900">{m.organization_name}</p>
                    <p className="text-[11px] text-slate-500">
                      {m.category} • {m.milestones_completed}/12 • {m.subscription_status}
                    </p>
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge variant="warning">{m.stuck_stage}</Badge>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-800">
                    {m.days_since_last_progress}d
                  </td>
                  <td className="px-3 py-2.5 text-slate-700 max-w-md">
                    {m.recommended_intervention}
                  </td>
                  <td className="px-3 py-2.5">
                    <Button asChild size="sm" variant="outline">
                      <Link href="/admin/merchants">
                        {isAr ? "عرض المتجر" : "Inspect"}
                      </Link>
                    </Button>
                  </td>
                </tr>
              ))}
              {stuckMerchants.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                    {isAr
                      ? "لا توجد متاجر متعثرة لأكثر من ٢٤ ساعة حالياً."
                      : "No merchants stuck for more than 24 hours."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
