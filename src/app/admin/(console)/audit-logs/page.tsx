import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { Badge, Card } from "@/components/ui/card";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const { data: logs } = await supabase
    .from("audit_logs")
    .select("id, actor_role, action, target_type, target_id, metadata, created_at")
    .order("created_at", { ascending: false })
    .limit(150);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "سجل التدقيق الأمني" : "Platform Security Audit Logs"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "توثيق غير قابل للتعديل لجميع عمليات الموافقة على الدفع والتفعيل وإدارة الاشتراكات."
            : "Auditable record of sensitive admin verifications, invitations, subscriptions, and webhook activity."}
        </p>
      </div>

      <Card className="overflow-x-auto">
        {!logs || logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {isAr ? "لا توجد سجلات بعد." : "No audit logs recorded yet."}
          </div>
        ) : (
          <table className="w-full text-start text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start">{isAr ? "الإجراء" : "Action"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الدور" : "Role"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الهدف" : "Target"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "البيانات" : "Metadata"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الوقت" : "Timestamp"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{l.action}</td>
                  <td className="px-4 py-2.5">
                    <Badge variant="neutral">{l.actor_role}</Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">
                    {l.target_type} {l.target_id ? `(${l.target_id.slice(0, 8)})` : ""}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 max-w-md truncate">
                    {JSON.stringify(l.metadata)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">
                    {formatDateTime(l.created_at, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
