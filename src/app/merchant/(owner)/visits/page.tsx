import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { formatLocalizedLedgerEntryType } from "@/lib/loyalty/localization";
import { VisitsFilterBar } from "@/components/merchant/visits-filter-bar";
import { Badge, Card } from "@/components/ui/card";
import { computeCutoffIso, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MerchantVisitsPage({
  searchParams,
}: {
  searchParams: Promise<{
    branchId?: string;
    staffId?: string;
    entryType?: string;
    days?: string;
  }>;
}) {
  const [auth, locale, params] = await Promise.all([
    requireMerchantOwner(),
    getRequestLocale(),
    searchParams,
  ]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  let query = supabase
    .from("loyalty_ledger")
    .select(
      "id, entry_type, stamps_delta, balance_after, created_at, branch_id, actor_user_id, branch:branches(name), account:loyalty_accounts(customer:customers(first_name, last_name, phone_masked))",
    )
    .eq("organization_id", orgId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (params.branchId) {
    query = query.eq("branch_id", params.branchId);
  }
  if (params.staffId) {
    query = query.eq("actor_user_id", params.staffId);
  }
  if (params.entryType) {
    query = query.eq("entry_type", params.entryType);
  }
  if (params.days && Number(params.days) > 0) {
    const cutoff = computeCutoffIso(Number(params.days));
    query = query.gte("created_at", cutoff);
  }

  const [{ data: branches }, { data: staffMembers }, { data: rows }] = await Promise.all([
    supabase.from("branches").select("id, name").eq("organization_id", orgId),
    supabase.from("organization_memberships").select("user_id, role").eq("organization_id", orgId),
    query,
  ]);

  const userIds = Array.from(new Set((staffMembers || []).map((m) => m.user_id)));
  const { data: profiles } =
    userIds.length > 0
      ? await supabase.from("profiles").select("user_id, full_name, email").in("user_id", userIds)
      : { data: [] };

  const profileMap = new Map(
    (profiles || []).map((p) => [p.user_id, p.full_name || p.email || p.user_id.slice(0, 8)]),
  );

  const staffOptions = userIds.map((uid) => ({
    id: uid,
    label: profileMap.get(uid) || uid.slice(0, 8),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "سجل الزيارات والمعاملات" : "Visits & Transaction Ledger"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "متابعة جميع الأختام والمكافآت حسب الفرع والموظف ونوع المعاملة."
            : "Audit every stamp, cycle reset, and reward redemption across branches and staff."}
        </p>
      </div>

      <VisitsFilterBar
        locale={locale}
        initialDays={params.days || ""}
        initialBranchId={params.branchId || ""}
        initialStaffId={params.staffId || ""}
        initialEntryType={params.entryType || ""}
        branches={branches || []}
        staffOptions={staffOptions}
      />

      {/* Mobile Ledger Cards */}
      <div className="md:hidden space-y-2.5">
        {!rows || rows.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            {isAr ? "لا توجد معاملات مطابقة." : "No matching transactions recorded."}
          </Card>
        ) : (
          rows.map((r) => {
            const branchObj = Array.isArray(r.branch) ? r.branch[0] : r.branch;
            const accObj = Array.isArray(r.account) ? r.account[0] : r.account;
            const custObj = accObj?.customer
              ? Array.isArray(accObj.customer)
                ? accObj.customer[0]
                : accObj.customer
              : null;
            return (
              <Card key={r.id} className="p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 truncate">
                    {custObj ? `${custObj.first_name} ${custObj.last_name || ""}` : "—"}
                  </span>
                  <span
                    className={
                      r.stamps_delta > 0
                        ? "font-bold text-emerald-600"
                        : r.stamps_delta < 0
                          ? "font-bold text-slate-500"
                          : "font-bold text-indigo-600"
                    }
                  >
                    {r.stamps_delta > 0 ? `+${r.stamps_delta}` : r.stamps_delta}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="neutral">{formatLocalizedLedgerEntryType(r.entry_type, locale)}</Badge>
                  <span className="text-[11px] text-slate-500">{formatDateTime(r.created_at, locale)}</span>
                </div>
                {(branchObj?.name || r.actor_user_id) && (
                  <p className="text-[11px] text-slate-500">
                    {branchObj?.name || "—"} •{" "}
                    {r.actor_user_id ? profileMap.get(r.actor_user_id) || (isAr ? "موظف" : "Staff") : isAr ? "النظام" : "System"}
                  </p>
                )}
              </Card>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <Card className="hidden md:block overflow-x-auto">
        {!rows || rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {isAr ? "لا توجد معاملات مطابقة." : "No matching transactions recorded."}
          </div>
        ) : (
          <table className="w-full text-start text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start">{isAr ? "العميل" : "Customer"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الفرع" : "Branch"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الموظف" : "Staff"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "النوع" : "Type"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "التغيير" : "Stamp Change"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "التاريخ" : "Timestamp"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((r) => {
                const branchObj = Array.isArray(r.branch) ? r.branch[0] : r.branch;
                const accObj = Array.isArray(r.account) ? r.account[0] : r.account;
                const custObj = accObj?.customer
                  ? Array.isArray(accObj.customer)
                    ? accObj.customer[0]
                    : accObj.customer
                  : null;
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {custObj ? `${custObj.first_name} ${custObj.last_name || ""}` : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{branchObj?.name || "—"}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.actor_user_id
                        ? profileMap.get(r.actor_user_id) || (isAr ? "موظف" : "Staff")
                        : isAr
                          ? "النظام"
                          : "System"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="neutral">
                        {formatLocalizedLedgerEntryType(r.entry_type, locale)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      <span
                        className={
                          r.stamps_delta > 0
                            ? "text-emerald-600"
                            : r.stamps_delta < 0
                              ? "text-slate-500"
                              : "text-indigo-600"
                        }
                      >
                        {r.stamps_delta > 0 ? `+${r.stamps_delta}` : r.stamps_delta}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDateTime(r.created_at, locale)}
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
