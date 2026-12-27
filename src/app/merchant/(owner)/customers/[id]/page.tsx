import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  formatLocalizedCustomerStatus,
  formatLocalizedLedgerEntryType,
  formatLocalizedRewardStatus,
  formatLocalizedRewardText,
} from "@/lib/loyalty/localization";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { CustomerDetailActions } from "@/components/dashboard/customer-detail-actions";
import { formatDateTime, formatInactivityDuration, formatShortDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MerchantCustomerDetailPage({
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

  // Stage 1: fetch customer, loyalty account, and rewards concurrently
  const [{ data: customer }, { data: account }, { data: rewards }] = await Promise.all([
    supabase
      .from("customers")
      .select("id, first_name, last_name, phone_e164, phone_masked, phone_verified, marketing_consent, status, created_at")
      .eq("id", id)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("loyalty_accounts")
      .select("id, current_stamps, lifetime_stamps, total_visits, last_visit_at, program:loyalty_programs(name, draft_offer_config)")
      .eq("customer_id", id)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("rewards")
      .select("id, reward_title, status, stamps_cost, earned_at, expires_at, redeemed_at")
      .eq("customer_id", id)
      .eq("organization_id", orgId)
      .order("earned_at", { ascending: false }),
  ]);

  if (!customer) {
    notFound();
  }

  // Stage 2: fetch ledger, visits, and digital card concurrently
  const [{ data: ledger }, { data: visits }, { data: card }] = account
    ? await Promise.all([
        supabase
          .from("loyalty_ledger")
          .select("id, entry_type, stamps_delta, balance_after, created_at")
          .eq("loyalty_account_id", account.id)
          .eq("organization_id", orgId)
          .order("created_at", { ascending: false })
          .limit(40),
        supabase
          .from("visits")
          .select("id, stamps_awarded, purchase_amount, status, visited_at, branch:branches(name)")
          .eq("loyalty_account_id", account.id)
          .eq("organization_id", orgId)
          .order("visited_at", { ascending: false })
          .limit(40),
        supabase
          .from("digital_cards")
          .select("id, card_code, status, token_version")
          .eq("loyalty_account_id", account.id)
          .eq("organization_id", orgId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])
    : [{ data: [] }, { data: [] }, { data: null }];

  const programObj = account
    ? Array.isArray(account.program)
      ? account.program[0]
      : account.program
    : null;
  const offerCfg = (programObj?.draft_offer_config ?? {}) as { programType?: string };
  const isPoints = offerCfg.programType === "POINTS";

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/merchant/customers">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">
              {customer.first_name} {customer.last_name || ""}
            </h1>
            <Badge variant={customer.status === "ACTIVE" ? "success" : "neutral"}>
              {formatLocalizedCustomerStatus(customer.status, locale)}
            </Badge>
          </div>
          <p className="text-xs text-slate-600 font-mono" dir="ltr">
            {customer.phone_e164 || customer.phone_masked} •{" "}
            {customer.phone_verified
              ? isAr
                ? "هاتف موثق"
                : "Phone Verified"
              : isAr
                ? "هاتف غير موثق"
                : "Phone Unverified"}{" "}
            •{" "}
            {customer.marketing_consent
              ? isAr
                ? "موافق على التسويق"
                : "Marketing Opt-In"
              : isAr
                ? "بدون موافقة تسويق"
                : "No Marketing Consent"}{" "}
            • {isAr ? "انضم في" : "Joined"} {formatShortDate(customer.created_at, locale)}
          </p>
        </div>
      </div>

      <Card className="p-5 space-y-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <p className="text-xs text-slate-500">{isAr ? "البرنامج" : "Program"}</p>
            <p className="mt-1 text-sm font-semibold">{programObj?.name || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "رقم البطاقة" : "Card ID"}</p>
            <p className="mt-1 text-xs font-mono font-semibold text-slate-800" dir="ltr">
              {card?.card_code || "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">
              {isPoints ? (isAr ? "النقاط الحالية" : "Current Points") : isAr ? "الأختام الحالية" : "Current Stamps"}
            </p>
            <p className="mt-1 text-xl font-bold">{account?.current_stamps ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "إجمالي الزيارات" : "Lifetime Visits"}</p>
            <p className="mt-1 text-xl font-bold">{account?.total_visits ?? 0}</p>
            <p className="text-[10px] text-slate-400">
              {isPoints
                ? isAr
                  ? `${account?.lifetime_stamps ?? 0} نقطة تراكمية`
                  : `${account?.lifetime_stamps ?? 0} lifetime points`
                : isAr
                  ? `${account?.lifetime_stamps ?? 0} ختم تراكمي`
                  : `${account?.lifetime_stamps ?? 0} lifetime stamps`}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "آخر زيارة" : "Last Visit"}</p>
            <p className="mt-1 text-sm font-medium">
              {formatShortDate(account?.last_visit_at, locale)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isAr ? "فترة الخمول" : "Inactivity"}</p>
            <p className="mt-1 text-sm font-medium text-slate-700">
              {formatInactivityDuration(account?.last_visit_at, locale)}
            </p>
          </div>
        </div>

        <div className="border-t border-zinc-100 pt-4">
          <CustomerDetailActions
            locale={locale}
            customerId={customer.id}
            loyaltyAccountId={account?.id ?? null}
            isAnonymized={customer.status === "ANONYMIZED"}
            marketingConsent={Boolean(customer.marketing_consent)}
          />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {isAr ? "سجل الزيارات المؤكدة" : "Confirmed Visits"}
          </h2>
          {!visits || visits.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isAr ? "لا توجد زيارات مؤكدة بعد." : "No confirmed visits recorded yet."}
            </p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {visits.map((v) => {
                const branchObj = Array.isArray(v.branch) ? v.branch[0] : v.branch;
                return (
                  <div key={v.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-medium text-slate-900">
                        +{v.stamps_awarded} {isPoints ? (isAr ? "نقطة" : "pts") : isAr ? "ختم" : "stamp(s)"}
                        {branchObj?.name ? ` • ${branchObj.name}` : ""}
                      </p>
                      <p className="text-slate-400">{formatDateTime(v.visited_at, locale)}</p>
                    </div>
                    <Badge variant={v.status === "CONFIRMED" ? "success" : "neutral"}>
                      {v.status === "CONFIRMED" ? (isAr ? "مؤكدة" : "CONFIRMED") : v.status}
                    </Badge>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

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
                    <p className="font-semibold text-slate-900">
                      {formatLocalizedRewardText(rw.reward_title, locale)}
                    </p>
                    <p className="text-slate-500">
                      {rw.redeemed_at
                        ? `${isAr ? "استُبدلت" : "Redeemed"}: ${formatDateTime(rw.redeemed_at, locale)}`
                        : formatDateTime(rw.earned_at, locale)}
                    </p>
                  </div>
                  <Badge variant={rw.status === "AVAILABLE" ? "success" : "neutral"}>
                    {formatLocalizedRewardStatus(rw.status, locale)}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {isAr ? "سجل الأختام والنقاط" : "Immutable Ledger History"}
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
                    <p className="font-medium text-slate-800">
                      {formatLocalizedLedgerEntryType(item.entry_type, locale, isPoints)}
                    </p>
                    <p className="text-slate-400">{formatDateTime(item.created_at, locale)}</p>
                  </div>
                  <div className="text-end">
                    <span className="font-semibold">
                      {item.stamps_delta > 0 ? `+${item.stamps_delta}` : item.stamps_delta}
                    </span>
                    <p className="text-[11px] text-slate-400">
                      {isAr ? `الرصيد: ${item.balance_after}` : `Bal: ${item.balance_after}`}
                    </p>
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
