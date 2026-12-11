import Link from "next/link";
import {
  CheckCircle2,
  CreditCard,
  Gift,
  Plus,
  QrCode,
  Repeat,
  Users,
} from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  computeActivationSummary,
  type AchievedMilestoneRecord,
  type ActivationMilestoneKey,
} from "@/lib/activation/milestones";
import { resolveGuidanceForCategory } from "@/lib/loyalty/activation-guidance";
import {
  formatLocalizedLedgerEntryType,
  formatLocalizedProgramStatus,
  formatLocalizedRewardText,
} from "@/lib/loyalty/localization";
import { ActivationDashboard } from "@/components/merchant/activation-dashboard";
import { RoiSimulatorLazy } from "@/components/loyalty/roi-simulator-lazy";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatShortDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

type DateRangeKey = "7d" | "30d" | "90d" | "all";

function resolveRangeCutoff(range: DateRangeKey): string | null {
  const now = Date.now();
  if (range === "7d") return new Date(now - 7 * 86400_000).toISOString();
  if (range === "30d") return new Date(now - 30 * 86400_000).toISOString();
  if (range === "90d") return new Date(now - 90 * 86400_000).toISOString();
  return null;
}

export default async function MerchantOverviewPage({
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
  const range: DateRangeKey =
    params.range === "7d" || params.range === "30d" || params.range === "90d" || params.range === "all"
      ? params.range
      : "30d";
  const cutoffIso = resolveRangeCutoff(range);

  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  const nowIso = new Date().toISOString();
  const todayStartIso = `${nowIso.slice(0, 10)}T00:00:00.000Z`;

  let enrolledInRangeQuery = supabase
    .from("customers")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .is("deleted_at", null)
    .neq("status", "ANONYMIZED");
  if (cutoffIso) {
    enrolledInRangeQuery = enrolledInRangeQuery.gte("created_at", cutoffIso);
  }

  let visitsInRangeQuery = supabase
    .from("visits")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("status", "CONFIRMED");
  if (cutoffIso) {
    visitsInRangeQuery = visitsInRangeQuery.gte("visited_at", cutoffIso);
  }

  let returningQuery = supabase
    .from("loyalty_accounts")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .gte("total_visits", 2);
  if (cutoffIso) {
    returningQuery = returningQuery.gte("last_visit_at", cutoffIso);
  }

  let redeemedRewardsQuery = supabase
    .from("rewards")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("status", "REDEEMED");
  if (cutoffIso) {
    redeemedRewardsQuery = redeemedRewardsQuery.gte("redeemed_at", cutoffIso);
  }

  const [
    entitlements,
    { data: programs },
    { count: totalCustomersCount },
    { count: activeCustomersCount },
    { count: enrolledInRangeCount },
    { count: allConfirmedVisitsCount },
    { count: visitsTodayCount },
    { count: visitsInRangeCount },
    { count: returningCustomersCount },
    { count: availableRewardsCount },
    { count: rewardsRedeemedCount },
    { data: recentLedger },
  ] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("loyalty_programs")
      .select("id, name, status, public_slug, draft_offer_config")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .neq("status", "ANONYMIZED"),
    supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .eq("status", "ACTIVE"),
    enrolledInRangeQuery,
    supabase
      .from("visits")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "CONFIRMED"),
    supabase
      .from("visits")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "CONFIRMED")
      .gte("visited_at", todayStartIso),
    visitsInRangeQuery,
    returningQuery,
    supabase
      .from("rewards")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "AVAILABLE")
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`),
    redeemedRewardsQuery,
    supabase
      .from("loyalty_ledger")
      .select("id, entry_type, stamps_delta, balance_after, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(6),
  ]);

  const safeTotalCustomers = totalCustomersCount ?? 0;
  const safeActiveCustomers = activeCustomersCount ?? 0;
  const safeEnrolledInRange = enrolledInRangeCount ?? 0;
  const safeAllVisits = allConfirmedVisitsCount ?? 0;
  const safeVisitsToday = visitsTodayCount ?? 0;
  const safeVisitsInRange = visitsInRangeCount ?? 0;
  const safeReturning = returningCustomersCount ?? 0;
  const safeAvailableRewards = availableRewardsCount ?? 0;
  const safeRedeemedRewards = rewardsRedeemedCount ?? 0;

  const primaryKpis = [
    {
      label: isAr ? "إجمالي العملاء" : "Registered Customers",
      value: safeTotalCustomers,
      icon: Users,
      sub: isAr
        ? `${safeActiveCustomers} نشط • +${safeEnrolledInRange} في الفترة`
        : `${safeActiveCustomers} active • +${safeEnrolledInRange} in ${range}`,
    },
    {
      label: isAr ? "زيارات اليوم المؤهلة" : "Qualifying Visits Today",
      value: safeVisitsToday,
      icon: CheckCircle2,
      sub:
        range === "all"
          ? isAr
            ? `الإجمالي ${safeAllVisits}`
            : `${safeAllVisits} all time`
          : isAr
            ? `${safeVisitsInRange} في آخر ${range}`
            : `${safeVisitsInRange} in ${range}`,
    },
    {
      label: isAr ? "العملاء العائدون" : "Returning Customers",
      value: safeReturning,
      icon: Repeat,
      sub: isAr ? "زيارتان فأكثر" : "2+ confirmed visits",
    },
    {
      label: isAr ? "نشاط المكافآت" : "Reward Activity",
      value: safeRedeemedRewards,
      icon: Gift,
      sub: isAr
        ? `مستبدلة • ${safeAvailableRewards} جاهزة الآن`
        : `Redeemed • ${safeAvailableRewards} available`,
    },
  ];

  const publishedCount = (programs || []).filter((p) => p.status === "PUBLISHED").length;
  const firstProgram = programs?.[0] ?? null;
  const firstOffer = (firstProgram?.draft_offer_config || {}) as {
    programType?: string;
    rewardTitle?: string;
    requiredVisits?: number;
    egpPerPoint?: number;
    pointsPerUnit?: number;
  };
  const isPointsProgram = firstOffer.programType === "POINTS";
  const localizedRewardTitle = formatLocalizedRewardText(firstOffer.rewardTitle, locale);

  // Derive activation milestones directly from already-fetched operational facts (zero extra DB calls)
  const achievedMilestones: AchievedMilestoneRecord[] = [
    { milestone_key: "ACCOUNT_CREATED", achieved_at: nowIso, source: "BACKEND_VERIFIED" },
  ];
  const pushMilestone = (key: ActivationMilestoneKey, condition: boolean) => {
    if (condition) {
      achievedMilestones.push({ milestone_key: key, achieved_at: nowIso, source: "BACKEND_VERIFIED" });
    }
  };
  pushMilestone("BUSINESS_PROFILE_COMPLETED", Boolean(auth.membership.organization.name));
  pushMilestone("PROGRAM_DRAFT_SAVED", Boolean(firstProgram));
  pushMilestone("REWARD_CONFIGURED", Boolean(firstOffer.rewardTitle));
  pushMilestone("CARD_PREVIEW_COMPLETED", Boolean(firstProgram));
  pushMilestone("SUBSCRIPTION_ACTIVATED", entitlements.operational);
  pushMilestone("PROGRAM_PUBLISHED", publishedCount > 0);
  pushMilestone("ENROLLMENT_QR_GENERATED", publishedCount > 0 && Boolean(firstProgram?.public_slug));
  pushMilestone("FIRST_CUSTOMER_REGISTERED", safeTotalCustomers > 0);
  pushMilestone("FIRST_VALID_VISIT_RECORDED", safeAllVisits > 0);
  pushMilestone("FIRST_RETURNING_CUSTOMER_RECORDED", safeReturning > 0);
  pushMilestone("FIRST_REWARD_REDEEMED", safeRedeemedRewards > 0);

  const activationSummary = computeActivationSummary({
    achieved: achievedMilestones,
    operational: entitlements.operational,
    firstProgramId: firstProgram?.id ?? null,
    firstProgramSlug: firstProgram?.public_slug ?? null,
  });
  const guidance = resolveGuidanceForCategory(auth.membership.organization.category);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "نظرة عامة — بوابة التاجر" : "Merchant Portal Overview"}
          </h1>
          <p className="text-sm text-slate-500">
            {isAr
              ? `الباقة: ${entitlements.planNameAr} • البرامج (${entitlements.activeProgramsCount}/${entitlements.maxLoyaltyPrograms})`
              : `Plan: ${entitlements.planName} • Programs (${entitlements.activeProgramsCount}/${entitlements.maxLoyaltyPrograms})`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-zinc-200 bg-white p-1 text-xs">
            {(["7d", "30d", "90d", "all"] as DateRangeKey[]).map((key) => (
              <Link
                key={key}
                href={`/merchant?range=${key}`}
                prefetch={false}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  range === key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-zinc-100"
                }`}
              >
                {key === "all" ? (isAr ? "الكل" : "All") : key}
              </Link>
            ))}
          </div>

          {entitlements.canCreateProgram && (
            <Button asChild variant="primary" size="sm">
              <Link href="/merchant/cards/new">
                <Plus className="h-4 w-4" />
                <span>{isAr ? "بطاقة جديدة" : "New Card"}</span>
              </Link>
            </Button>
          )}
        </div>
      </div>

      <ActivationDashboard
        locale={locale}
        businessName={auth.membership.organization.name}
        operational={entitlements.operational}
        subscriptionStatus={entitlements.status}
        summary={activationSummary}
        guidance={guidance}
      />

      {publishedCount === 0 && entitlements.operational && (
        <Card className="p-6 border-indigo-200 bg-gradient-to-r from-indigo-50/70 to-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Badge variant="indigo">{isAr ? "الخطوة التالية" : "Action Needed"}</Badge>
            <h2 className="mt-2 text-base font-bold text-slate-900">
              {isAr ? "انشر بطاقتك الأولى لبدء جمع العملاء" : "Publish your first loyalty card"}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {isAr
                ? "افتح الاستوديو لتخصيص البطاقة ونشر رابط التسجيل ورمز QR."
                : "Open the Card Studio to finish customizing and generate your public enrollment QR code."}
            </p>
          </div>
          <Button asChild variant="primary">
            <Link href={programs?.[0]?.id ? `/merchant/cards/${programs[0].id}/editor` : "/merchant/cards/new"}>
              {isAr ? "فتح الاستوديو" : "Open Card Studio"}
            </Link>
          </Button>
        </Card>
      )}

      {/* Active Loyalty Program Card */}
      {firstProgram && (
        <Card className="p-5 border-[#123E5C]/15 bg-white space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={firstProgram.status === "PUBLISHED" ? "success" : "neutral"}>
                  {formatLocalizedProgramStatus(firstProgram.status, locale)}
                </Badge>
                <Badge variant="indigo">
                  {isPointsProgram
                    ? isAr
                      ? "برنامج نقاط"
                      : "Points Program"
                    : isAr
                      ? "برنامج زيارات"
                      : "Visits Program"}
                </Badge>
              </div>
              <h2 className="text-base font-bold text-[#142431]">{firstProgram.name}</h2>
              <p className="text-xs text-[#8196A5]">
                {isPointsProgram
                  ? isAr
                    ? `${firstOffer.pointsPerUnit ?? 1} نقطة لكل ${firstOffer.egpPerPoint ?? 10} ج.م • المكافأة عند ${firstOffer.requiredVisits ?? 100} نقطة (${localizedRewardTitle})`
                    : `${firstOffer.pointsPerUnit ?? 1} pt / ${firstOffer.egpPerPoint ?? 10} EGP • Reward at ${firstOffer.requiredVisits ?? 100} pts`
                  : isAr
                    ? `أكمل ${firstOffer.requiredVisits ?? 6} زيارات للحصول على ${localizedRewardTitle}`
                    : `${firstOffer.requiredVisits ?? 6} visits for ${localizedRewardTitle}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm" className="min-h-[40px]">
                <Link href={`/merchant/cards/${firstProgram.id}/editor`}>
                  <CreditCard className="h-4 w-4" />
                  <span>{isAr ? "عرض البطاقة" : "View Card"}</span>
                </Link>
              </Button>
              <Button asChild variant="primary" size="sm" className="min-h-[40px]">
                <Link href="/merchant/qr-studio">
                  <QrCode className="h-4 w-4" />
                  <span>{isAr ? "دعوة العملاء (QR)" : "Smart QR"}</span>
                </Link>
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* 4 Primary Business KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {primaryKpis.map((m) => {
          const Icon = m.icon;
          return (
            <Card key={m.label} className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#8196A5] truncate">{m.label}</p>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#123E5C]/8 text-[#123E5C]">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2.5 text-2xl font-bold tracking-tight text-[#142431] tabular-nums">
                {m.value}
              </p>
              <p className="mt-1 text-[11px] text-[#8196A5] truncate">{m.sub}</p>
            </Card>
          );
        })}
      </div>

      {/* Recent Authorized Activity */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#142431]">
            {isAr ? "أحدث العمليات" : "Recent Activity"}
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/merchant/visits">{isAr ? "السجل الكامل" : "Full History"}</Link>
          </Button>
        </div>

        {!recentLedger || recentLedger.length === 0 ? (
          <p className="text-xs text-[#8196A5]">
            {isAr
              ? "لا توجد عمليات مسجلة بعد. استخدم السكانر لتسجيل أول زيارة."
              : "No transactions recorded yet. Open Scanner to record your first visit."}
          </p>
        ) : (
          <div className="divide-y divide-zinc-100">
            {recentLedger.map((entry) => {
              const label =
                entry.entry_type === "VISIT_STAMP"
                  ? isPointsProgram
                    ? isAr
                      ? `إضافة +${entry.stamps_delta} نقطة`
                      : `+${entry.stamps_delta} pts added`
                    : isAr
                      ? `تسجيل زيارة (+${entry.stamps_delta})`
                      : `Visit recorded (+${entry.stamps_delta})`
                  : formatLocalizedLedgerEntryType(entry.entry_type, locale, isPointsProgram);
              return (
                <div key={entry.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Badge
                      variant={
                        entry.entry_type === "REWARD_REDEEMED"
                          ? "gold"
                          : entry.entry_type === "REWARD_ISSUED"
                            ? "success"
                            : "indigo"
                      }
                    >
                      {label}
                    </Badge>
                    <span className="text-[#8196A5] tabular-nums">
                      {isAr ? `الرصيد: ${entry.balance_after}` : `Bal: ${entry.balance_after}`}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#8196A5] shrink-0">
                    {formatShortDate(entry.created_at, locale)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {entitlements.features.recall_advisor && <RoiSimulatorLazy locale={locale} />}
    </div>
  );
}
