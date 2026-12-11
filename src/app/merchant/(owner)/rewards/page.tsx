import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  formatLocalizedRewardStatus,
  formatLocalizedRewardText,
} from "@/lib/loyalty/localization";
import { Badge, Card } from "@/components/ui/card";
import { formatShortDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardRewardsPage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const { data: rewards } = await supabase
    .from("rewards")
    .select(
      "id, reward_title, reward_description, status, earned_at, expires_at, redeemed_at, customer:customers(first_name, last_name, phone_masked)",
    )
    .eq("organization_id", auth.membership.organizationId)
    .order("earned_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "المكافآت" : "Rewards"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "متابعة المكافآت المكتسبة وتواريخ الانتهاء وحالات الاستبدال."
            : "Track earned customer rewards, expiration dates, and single-use redemptions."}
        </p>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {!rewards || rewards.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            {isAr ? "لم يتم إصدار مكافآت بعد." : "No rewards issued yet."}
          </Card>
        ) : (
          rewards.map((rw) => {
            const cust = Array.isArray(rw.customer) ? rw.customer[0] : rw.customer;
            return (
              <Card key={rw.id} className="p-4 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">
                      {formatLocalizedRewardText(rw.reward_title, locale)}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {cust ? `${cust.first_name} ${cust.last_name || ""}` : "—"}
                    </p>
                  </div>
                  <Badge
                    variant={
                      rw.status === "AVAILABLE"
                        ? "success"
                        : rw.status === "REDEEMED"
                          ? "indigo"
                          : "neutral"
                    }
                  >
                    {formatLocalizedRewardStatus(rw.status, locale)}
                  </Badge>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-zinc-100">
                  <span>
                    {isAr ? "الاستحقاق:" : "Earned:"} {formatShortDate(rw.earned_at, locale)}
                  </span>
                  <span>
                    {isAr ? "الانتهاء:" : "Exp:"} {formatShortDate(rw.expires_at, locale)}
                  </span>
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <Card className="hidden md:block overflow-x-auto">
        {!rewards || rewards.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {isAr ? "لم يتم إصدار مكافآت بعد." : "No rewards issued yet."}
          </div>
        ) : (
          <table className="w-full text-start text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start">{isAr ? "المكافأة" : "Reward"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "العميل" : "Customer"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "تاريخ الاستحقاق" : "Date Earned"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "تاريخ الانتهاء" : "Expiration"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الحالة" : "Status"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rewards.map((rw) => {
                const cust = Array.isArray(rw.customer) ? rw.customer[0] : rw.customer;
                return (
                  <tr key={rw.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {formatLocalizedRewardText(rw.reward_title, locale)}
                      </p>
                      <p className="text-xs text-slate-500 line-clamp-1">{rw.reward_description}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {cust ? `${cust.first_name} ${cust.last_name || ""}` : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatShortDate(rw.earned_at, locale)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatShortDate(rw.expires_at, locale)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          rw.status === "AVAILABLE"
                            ? "success"
                            : rw.status === "REDEEMED"
                              ? "indigo"
                              : "neutral"
                        }
                      >
                        {formatLocalizedRewardStatus(rw.status, locale)}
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
