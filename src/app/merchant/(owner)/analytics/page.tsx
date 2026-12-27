import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  computeRetentionAnalytics,
  type RawAccountRow,
  type RawCustomerRow,
  type RawRewardRow,
  type RawVisitRow,
  type RetentionRangeKey,
} from "@/lib/analytics/retention";
import {
  RetentionValueDashboard,
  type SegmentCustomerPreview,
} from "@/components/merchant/retention-value-dashboard";
import { RoiSimulatorLazy } from "@/components/loyalty/roi-simulator-lazy";

export const dynamic = "force-dynamic";

export default async function MerchantAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const [auth, locale, params] = await Promise.all([
    requireMerchantOwner(),
    getRequestLocale(),
    searchParams,
  ]);
  const isAr = locale === "ar";
  const range: RetentionRangeKey =
    params.range === "7d" ||
    params.range === "30d" ||
    params.range === "90d" ||
    params.range === "all"
      ? params.range
      : "30d";

  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  const [
    entitlements,
    { data: programs },
    { data: customers },
    { data: accounts },
    { data: visits },
    { data: rewards },
  ] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("loyalty_programs")
      .select("id, status, published_at, draft_offer_config")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1),
    supabase
      .from("customers")
      .select("id, first_name, last_name, phone_e164, phone_masked, status, marketing_consent, created_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    supabase
      .from("loyalty_accounts")
      .select(
        "id, customer_id, program_id, current_stamps, lifetime_stamps, total_visits, last_visit_at, created_at",
      )
      .eq("organization_id", orgId),
    supabase
      .from("visits")
      .select("id, loyalty_account_id, customer_id, status, stamps_awarded, purchase_amount, visited_at")
      .eq("organization_id", orgId)
      .eq("status", "CONFIRMED"),
    supabase
      .from("rewards")
      .select("id, customer_id, loyalty_account_id, status, earned_at, redeemed_at, expires_at")
      .eq("organization_id", orgId),
  ]);

  const primaryProgram = programs?.[0];
  const offerCfg = (primaryProgram?.draft_offer_config ?? {}) as {
    requiredVisits?: number;
    stampsPerVisit?: number;
  };

  const { metrics, segments, insights } = computeRetentionAnalytics({
    category: auth.membership.organization.category,
    range,
    customers: (customers || []) as RawCustomerRow[],
    accounts: (accounts || []) as RawAccountRow[],
    visits: (visits || []) as RawVisitRow[],
    rewards: (rewards || []) as RawRewardRow[],
    programRule: {
      requiredStamps: Number(offerCfg.requiredVisits ?? 6),
      stampsPerVisit: Number(offerCfg.stampsPerVisit ?? 1),
      publishedAt: primaryProgram?.published_at ?? null,
    },
  });

  // Only expose customer segment lookup when subscription is operational
  const customerLookup: Record<string, SegmentCustomerPreview> = {};
  if (entitlements.operational) {
    for (const c of customers || []) {
      if (c.status !== "ANONYMIZED") {
        customerLookup[c.id] = {
          id: c.id,
          first_name: c.first_name,
          last_name: c.last_name,
          phone_e164: c.phone_e164,
          phone_masked: c.phone_masked,
          marketing_consent: Boolean(c.marketing_consent),
        };
      }
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171D2B]">
            {isAr ? "النتائج" : "Results"}
          </h1>
          <p className="text-sm text-[#5C6378]">
            {isAr
              ? "اعرف زباينك بيرجعوا تاني ولا لأ بالأرقام الحقيقية من زيارات محلك."
              : "See whether your customers are coming back using real visit and reward numbers."}
          </p>
        </div>

        <div className="flex items-center rounded-xl border border-[#E5E7EF] bg-white p-1 text-xs self-start">
          {(["7d", "30d", "90d", "all"] as RetentionRangeKey[]).map((key) => (
            <Link
              key={key}
              href={`/merchant/analytics?range=${key}`}
              prefetch={false}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                range === key
                  ? "bg-[#6555DC] text-white"
                  : "text-[#5C6378] hover:bg-[#F7F7FA]"
              }`}
            >
              {key === "all" ? (isAr ? "الكل" : "All") : key}
            </Link>
          ))}
        </div>
      </div>

      <RetentionValueDashboard
        locale={locale}
        organizationName={auth.membership.organization.name}
        operational={entitlements.operational}
        subscriptionStatus={entitlements.status}
        range={range}
        metrics={metrics}
        segments={segments}
        insights={insights}
        customerLookup={customerLookup}
      />

      {entitlements.operational && !entitlements.features.recall_insights && (
        <div className="rounded-2xl border border-[#E4AD45]/50 bg-[#E4AD45]/10 p-4 text-xs text-[#142431] flex flex-wrap items-center justify-between gap-3">
          <span>
            {isAr
              ? "عرفت مين رجعلك. دلوقتي اعرف إزاي تحسن فرص رجوع باقي عملائك مع Recall Growth (قريباً)."
              : "You can see who returned. Recall Growth adds advanced cohort & advisor intelligence (coming soon)."}
          </span>
          <Link
            href="/merchant/subscription"
            className="rounded-lg bg-[#123E5C] px-3 py-1.5 font-semibold text-white hover:bg-[#0E314A]"
          >
            {isAr ? "إدارة الباقة" : "Manage Plan"}
          </Link>
        </div>
      )}

      {entitlements.operational && (
        <RoiSimulatorLazy
          locale={locale}
          initialRequiredVisits={Number(offerCfg.requiredVisits ?? 6)}
        />
      )}
    </div>
  );
}
