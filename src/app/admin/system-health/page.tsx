import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { Badge, Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminSystemHealthPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";
  const admin = createSupabaseAdminClient();

  let dbHealthy = false;
  let pendingJobs = 0;
  let failedJobs = 0;
  let deadLetterJobs = 0;
  let webhookPending = 0;

  try {
    const [
      { error: pingErr },
      { count: pCount },
      { count: fCount },
      { count: dCount },
      { count: wCount },
    ] = await Promise.all([
      admin.from("plans").select("code", { head: true, count: "exact" }),
      admin
        .from("notification_jobs")
        .select("id", { head: true, count: "exact" })
        .eq("status", "PENDING"),
      admin
        .from("notification_jobs")
        .select("id", { head: true, count: "exact" })
        .eq("status", "FAILED"),
      admin
        .from("notification_jobs")
        .select("id", { head: true, count: "exact" })
        .eq("status", "DEAD_LETTER"),
      admin
        .from("webhook_events")
        .select("id", { head: true, count: "exact" })
        .eq("status", "PENDING"),
    ]);

    dbHealthy = !pingErr;
    pendingJobs = pCount ?? 0;
    failedJobs = fCount ?? 0;
    deadLetterJobs = dCount ?? 0;
    webhookPending = wCount ?? 0;
  } catch {
    dbHealthy = false;
  }

  const automationUrl = process.env.AUTOMATION_SERVICE_URL?.trim();
  let automationStatus: "UP" | "DOWN" | "NOT_CONFIGURED" = "NOT_CONFIGURED";
  if (automationUrl) {
    try {
      const res = await fetch(`${automationUrl.replace(/\/+$/, "")}/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
      automationStatus = res.ok ? "UP" : "DOWN";
    } catch {
      automationStatus = "DOWN";
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "صحة النظام وخدمة الأتمتة" : "System Health & Automation Telemetry"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "حالة قاعدة البيانات، طابور إشعارات واتساب (notification_jobs)، وخدمة Python FastAPI."
            : "Live PostgreSQL connectivity, notification_jobs queue depths, and Python FastAPI health probe."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="p-5 space-y-2">
          <p className="text-xs font-medium text-slate-500">PostgreSQL / Supabase</p>
          <Badge variant={dbHealthy ? "success" : "danger"}>
            {dbHealthy ? "CONNECTED" : "ERROR"}
          </Badge>
        </Card>

        <Card className="p-5 space-y-2">
          <p className="text-xs font-medium text-slate-500">Python Automation Service</p>
          <Badge
            variant={
              automationStatus === "UP"
                ? "success"
                : automationStatus === "DOWN"
                  ? "danger"
                  : "neutral"
            }
          >
            {automationStatus}
          </Badge>
        </Card>

        <Card className="p-5 space-y-2">
          <p className="text-xs font-medium text-slate-500">
            {isAr ? "مهام واتساب المعلقة / الفاشلة" : "Notification Jobs (Pending / Failed / DLQ)"}
          </p>
          <p className="text-lg font-bold text-slate-900">
            {pendingJobs} / {failedJobs} / {deadLetterJobs}
          </p>
          <p className="text-[11px] text-slate-500">
            webhook_events pending: {webhookPending}
          </p>
        </Card>
      </div>
    </div>
  );
}
