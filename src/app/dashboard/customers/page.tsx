import Link from "next/link";
import { Download, Search } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatShortDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [auth, locale, params] = await Promise.all([
    requireMerchantOwner(),
    getRequestLocale(),
    searchParams,
  ]);
  const isAr = locale === "ar";
  const q = (params.q || "").trim().toLowerCase();

  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  const [{ data: customers }, { data: accounts }, { data: rewards }] = await Promise.all([
    supabase
      .from("customers")
      .select("id, first_name, last_name, phone_masked, status, created_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(250),
    supabase
      .from("loyalty_accounts")
      .select("customer_id, current_stamps, total_visits, last_visit_at")
      .eq("organization_id", orgId),
    supabase
      .from("rewards")
      .select("customer_id, status")
      .eq("organization_id", orgId)
      .eq("status", "AVAILABLE"),
  ]);

  const accountByCustomer = new Map(
    (accounts || []).map((a) => [a.customer_id, a]),
  );
  const availableRewardsByCustomer = new Map<string, number>();
  (rewards || []).forEach((r) => {
    availableRewardsByCustomer.set(
      r.customer_id,
      (availableRewardsByCustomer.get(r.customer_id) ?? 0) + 1,
    );
  });

  const filtered = (customers || []).filter((c) => {
    if (!q) return true;
    return (
      c.first_name.toLowerCase().includes(q) ||
      (c.last_name || "").toLowerCase().includes(q) ||
      c.phone_masked.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "العملاء" : "Customers"}
          </h1>
          <p className="text-sm text-slate-500">
            {isAr
              ? "إدارة العملاء المسجلين ومتابعة أرصدتهم ومكافآتهم."
              : "Search enrolled members, inspect stamp balances, and export permitted CSV data."}
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <a href="/api/dashboard/customers/export">
            <Download className="h-4 w-4" />
            <span>{isAr ? "تصدير CSV" : "Export CSV"}</span>
          </a>
        </Button>
      </div>

      <form method="GET" className="flex max-w-md gap-2">
        <Input
          name="q"
          defaultValue={params.q || ""}
          placeholder={isAr ? "بحث بالاسم أو الهاتف..." : "Search by name or phone..."}
        />
        <Button type="submit" variant="default">
          <Search className="h-4 w-4" />
          <span>{isAr ? "بحث" : "Search"}</span>
        </Button>
      </form>

      <Card className="overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {isAr ? "لا يوجد عملاء مطابقون للبحث." : "No enrolled customers found yet."}
          </div>
        ) : (
          <table className="w-full text-start text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start">{isAr ? "العميل" : "Customer"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الهاتف" : "Phone"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "تاريخ التسجيل" : "Enrolled"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "آخر زيارة" : "Last Visit"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الزيارات" : "Visits"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الأختام" : "Stamps"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "المكافآت" : "Rewards"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الحالة" : "Status"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filtered.map((c) => {
                const acc = accountByCustomer.get(c.id);
                const avail = availableRewardsByCustomer.get(c.id) ?? 0;
                return (
                  <tr key={c.id} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <Link
                        href={`/dashboard/customers/${c.id}`}
                        className="text-indigo-600 hover:underline font-semibold"
                      >
                        {c.first_name} {c.last_name || ""}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600" dir="ltr">
                      {c.phone_masked}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatShortDate(c.created_at, locale)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatShortDate(acc?.last_visit_at, locale)}
                    </td>
                    <td className="px-4 py-3 font-medium">{acc?.total_visits ?? 0}</td>
                    <td className="px-4 py-3 font-medium">{acc?.current_stamps ?? 0}</td>
                    <td className="px-4 py-3">
                      <Badge variant={avail > 0 ? "success" : "neutral"}>{avail}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={c.status === "ACTIVE" ? "success" : "neutral"}>
                        {c.status}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
