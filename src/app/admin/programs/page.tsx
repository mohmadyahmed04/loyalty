import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { Badge, Card } from "@/components/ui/card";
import { formatShortDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminProgramsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const { data: rows } = await supabase
    .from("loyalty_programs")
    .select(
      "id, name, public_slug, status, required_visits, total_customers_count, total_visits_count, total_redemptions_count, created_at, organization:organizations(name, slug, status)",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "برامج الولاء على المنصة" : "Platform Loyalty Programs"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "متابعة جميع برامج الولاء المنشورة وحالة المتاجر التابعة لها."
            : "Read-only oversight of all merchant loyalty programs and engagement counts."}
        </p>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "البرنامج" : "Program"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "المتجر" : "Merchant"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "الحالة" : "Status"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "العملاء" : "Customers"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "الزيارات" : "Visits"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "المكافآت" : "Redemptions"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "الإنشاء" : "Created"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {(rows || []).map((row) => {
                const org = Array.isArray(row.organization) ? row.organization[0] : row.organization;
                return (
                  <tr key={row.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{row.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">/join/{row.public_slug}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{org?.name || "—"}</td>
                    <td className="px-4 py-3">
                      <Badge variant={row.status === "PUBLISHED" ? "success" : "neutral"}>
                        {row.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{row.total_customers_count}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{row.total_visits_count}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{row.total_redemptions_count}</td>
                    <td className="px-4 py-3 text-slate-500">{formatShortDate(row.created_at, locale)}</td>
                  </tr>
                );
              })}
              {(!rows || rows.length === 0) && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    {isAr ? "لا توجد برامج مسجلة." : "No loyalty programs found."}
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
