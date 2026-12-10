import Link from "next/link";
import { Download, Search } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  classifyCustomerSegment,
  CUSTOMER_SEGMENT_LABELS,
  type CustomerSegmentKey,
} from "@/lib/crm/segmentation";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatShortDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

export default async function MerchantCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    segment?: string;
    consent?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const [auth, locale, params] = await Promise.all([
    requireMerchantOwner(),
    getRequestLocale(),
    searchParams,
  ]);
  const isAr = locale === "ar";
  const q = (params.q || "").trim().toLowerCase();
  const segmentFilter = (params.segment || "ALL") as CustomerSegmentKey | "ALL";
  const consentFilter = params.consent || "ALL";
  const sortKey = params.sort || "created_desc";
  const currentPage = Math.max(1, Number.parseInt(params.page || "1", 10) || 1);

  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;
  const nowIso = new Date().toISOString();

  const [
    entitlements,
    { data: customers },
    { data: accounts },
    { data: rewards },
    { data: cards },
    { data: visits },
    { data: programs },
  ] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("customers")
      .select("id, first_name, last_name, phone_e164, phone_masked, marketing_consent, status, created_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("loyalty_accounts")
      .select("id, customer_id, current_stamps, total_visits, last_visit_at")
      .eq("organization_id", orgId),
    supabase
      .from("rewards")
      .select("customer_id, status, expires_at")
      .eq("organization_id", orgId)
      .in("status", ["AVAILABLE", "REDEEMED"]),
    supabase
      .from("digital_cards")
      .select("loyalty_account_id, card_code, status")
      .eq("organization_id", orgId)
      .eq("status", "ACTIVE"),
    supabase
      .from("visits")
      .select("customer_id, visited_at")
      .eq("organization_id", orgId)
      .eq("status", "CONFIRMED"),
    supabase
      .from("loyalty_programs")
      .select("draft_offer_config")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .limit(1),
  ]);

  const offerCfg = (programs?.[0]?.draft_offer_config ?? {}) as {
    requiredVisits?: number;
    stampsPerVisit?: number;
  };
  const requiredStamps = Number(offerCfg.requiredVisits ?? 6);
  const stampsPerVisit = Number(offerCfg.stampsPerVisit ?? 1);

  const accountByCustomer = new Map((accounts || []).map((a) => [a.customer_id, a]));
  const cardByAccountId = new Map((cards || []).map((c) => [c.loyalty_account_id, c.card_code]));

  const availableRewardsByCustomer = new Map<string, number>();
  const redeemedRewardsByCustomer = new Map<string, number>();
  for (const r of rewards || []) {
    if (r.status === "AVAILABLE" && (!r.expires_at || r.expires_at > nowIso)) {
      availableRewardsByCustomer.set(
        r.customer_id,
        (availableRewardsByCustomer.get(r.customer_id) ?? 0) + 1,
      );
    } else if (r.status === "REDEEMED") {
      redeemedRewardsByCustomer.set(
        r.customer_id,
        (redeemedRewardsByCustomer.get(r.customer_id) ?? 0) + 1,
      );
    }
  }

  const firstVisitByCustomer = new Map<string, string>();
  for (const v of visits || []) {
    const prev = firstVisitByCustomer.get(v.customer_id);
    if (!prev || v.visited_at < prev) firstVisitByCustomer.set(v.customer_id, v.visited_at);
  }

  const enriched = (customers || []).map((c) => {
    const acc = accountByCustomer.get(c.id);
    const avail = availableRewardsByCustomer.get(c.id) ?? 0;
    const redeemed = redeemedRewardsByCustomer.get(c.id) ?? 0;
    const cardCode = acc ? cardByAccountId.get(acc.id) : null;
    const firstVisitAt = firstVisitByCustomer.get(c.id) ?? null;
    const seg = classifyCustomerSegment({
      category: auth.membership.organization.category,
      enrolledAt: c.created_at,
      totalVisits: acc?.total_visits ?? 0,
      currentStamps: acc?.current_stamps ?? 0,
      requiredStamps,
      stampsPerVisit,
      lastVisitAt: acc?.last_visit_at ?? null,
      availableRewardsCount: avail,
    });
    return {
      customer: c,
      acc,
      avail,
      redeemed,
      cardCode,
      firstVisitAt,
      segment: seg.segment,
    };
  });

  const filtered = enriched.filter((row) => {
    const c = row.customer;
    if (q) {
      const matchesQuery =
        c.first_name.toLowerCase().includes(q) ||
        (c.last_name || "").toLowerCase().includes(q) ||
        c.phone_masked.toLowerCase().includes(q) ||
        (c.phone_e164 || "").toLowerCase().includes(q);
      if (!matchesQuery) return false;
    }
    if (segmentFilter !== "ALL" && row.segment !== segmentFilter) return false;
    if (consentFilter === "GRANTED" && !c.marketing_consent) return false;
    if (consentFilter === "DENIED" && c.marketing_consent) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (sortKey === "visits_desc") {
      return (b.acc?.total_visits ?? 0) - (a.acc?.total_visits ?? 0);
    }
    if (sortKey === "last_visit_desc") {
      return (b.acc?.last_visit_at || "").localeCompare(a.acc?.last_visit_at || "");
    }
    return b.customer.created_at.localeCompare(a.customer.created_at);
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "قاعدة بيانات العملاء (CRM)" : "Customer Database (CRM)"}
          </h1>
          <p className="text-sm text-slate-500">
            {isAr
              ? "إدارة العملاء، الشرائح، الموافقات، وتصدير البيانات المصرح بها."
              : "Search enrolled members, inspect segments & consent, and export permitted tenant CSV data."}
          </p>
        </div>

        {entitlements.operational ? (
          <Button asChild variant="outline" size="sm">
            <a href="/api/merchant/customers/export">
              <Download className="h-4 w-4" />
              <span>{isAr ? "تصدير CSV (عربي)" : "Export CSV (UTF-8)"}</span>
            </a>
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link href="/merchant/subscription">
              <span>{isAr ? "جدد للتصدير" : "Renew to Export CSV"}</span>
            </Link>
          </Button>
        )}
      </div>

      {/* Search, Segment Filter, Consent Filter, Sort */}
      <form method="GET" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Input
          name="q"
          defaultValue={params.q || ""}
          placeholder={isAr ? "بحث بالاسم أو الهاتف..." : "Search by name or phone..."}
        />
        <select
          name="segment"
          defaultValue={segmentFilter}
          className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-slate-800"
        >
          <option value="ALL">{isAr ? "كل الشرائح" : "All Segments"}</option>
          {(Object.keys(CUSTOMER_SEGMENT_LABELS) as CustomerSegmentKey[]).map((k) => (
            <option key={k} value={k}>
              {isAr ? CUSTOMER_SEGMENT_LABELS[k].ar : CUSTOMER_SEGMENT_LABELS[k].en}
            </option>
          ))}
        </select>
        <select
          name="consent"
          defaultValue={consentFilter}
          className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-slate-800"
        >
          <option value="ALL">{isAr ? "كل حالات الموافقة" : "All Consent States"}</option>
          <option value="GRANTED">{isAr ? "موافقة تسويقية" : "Marketing Opt-In"}</option>
          <option value="DENIED">{isAr ? "بدون موافقة تسويق" : "No Marketing Consent"}</option>
        </select>
        <select
          name="sort"
          defaultValue={sortKey}
          className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-slate-800"
        >
          <option value="created_desc">{isAr ? "الأحدث تسجيلاً" : "Newest Enrolled"}</option>
          <option value="visits_desc">{isAr ? "الأكثر زيارات" : "Most Visits"}</option>
          <option value="last_visit_desc">{isAr ? "أحدث زيارة" : "Most Recent Visit"}</option>
        </select>
        <Button type="submit" variant="default">
          <Search className="h-4 w-4" />
          <span>{isAr ? "تطبيق" : "Filter"}</span>
        </Button>
      </form>

      {/* Mobile-First Compact Customer List */}
      <div className="md:hidden space-y-2.5">
        {paginated.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            {isAr ? "لا يوجد عملاء مطابقون للبحث." : "No enrolled customers found."}
          </Card>
        ) : (
          paginated.map((row) => {
            const c = row.customer;
            return (
              <Link key={c.id} href={`/merchant/customers/${c.id}`} className="block">
                <Card className="p-4 hover:border-[#123E5C]/30 transition-colors space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#142431] truncate">
                        {c.first_name} {c.last_name || ""}
                      </p>
                      <p className="text-xs font-mono text-[#8196A5]" dir="ltr">
                        {c.phone_masked}
                      </p>
                    </div>
                    <Badge variant="indigo">
                      {isAr
                        ? CUSTOMER_SEGMENT_LABELS[row.segment].ar
                        : CUSTOMER_SEGMENT_LABELS[row.segment].en}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-zinc-100">
                    <span className="font-mono font-semibold text-[#123E5C] tabular-nums">
                      {row.acc?.current_stamps ?? 0}/{requiredStamps} • {row.acc?.total_visits ?? 0}{" "}
                      {isAr ? "زيارة" : "visits"}
                    </span>
                    <span className="text-[11px] text-[#8196A5]">
                      {row.acc?.last_visit_at
                        ? formatShortDate(row.acc.last_visit_at, locale)
                        : isAr
                          ? "لم يزر بعد"
                          : "No visits"}
                    </span>
                  </div>
                </Card>
              </Link>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <Card className="hidden md:block overflow-x-auto">
        {paginated.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {isAr ? "لا يوجد عملاء مطابقون للبحث." : "No enrolled customers found."}
          </div>
        ) : (
          <table className="w-full text-start text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-slate-600">
              <tr>
                <th className="px-3 py-3 text-start">{isAr ? "العميل" : "Customer"}</th>
                <th className="px-3 py-3 text-start">{isAr ? "الهاتف" : "Phone"}</th>
                <th className="px-3 py-3 text-start">{isAr ? "التسجيل" : "Enrolled"}</th>
                <th className="px-3 py-3 text-start">{isAr ? "أول زيارة" : "First Visit"}</th>
                <th className="px-3 py-3 text-start">{isAr ? "آخر زيارة" : "Last Visit"}</th>
                <th className="px-3 py-3 text-start">{isAr ? "الزيارات" : "Visits"}</th>
                <th className="px-3 py-3 text-start">{isAr ? "التقدم" : "Progress"}</th>
                <th className="px-3 py-3 text-start">{isAr ? "المكافآت" : "Rewards (Avail/Red)"}</th>
                <th className="px-3 py-3 text-start">{isAr ? "الشريحة" : "Segment"}</th>
                <th className="px-3 py-3 text-start">{isAr ? "التسويق" : "Mktg Consent"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {paginated.map((row) => {
                const c = row.customer;
                return (
                  <tr key={c.id} className="hover:bg-zinc-50/70">
                    <td className="px-3 py-3 font-medium text-slate-900">
                      <Link
                        href={`/merchant/customers/${c.id}`}
                        className="text-[#123E5C] hover:underline font-semibold"
                      >
                        {c.first_name} {c.last_name || ""}
                      </Link>
                      {row.cardCode && (
                        <p className="text-[10px] font-mono text-slate-400" dir="ltr">
                          {row.cardCode}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-600" dir="ltr">
                      {c.phone_masked}
                    </td>
                    <td className="px-3 py-3 text-slate-500">
                      {formatShortDate(c.created_at, locale)}
                    </td>
                    <td className="px-3 py-3 text-slate-500">
                      {formatShortDate(row.firstVisitAt, locale)}
                    </td>
                    <td className="px-3 py-3 text-slate-500">
                      {formatShortDate(row.acc?.last_visit_at, locale)}
                    </td>
                    <td className="px-3 py-3 font-semibold tabular-nums">
                      {row.acc?.total_visits ?? 0}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums">
                      {row.acc?.current_stamps ?? 0}/{requiredStamps}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={row.avail > 0 ? "success" : "neutral"}>
                        {row.avail} / {row.redeemed}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant="indigo">
                        {isAr
                          ? CUSTOMER_SEGMENT_LABELS[row.segment].ar
                          : CUSTOMER_SEGMENT_LABELS[row.segment].en}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={c.marketing_consent ? "success" : "neutral"}>
                        {c.marketing_consent
                          ? isAr
                            ? "موافق"
                            : "Opt-In"
                          : isAr
                            ? "غير موافق"
                            : "No"}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            {isAr
              ? `صفحة ${safePage} من ${totalPages} (${filtered.length} عميل)`
              : `Page ${safePage} of ${totalPages} (${filtered.length} customers)`}
          </span>
          <div className="flex gap-2">
            {safePage > 1 && (
              <Button asChild size="sm" variant="outline">
                <Link
                  href={`/merchant/customers?q=${encodeURIComponent(params.q || "")}&segment=${segmentFilter}&consent=${consentFilter}&sort=${sortKey}&page=${safePage - 1}`}
                >
                  {isAr ? "السابق" : "Previous"}
                </Link>
              </Button>
            )}
            {safePage < totalPages && (
              <Button asChild size="sm" variant="outline">
                <Link
                  href={`/merchant/customers?q=${encodeURIComponent(params.q || "")}&segment=${segmentFilter}&consent=${consentFilter}&sort=${sortKey}&page=${safePage + 1}`}
                >
                  {isAr ? "التالي" : "Next"}
                </Link>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
