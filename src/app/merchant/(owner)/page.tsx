import Link from "next/link";
import {
  Activity,
  Award,
  CheckCircle2,
  Clock,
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
import { syncAndGetMerchantActivation } from "@/lib/activation/server";
import { resolveGuidanceForCategory } from "@/lib/loyalty/activation-guidance";
import { ActivationDashboard } from "@/components/merchant/activation-dashboard";
import { RoiSimulator } from "@/components/loyalty/roi-simulator";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatInactivityDuration, formatShortDate } from "@/lib/utils";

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
  const inactive30dCutoff = resolveRangeCutoff("30d") ?? nowIso;

  const [
    entitlements,
    { data: programs },
    { data: allCustomers },
    { data: accounts },
    { data: confirmedVisits },
    { data: digitalCards },
    { data: rewards },
  ] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("loyalty_programs")
      .select("id, name, status, public_slug")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("customers")
      .select("id, status, created_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    supabase
      .from("loyalty_accounts")
      .select("id, customer_id, total_visits, last_visit_at")
      .eq("organization_id", orgId),
    supabase
      .from("visits")
      .select("id, visited_at")
      .eq("organization_id", orgId)
      .eq("status", "CONFIRMED")
      .order("visited_at", { ascending: false }),
    supabase
      .from("digital_cards")
      .select("id, status")
      .eq("organization_id", orgId),
    supabase
      .from("rewards")
      .select("id, status, earned_at, redeemed_at, expires_at")
      .eq("organization_id", orgId),
  ]);

  const nonAnonymizedCustomers = (allCustomers || []).filter((c) => c.status !== "ANONYMIZED");
  const activeCustomersList = nonAnonymizedCustomers.filter((c) => c.status === "ACTIVE");
  const totalIssuedCards = (digitalCards || []).length;
  const activeCardsCount = (digitalCards || []).filter((c) => c.status === "ACTIVE").length;

  const enrolledInRange = cutoffIso
    ? nonAnonymizedCustomers.filter((c) => c.created_at >= cutoffIso).length
    : nonAnonymizedCustomers.length;

  const allConfirmedVisitsCount = (confirmedVisits || []).length;
  const visitsInRange = cutoffIso
    ? (confirmedVisits || []).filter((v) => v.visited_at >= cutoffIso).length
    : allConfirmedVisitsCount;

  const latestVisitAt = (confirmedVisits || [])[0]?.visited_at ?? null;

  const returningCustomersCount = (accounts || []).filter((a) => {
    if (a.total_visits < 2) return false;
    if (!cutoffIso) return true;
    return a.last_visit_at ? a.last_visit_at >= cutoffIso : false;
  }).length;

  const inactive30dCount = (accounts || []).filter(
    (a) => !a.last_visit_at || a.last_visit_at < inactive30dCutoff,
  ).length;

  const availableRewardsCount = (rewards || []).filter(
    (r) => r.status === "AVAILABLE" && (!r.expires_at || r.expires_at > nowIso),
  ).length;

  const rewardsRedeemedCount = (rewards || []).filter((r) => {
    if (r.status !== "REDEEMED") return false;
    if (!cutoffIso) return true;
    return r.redeemed_at ? r.redeemed_at >= cutoffIso : false;
  }).length;

  const repeatVisitRate =
    activeCustomersList.length > 0
      ? Math.round((returningCustomersCount / activeCustomersList.length) * 100)
      : 0;

  const avgVisitsPerCustomer =
    activeCustomersList.length > 0
      ? (allConfirmedVisitsCount / activeCustomersList.length).toFixed(1)
      : "0.0";

  const metrics = [
    {
      label: isAr ? "إجمالي العملاء" : "Total Customers",
      value: nonAnonymizedCustomers.length,
      icon: Users,
      sub: isAr
        ? `${activeCustomersList.length} نشط • +${enrolledInRange} في الفترة`
        : `${activeCustomersList.length} active • +${enrolledInRange} in ${range}`,
    },
    {
      label: isAr ? "البطاقات المُصدرة" : "Total Issued Cards",
      value: totalIssuedCards,
      icon: QrCode,
      sub: isAr ? `${activeCardsCount} بطاقة نشطة` : `${activeCardsCount} active cards`,
    },
    {
      label: isAr ? "الزيارات المؤكدة" : "Confirmed Visits",
      value: visitsInRange,
      icon: CheckCircle2,
      sub:
        range === "all"
          ? isAr
            ? "كل الوقت"
            : "All time"
          : isAr
            ? `الإجمالي ${allConfirmedVisitsCount} • آخر ${range}`
            : `${allConfirmedVisitsCount} all time • ${range}`,
    },
    {
      label: isAr ? "العملاء العائدون" : "Returning Customers",
      value: returningCustomersCount,
      icon: Repeat,
      sub: isAr ? "زيارتان فأكثر" : "2+ confirmed visits",
    },
    {
      label: isAr ? "معدل الزيارات المتكررة" : "Repeat Visit Rate",
      value: `${repeatVisitRate}%`,
      icon: Activity,
      sub: isAr ? "من العملاء النشطين" : "Returning / active customers",
    },
    {
      label: isAr ? "متوسط الزيارات / عميل" : "Avg. Visits / Customer",
      value: avgVisitsPerCustomer,
      icon: Activity,
      sub: isAr ? "على مستوى العملاء النشطين" : "Across active customers",
    },
    {
      label: isAr ? "المكافآت المتاحة" : "Available Rewards",
      value: availableRewardsCount,
      icon: Gift,
      sub: isAr ? "جاهزة للاستبدال الآن" : "Ready for redemption",
    },
    {
      label: isAr ? "المكافآت المستبدلة" : "Redeemed Rewards",
      value: rewardsRedeemedCount,
      icon: Award,
      sub: range === "all" ? (isAr ? "كل الوقت" : "All time") : `In ${range}`,
    },
    {
      label: isAr ? "تاريخ آخر زيارة" : "Last Visit Date",
      value: formatShortDate(latestVisitAt, locale),
      icon: CreditCard,
      sub: formatInactivityDuration(latestVisitAt, locale),
    },
    {
      label: isAr ? "خمول ٣٠+ يوم" : "30d+ Inactive",
      value: inactive30dCount,
      icon: Clock,
      sub: isAr ? "حسابات لم تزر منذ ٣٠ يوماً" : "Accounts inactive >=30 days",
    },
  ];

  const publishedCount = (programs || []).filter((p) => p.status === "PUBLISHED").length;
  const firstProgram = programs?.[0] ?? null;
  const [activationSummary, guidance] = await Promise.all([
    syncAndGetMerchantActivation({
      organizationId: orgId,
      operational: entitlements.operational,
      firstProgramId: firstProgram?.id ?? null,
      firstProgramSlug: firstProgram?.public_slug ?? null,
    }),
    Promise.resolve(resolveGuidanceForCategory(auth.membership.organization.category)),
  ]);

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

      {/* 10 Real Analytics Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <Card key={m.label} className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">{m.label}</p>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-slate-700">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">{m.value}</p>
              <p className="mt-1 text-[11px] text-slate-400">{m.sub}</p>
            </Card>
          );
        })}
      </div>

      {/* Active Programs Quick List */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {isAr ? "برامج الولاء الخاصة بك" : "Your Loyalty Programs"}
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/merchant/cards">{isAr ? "عرض الكل" : "Manage all"}</Link>
          </Button>
        </div>

        {!programs || programs.length === 0 ? (
          <p className="text-sm text-slate-500">
            {isAr ? "لم تقم بإنشاء أي بطاقة بعد." : "You haven't created any loyalty cards yet."}
          </p>
        ) : (
          <div className="divide-y divide-zinc-100">
            {programs.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-3 gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 truncate">{p.name}</p>
                    <Badge variant={p.status === "PUBLISHED" ? "success" : "neutral"}>
                      {p.status}
                    </Badge>
                  </div>
                  {p.public_slug && (
                    <p className="text-xs text-slate-500 font-mono truncate">/join/{p.public_slug}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/merchant/cards/${p.id}/editor`}>
                      {isAr ? "تحرير في الاستوديو" : "Open Studio"}
                    </Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <RoiSimulator locale={locale} />
    </div>
  );
}
