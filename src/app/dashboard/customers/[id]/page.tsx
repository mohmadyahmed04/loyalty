import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { CustomerDetailActions } from "@/components/dashboard/customer-detail-actions";
import { formatDateTime, formatShortDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, auth, locale] = await Promise.all([
    params,
    requireMerchantOwner(),
    getRequestLocale(),
  ]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  const { data: customer } = await supabase
    .from("customers")
    .select("*")
    .eq("id", id)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!customer) {
    notFound();
  }

  const [{ data: account }, { data: rewards }] = await Promise.all([
    supabase
      .from("loyalty_accounts")
      .select("id, current_stamps, lifetime_stamps, total_visits, last_visit_at, program:loyalty_programs(name)")
      .eq("customer_id", customer.id)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("rewards")
      .select("id, reward_title, status, earned_at, expires_at, redeemed_at")
      .eq("customer_id", customer.id)
      .eq("organization_id", orgId)
      .order("earned_at", { ascending: false }),
  ]);

  const { data: ledger } = account
    ? await supabase
        .from("loyalty_ledger")
        .select("id, entry_type, stamps_delta, balance_after, created_at")
        .eq("loyalty_account_id", account.id)
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(40)
    : { data: [] };

  const programObj = account
    ? Array.isArray(account.program)
      ? account.program[0]
      : account.program
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/dashboard/customers">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">
              {customer.first_name} {customer.last_name || ""}
            </h1>
            <Badge variant={customer.status === "ACTIVE" ? "success" : "neutral"}>
              {customer.status}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 font-mono" dir="ltr">
            {customer.phone_masked} • {isAr ? "انضم في" : "Joined"}{" "}
            {formatShortDate(customer.created_at, locale)}
          </p>
        </div>
      </div>

      <Card className="p-5 space-y-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-slate-500">{isAr ? "البرنامج" : "Program"}</p>
            <p className="mt-1 text-sm font-semibold">{programObj?.name || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "الأختام الحالية" : "Current Stamps"}</p>
            <p className="mt-1 text-xl font-bold">{account?.current_stamps ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "إجمالي الزيارات" : "Total Visits"}</p>
            <p className="mt-1 text-xl font-bold">{account?.total_visits ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "آخر زيارة" : "Last Visit"}</p>
            <p className="mt-1 text-sm font-medium">
              {formatShortDate(account?.last_visit_at, locale)}
            </p>
          </div>
        </div>

        <div className="border-t border-zinc-100 pt-4">
          <CustomerDetailActions
            locale={locale}
            customerId={customer.id}
            loyaltyAccountId={account?.id ?? null}
            isAnonymized={customer.status === "ANONYMIZED"}
          />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {isAr ? "المكافآت" : "Customer Rewards"}
          </h2>
          {!rewards || rewards.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isAr ? "لم يكتسب مكافآت بعد." : "No rewards earned yet."}
            </p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {rewards.map((rw) => (
                <div key={rw.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{rw.reward_title}</p>
                    <p className="text-slate-500">{formatDateTime(rw.earned_at, locale)}</p>
                  </div>
                  <Badge variant={rw.status === "AVAILABLE" ? "success" : "neutral"}>
                    {rw.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {isAr ? "سجل الأختام" : "Immutable Ledger History"}
          </h2>
          {!ledger || ledger.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isAr ? "لا توجد حركات مسجلة." : "No ledger entries yet."}
            </p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {ledger.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-slate-800">{item.entry_type}</p>
                    <p className="text-slate-400">{formatDateTime(item.created_at, locale)}</p>
                  </div>
                  <div className="text-end">
                    <span className="font-semibold">
                      {item.stamps_delta > 0 ? `+${item.stamps_delta}` : item.stamps_delta}
                    </span>
                    <p className="text-[11px] text-slate-400">Bal: {item.balance_after}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
