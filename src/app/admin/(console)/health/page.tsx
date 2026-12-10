import { CheckCircle2, Clock, HeartPulse, RefreshCw, ShieldAlert } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLocale } from "@/lib/i18n/server";
import { evaluateAllMerchantsHealthServer } from "@/lib/retention/health-server";
import { refreshMerchantHealthAction } from "@/actions/admin-retention";
import { formatDateTime } from "@/lib/utils";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function AdminMerchantHealthPage() {
  const [auth, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";
  const admin = createSupabaseAdminClient();

  const [{ evaluatedAt, rows, openTasksCount }, { data: openTasks }] = await Promise.all([
    evaluateAllMerchantsHealthServer(auth.user.id),
    admin
      .from("customer_success_tasks")
      .select("id, organization_id, trigger_rule, priority, status, recommended_intervention, due_at, organization:organizations(name)")
      .in("status", ["OPEN", "IN_PROGRESS"])
      .order("created_at", { ascending: false })
      .limit(50)
      .then((r) => r, () => ({ data: [] })),
  ]);

  const atRiskCount = rows.filter((r) => r.evaluation.riskLevel === "AT_RISK").length;
  const attentionCount = rows.filter((r) => r.evaluation.riskLevel === "NEEDS_ATTENTION").length;
  const healthyCount = rows.filter((r) => r.evaluation.riskLevel === "HEALTHY").length;
  const insufficientCount = rows.filter((r) => r.evaluation.riskLevel === "INSUFFICIENT_DATA").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "صحة التجار والإنذار المبكر للتسرب" : "Merchant Health Score & Early Churn Radar"}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isAr
              ? `آخر تقييم: ${formatDateTime(evaluatedAt, locale)} • يُحدَّث عند الفتح أو التحديث اليدوي (بدون عمال خلفية خارجيين).`
              : `Last evaluated: ${formatDateTime(evaluatedAt, locale)} • Computed on-demand server-side (no continuous background worker).`}
          </p>
        </div>

        <form action={async () => {
          "use server";
          await refreshMerchantHealthAction();
        }}>
          <Button type="submit" size="sm" variant="primary">
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{isAr ? "إعادة حساب الدرجات" : "Recalculate Now"}</span>
          </Button>
        </form>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <Card className="p-4 border-rose-200 bg-rose-50/50">
          <p className="text-xs text-rose-700 font-medium">{isAr ? "معرض للخطر (<50)" : "At Risk (<50)"}</p>
          <p className="mt-1 text-2xl font-bold text-rose-900 tabular-nums">{atRiskCount}</p>
        </Card>
        <Card className="p-4 border-amber-200 bg-amber-50/50">
          <p className="text-xs text-amber-700 font-medium">{isAr ? "يحتاج متابعة (50-79)" : "Needs Attention"}</p>
          <p className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">{attentionCount}</p>
        </Card>
        <Card className="p-4 border-emerald-200 bg-emerald-50/50">
          <p className="text-xs text-emerald-700 font-medium">{isAr ? "سليم (80-100)" : "Healthy (80-100)"}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-900 tabular-nums">{healthyCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500 font-medium">{isAr ? "بيانات غير كافية" : "Insufficient Data"}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{insufficientCount}</p>
        </Card>
        <Card className="p-4 border-[#123E5C]/20 bg-[#123E5C]/5">
          <p className="text-xs text-[#123E5C] font-medium">{isAr ? "مهام النجاح المفتوحة" : "Open CS Tasks"}</p>
          <p className="mt-1 text-2xl font-bold text-[#142431] tabular-nums">{openTasksCount}</p>
        </Card>
      </div>

      {/* Risk List with Explainable 6-Component Breakdown */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HeartPulse className="h-4 w-4 text-[#123E5C]" />
            <h2 className="text-base font-bold text-slate-900">
              {isAr ? "قائمة مخاطر التجار (نموذج v1.0.0 التجريبي)" : "Merchant Risk List (Experimental Model v1.0.0)"}
            </h2>
          </div>
          <Badge variant="neutral">
            {isAr ? "أولوية داخلية فقط — لا توقف الاشتراك" : "Internal Priority Only"}
          </Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "المتجر" : "Merchant"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "الدرجة" : "Score"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "التصنيف والثقة" : "Risk & Confidence"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "تفصيل النقاط (100)" : "Breakdown (15/15/20/25/10/15)"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "التنبيهات" : "Warnings"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {rows.map((r) => {
                const ev = r.evaluation;
                const b = ev.breakdown;
                return (
                  <tr key={r.organizationId}>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-slate-900">{r.organizationName}</p>
                      <p className="text-[11px] text-slate-500">
                        {r.category} • {r.subscriptionStatus}
                      </p>
                    </td>
                    <td className="px-3 py-3 font-bold text-base tabular-nums text-slate-900">
                      {ev.healthScore}
                    </td>
                    <td className="px-3 py-3 space-y-1">
                      <Badge
                        variant={
                          ev.riskLevel === "AT_RISK"
                            ? "danger"
                            : ev.riskLevel === "NEEDS_ATTENTION"
                              ? "warning"
                              : ev.riskLevel === "HEALTHY"
                                ? "success"
                                : "neutral"
                        }
                      >
                        {ev.riskLevel}
                      </Badge>
                      <p className="text-[10px] text-slate-500">Conf: {ev.confidenceLevel}</p>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-700">
                      {b.programPublishedScore}/{b.firstCustomerScore}/{b.operationalUsageScore}/
                      {b.returningActivityScore}/{b.engagementScore}/{b.feedbackSupportScore}
                    </td>
                    <td className="px-3 py-3">
                      {ev.warnings.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> OK
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {ev.warnings.map((w) => (
                            <Badge key={w.rule} variant={w.priority === "URGENT" ? "danger" : "warning"}>
                              {w.rule}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Open CS Tasks */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[#B7791F]" />
          <h2 className="text-base font-bold text-slate-900">
            {isAr ? "مهام نجاح العملاء المفتوحة" : "Open Customer Success Tasks"}
          </h2>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {(openTasks || []).map((t) => {
            const orgRel = Array.isArray(t.organization) ? t.organization[0] : t.organization;
            return (
              <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Badge variant={t.priority === "URGENT" ? "danger" : "warning"}>
                      {t.priority}
                    </Badge>
                    <span className="font-bold text-slate-900">
                      {orgRel?.name ?? t.organization_id}
                    </span>
                    <span className="font-mono text-slate-500">{t.trigger_rule}</span>
                  </div>
                  <p className="text-slate-600">{t.recommended_intervention}</p>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  <span>{t.status}</span>
                </div>
              </div>
            );
          })}
          {(!openTasks || openTasks.length === 0) && (
            <p className="py-4 text-center text-slate-500">
              {isAr ? "لا توجد مهام مفتوحة حالياً." : "No open Customer Success tasks."}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
