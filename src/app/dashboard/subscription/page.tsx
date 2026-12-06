import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSubscriptionActiveOrTrial, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { BRAND_CONFIG } from "@/config/brand";
import { Badge, Card } from "@/components/ui/card";
import { formatShortDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardSubscriptionPage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("organization_id", auth.membership.organizationId)
    .maybeSingle();

  const operational = isSubscriptionActiveOrTrial(sub);
  const currentPlan =
    BRAND_CONFIG.plans.find((p) => p.code === sub?.plan_code) ?? BRAND_CONFIG.plans[0];

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "الاشتراك والباقة" : "Subscription & Plan"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "تفاصيل الفترة التجريبية وحالة التفعيل."
            : "View your 14-day trial window, active plan, and billing status."}
        </p>
      </div>

      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {isAr ? "الباقة الحالية" : "Current Plan"}
            </p>
            <h2 className="text-xl font-bold text-slate-900">
              {isAr ? currentPlan.nameAr : currentPlan.name}
            </h2>
          </div>

          <Badge
            variant={
              sub?.status === "ACTIVE"
                ? "success"
                : sub?.status === "TRIAL" && operational
                  ? "indigo"
                  : "danger"
            }
          >
            {sub?.status || "UNKNOWN"}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-zinc-100 pt-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">{isAr ? "نهاية التجربة" : "Trial Ends"}</p>
            <p className="mt-1 font-medium">{formatShortDate(sub?.trial_ends_at, locale)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">
              {isAr ? "نهاية الفترة المدفوعة" : "Active Period Ends"}
            </p>
            <p className="mt-1 font-medium">
              {formatShortDate(sub?.current_period_ends_at, locale)}
            </p>
          </div>
        </div>

        {!operational && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
            {isAr
              ? "انتهت صلاحية الاشتراك أو تم إيقافه. تسجيل العملاء الجدد وإضافة الأختام متوقف مؤقتاً، مع الاحتفاظ بأرصدة العملاء ومكافآتهم المكتسبة وإمكانية قراءة بطاقاتهم."
              : "Your trial or subscription is no longer active. New customer enrollment and ordinary stamp earning are paused, while existing customer cards and earned rewards remain readable."}
          </div>
        )}

        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-slate-600 space-y-1">
          <p className="font-semibold text-slate-900">
            {isAr ? "تفعيل الاشتراك اليدوي (V1)" : "Manual Subscription Activation (V1)"}
          </p>
          <p>
            {isAr
              ? `لتفعيل الباقة المدفوعة أو تجديدها، تواصل مع فريق الدعم عبر ${BRAND_CONFIG.supportEmail}. البنية جاهزة للتكامل المستقبلي مع Paymob و InstaPay.`
              : `To activate or renew a paid plan in V1, contact ${BRAND_CONFIG.supportEmail} for platform admin activation. Architecture is pre-structured for Paymob and InstaPay billing adapters.`}
          </p>
        </div>
      </Card>
    </div>
  );
}
