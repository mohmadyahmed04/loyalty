import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireStaffOrOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MerchantScannerHistoryPage() {
  const [auth, locale] = await Promise.all([requireStaffOrOwner(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const { data: entries } = await supabase
    .from("loyalty_ledger")
    .select(
      "id, entry_type, stamps_delta, balance_after, created_at, branch:branches(name)",
    )
    .eq("organization_id", auth.membership.organizationId)
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <header className="border-b border-zinc-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Button asChild variant="ghost" size="icon">
              <Link href="/merchant/scanner">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <div>
              <h1 className="text-base font-bold text-slate-900">
                {isAr ? "سجل عمليات الماسح" : "Recent Scanner Transactions"}
              </h1>
              <p className="text-xs text-slate-500">{auth.membership.organization.name}</p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6">
        <Card className="overflow-hidden">
          {!entries || entries.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {isAr ? "لا توجد معاملات مسجلة بعد." : "No loyalty transactions recorded yet."}
            </div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {entries.map((row) => {
                const branchObj = Array.isArray(row.branch) ? row.branch[0] : row.branch;
                return (
                  <div
                    key={row.id}
                    className="flex items-center justify-between px-5 py-3.5 text-sm"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">{row.entry_type}</Badge>
                        {branchObj?.name && (
                          <span className="text-xs text-slate-500">{branchObj.name}</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {formatDateTime(row.created_at, locale)}
                      </p>
                    </div>
                    <div className="text-end">
                      <span
                        className={`text-sm font-bold ${
                          row.stamps_delta > 0
                            ? "text-emerald-600"
                            : row.stamps_delta < 0
                              ? "text-slate-500"
                              : "text-indigo-600"
                        }`}
                      >
                        {row.stamps_delta > 0 ? `+${row.stamps_delta}` : row.stamps_delta}
                      </span>
                      <p className="text-[11px] text-slate-400">
                        {isAr ? `الرصيد: ${row.balance_after}` : `Bal: ${row.balance_after}`}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
