import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { Badge, Card } from "@/components/ui/card";
import { formatShortDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

function maskPhone(phone: string | null) {
  if (!phone || phone.length < 6) return "—";
  return `${phone.slice(0, 4)}****${phone.slice(-3)}`;
}

export default async function AdminCustomersPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const { data: cards } = await supabase
    .from("loyalty_cards")
    .select(
      "id, status, current_stamps, lifetime_visits_count, available_rewards_count, created_at, customer:customers(full_name, phone_e164), organization:organizations(name), program:loyalty_programs(name)",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "بطاقات العملاء (عرض مقنّع للخصوصية)" : "Platform Customer Cards (Privacy-Masked)"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "مراقبة البطاقات المصدرة والزيارات والمكافآت عبر المتاجر مع إخفاء أرقام الهواتف الكاملة."
            : "Cross-tenant card and visit oversight with masked phone numbers."}
        </p>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "العميل" : "Customer"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "الهاتف" : "Phone"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "المتجر / البرنامج" : "Merchant / Program"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "الحالة" : "Status"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "الزيارات" : "Lifetime Visits"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "المكافآت المتاحة" : "Available Rewards"}</th>
                <th className="px-4 py-3 text-start font-semibold">{isAr ? "التسجيل" : "Joined"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {(cards || []).map((row) => {
                const cust = Array.isArray(row.customer) ? row.customer[0] : row.customer;
                const org = Array.isArray(row.organization) ? row.organization[0] : row.organization;
                const prog = Array.isArray(row.program) ? row.program[0] : row.program;
                return (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {cust?.full_name || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600" dir="ltr">
                      {maskPhone(cust?.phone_e164 ?? null)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {org?.name || "—"} / {prog?.name || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={row.status === "ACTIVE" ? "success" : "neutral"}>
                        {row.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{row.lifetime_visits_count}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{row.available_rewards_count}</td>
                    <td className="px-4 py-3 text-slate-500">{formatShortDate(row.created_at, locale)}</td>
                  </tr>
                );
              })}
              {(!cards || cards.length === 0) && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    {isAr ? "لا توجد بطاقات عملاء بعد." : "No customer cards issued yet."}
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
