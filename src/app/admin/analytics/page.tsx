import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { Badge, Card } from "@/components/ui/card";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminAnalyticsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const [{ data: stats }, { data: funnel }, { data: recentPayments }, { data: webhooks }] =
    await Promise.all([
      supabase.rpc("admin_get_dashboard_analytics"),
      supabase.rpc("admin_get_conversion_funnel", { p_days: 30 }).then(
        (r) => r,
        () => ({ data: null }),
      ),
      supabase
        .from("payments")
        .select("id, amount, currency, payment_method, paid_at, organization:organizations(name)")
        .order("paid_at", { ascending: false })
        .limit(30),
      supabase
        .from("webhook_events")
        .select("id, event_type, delivery_status, attempts, created_at")
        .order("created_at", { ascending: false })
        .limit(30),
    ]);

  const kpis = [
    { label: isAr ? "الإيراد الشهري المتكرر (MRR)" : "MRR (EGP)", value: `${Number(stats?.monthly_recurring_revenue ?? 0).toLocaleString()} EGP` },
    { label: isAr ? "إجمالي التحصيل الفعلي" : "Collected Revenue", value: `${Number(stats?.actual_collected_revenue ?? 0).toLocaleString()} EGP` },
    { label: isAr ? "تجار جدد (٣٠ يوم)" : "New Merchants (30d)", value: stats?.merchants_last_30d ?? 0 },
    { label: isAr ? "نمو التجار" : "Merchant Growth", value: `${stats?.merchant_growth_rate ?? 0}%` },
    { label: isAr ? "معدل التجديد" : "Renewal Rate", value: `${stats?.subscription_renewal_rate ?? 0}%` },
    { label: isAr ? "معدل التسرب" : "Churn Rate", value: `${stats?.merchant_churn_rate ?? 0}%` },
    { label: isAr ? "البطاقات الصادرة" : "Issued Cards", value: stats?.total_issued_customer_cards ?? 0 },
    { label: isAr ? "الزيارات المؤكدة" : "Confirmed Visits", value: stats?.total_recorded_visits ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "تحليلات المنصة والإيرادات" : "Platform SaaS Analytics"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "تقارير مالية وتشغيلية حقيقية مستخرجة مباشرة من المدفوعات والزيارات."
            : "Financial MRR, growth, renewal, churn, and webhook activity computed live from Postgres."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className="p-5">
            <p className="text-xs font-medium text-slate-500">{k.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{k.value}</p>
          </Card>
        ))}
      </div>

      {/* Conversion Funnel Analytics (last 30 days from real funnel_events + DB) */}
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {isAr ? "تحليلات مسار التحويل (آخر ٣٠ يوماً)" : "Conversion Funnel Analytics (Last 30 Days)"}
          </h2>
          <p className="text-xs text-slate-500">
            {isAr
              ? "مؤشرات حقيقية محسوبة من أحداث الزوار والطلبات والمدفوعات الفعلية."
              : "Computed live from first-party funnel_events and actual transactional records."}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
          {[
            { label: isAr ? "زوار فريدون" : "Unique Visitors", val: funnel?.unique_visitors ?? 0 },
            { label: isAr ? "إكمال التجربة" : "Demo Completion", val: `${funnel?.demo_completion_rate ?? 0}%` },
            { label: isAr ? "إكمال تصميم البطاقة" : "Card Design Rate", val: `${funnel?.card_design_completion_rate ?? 0}%` },
            { label: isAr ? "بدء الدفع" : "Checkout Initiation", val: `${funnel?.checkout_initiation_rate ?? 0}%` },
            { label: isAr ? "رفع الإيصالات" : "Receipt Submission", val: `${funnel?.receipt_submission_rate ?? 0}%` },
            { label: isAr ? "اعتماد الدفع" : "Payment Approval", val: `${funnel?.payment_approval_rate ?? 0}%` },
            { label: isAr ? "تحويل زائر → تاجر" : "Visitor → Paid", val: `${funnel?.visitor_to_paid_merchant_rate ?? 0}%` },
            { label: isAr ? "تفعيل التاجر" : "Merchant Activation", val: `${funnel?.merchant_activation_rate ?? 0}%` },
            { label: isAr ? "نشر أول برنامج" : "Program Published", val: `${funnel?.first_program_publication_rate ?? 0}%` },
            { label: isAr ? "أول عميل مسجّل" : "First Customers", val: funnel?.first_customers_registered ?? 0 },
          ].map((m) => (
            <div key={m.label} className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <p className="text-[11px] text-slate-500">{m.label}</p>
              <p className="mt-1 text-lg font-bold text-slate-900">{m.val}</p>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto pt-2">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "المرحلة" : "Funnel Stage"}</th>
                <th className="px-3 py-2 text-start font-semibold">{isAr ? "العدد" : "Count"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {[
                { stage: isAr ? "١. زوار فريدون" : "1. Unique Visitors", count: funnel?.unique_visitors ?? 0 },
                { stage: isAr ? "٢. بدء المحاكاة" : "2. Demo Started", count: funnel?.demo_started ?? 0 },
                { stage: isAr ? "٣. إكمال تصميم البطاقة" : "3. Card Design Completed", count: funnel?.card_design_completed ?? 0 },
                { stage: isAr ? "٤. تقديم طلب تاجر" : "4. Merchant Applications", count: funnel?.merchant_applications_submitted ?? 0 },
                { stage: isAr ? "٥. رفع إيصال InstaPay" : "5. Receipts Submitted", count: funnel?.receipts_submitted ?? 0 },
                { stage: isAr ? "٦. مدفوعات معتمدة" : "6. Payments Approved", count: funnel?.payments_approved ?? 0 },
                { stage: isAr ? "٧. تجار مفعّلون" : "7. Merchants Activated", count: funnel?.merchants_activated ?? 0 },
                { stage: isAr ? "٨. برامج منشورة" : "8. Programs Published", count: funnel?.programs_published ?? 0 },
              ].map((row) => (
                <tr key={row.stage}>
                  <td className="px-3 py-2 font-medium text-slate-800">{row.stage}</td>
                  <td className="px-3 py-2 font-bold text-slate-900">{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            {isAr ? "أحدث الإيرادات المؤكدة" : "Recent Verified Payments"}
          </h2>
          {!recentPayments || recentPayments.length === 0 ? (
            <p className="text-xs text-slate-500">{isAr ? "لا توجد مدفوعات بعد." : "No verified payments yet."}</p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {recentPayments.map((p) => {
                const orgObj = Array.isArray(p.organization) ? p.organization[0] : p.organization;
                return (
                  <div key={p.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{orgObj?.name || "Merchant"}</p>
                      <p className="text-slate-400">{formatDateTime(p.paid_at, locale)}</p>
                    </div>
                    <Badge variant="success">
                      {Number(p.amount)} {p.currency}
                    </Badge>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            {isAr ? "أحدث أحداث الأتمتة (Webhooks)" : "Outbound Webhook Events"}
          </h2>
          {!webhooks || webhooks.length === 0 ? (
            <p className="text-xs text-slate-500">{isAr ? "لا توجد أحداث بعد." : "No webhook events emitted yet."}</p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {webhooks.map((w) => (
                <div key={w.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-mono font-semibold text-slate-900">{w.event_type}</p>
                    <p className="text-slate-400">{formatDateTime(w.created_at, locale)}</p>
                  </div>
                  <Badge variant={w.delivery_status === "SENT" ? "success" : "neutral"}>
                    {w.delivery_status} ({w.attempts})
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
