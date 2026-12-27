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
import { ConversionOfferBanner } from "@/components/merchant/conversion-offer-banner";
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

  const nowDate = new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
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

  const primaryKpis = [
    {
      label: isAr ? "عدد المشتركين" : "Members",
      value: safeTotalCustomers,
      icon: Users,
      sub: isAr
        ? `${safeActiveCustomers} نشط • +${safeEnrolledInRange} جداد`
        : `${safeActiveCustomers} active • +${safeEnrolledInRange} in ${range}`,
    },
    {
      label: isPointsProgram
        ? isAr
          ? "نقاط اتحسبت النهاردة"
          : "Points Today"
        : isAr
          ? "الزيارات المسجلة"
          : "Visits Today",
      value: safeVisitsToday,
      icon: CheckCircle2,
      sub:
        range === "all"
          ? isAr
            ? `الإجمالي ${safeAllVisits} زيارة`
            : `${safeAllVisits} all time`
          : isAr
            ? `${safeVisitsInRange} في آخر ${range}`
            : `${safeVisitsInRange} in ${range}`,
    },
    {
      label: isAr ? "زباين بيرجعولك" : "Returning Customers",
      value: safeReturning,
      icon: Repeat,
      sub: isAr ? "زاروك أكتر من مرة" : "2+ visits",
    },
    {
      label: isAr ? "الهدايا اللي اتاخدت" : "Rewards Claimed",
      value: safeRedeemedRewards,
      icon: Gift,
      sub: isAr
        ? `و ${safeAvailableRewards} هدية جاهزة دلوقتي`
        : `${safeAvailableRewards} ready to claim`,
    },
  ];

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

  const renewalSoon =
    entitlements.currentPeriodEndsAt &&
    new Date(entitlements.currentPeriodEndsAt).getTime() - nowMs <= 7 * 86400_000 &&
    new Date(entitlements.currentPeriodEndsAt).getTime() > nowMs;

  const prioritizedNextAction = !entitlements.operational
    ? {
        title: isAr ? "فعّل اشتراكك عشان تشغّل البرنامج" : "Activate your plan to go live",
        desc: isAr
          ? "ارفع إيصال InstaPay عشان تبدأ تستقبل زباينك وتحسب زياراتهم."
          : "Upload your InstaPay receipt to start enrolling customers and counting visits.",
        href: "/merchant/subscription",
        cta: isAr ? "فعّل اشتراكك" : "Activate Plan",
      }
    : publishedCount === 0
      ? {
          title: isAr ? "شغّل برنامج المكافآت" : "Activate your rewards program",
          desc: isAr
            ? "شغّل برنامجك عشان يطلعلك كود الاشتراك وتبدأ تجمع أول زباينك."
            : "Turn on your program to get your customer join QR code.",
          href: firstProgram ? `/merchant/cards/${firstProgram.id}/editor` : "/merchant/cards/new",
          cta: isAr ? "شغّل البرنامج" : "Activate Program",
        }
      : safeTotalCustomers === 0
        ? {
            title: isAr ? "لسه محدش اشترك." : "No customers yet.",
            desc: isAr
              ? "شارك الكود مع زباينك وابدأ تجمع أول مشتركين."
              : "Share your QR code with customers and enroll your first members.",
            href: "/merchant/qr-studio",
            cta: isAr ? "اعرض كود الاشتراك" : "Show Join QR",
          }
        : renewalSoon
          ? {
              title: isAr ? "اشتراكك قرب يخلص — جدّده بدري" : "Renew your plan early",
              desc: isAr
                ? "جدّد اشتراكك عشان برنامجك يفضل شغّال ومتوقفش زيارات زباينك."
                : "Renew early so your program keeps running without interruption.",
              href: "/merchant/subscription",
              cta: isAr ? "جدّد الاشتراك" : "Renew Plan",
            }
          : {
              title: isAr ? "اعرف زباينك بيرجعوا تاني ولا لأ" : "See who is coming back",
              desc: isAr
                ? "شوف مين قرب ياخد هديته أو امسح كود زبون عشان تحسب زيارته."
                : "See who is close to their reward or scan a customer code at checkout.",
              href: "/merchant/analytics",
              cta: isAr ? "شوف النتائج" : "See Results",
            };

  const trialDaysLeft =
    entitlements.status === "TRIAL" && entitlements.currentPeriodEndsAt
      ? Math.max(
          0,
          Math.ceil(
            (new Date(entitlements.currentPeriodEndsAt).getTime() - nowMs) / 86400_000,
          ),
        )
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-recall-h1 text-[var(--foreground)]">
            {isAr ? "خلّي زباينك يرجعولك." : "Give customers a reason to come back."}
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            {isAr
              ? "تابع برنامجك وخلي كل زيارة ليها قيمة."
              : "Track your program and make every visit count."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-1 text-xs">
            {(["7d", "30d", "90d", "all"] as DateRangeKey[]).map((key) => (
              <Link
                key={key}
                href={`/merchant?range=${key}`}
                prefetch={false}
                className={`rounded-[var(--radius-sm)] px-3 py-1.5 font-medium transition-colors ${
                  range === key
                    ? "bg-[var(--brand-primary)] text-white"
                    : "text-[var(--muted-foreground)] hover:bg-[var(--background)]"
                }`}
              >
                {key === "all" ? (isAr ? "الكل" : "All") : key}
              </Link>
            ))}
          </div>

          {!firstProgram && entitlements.canCreateProgram ? (
            <Button asChild variant="primary" size="sm">
              <Link href="/merchant/cards/new">
                <Plus className="h-4 w-4" />
                <span>{isAr ? "اعمل برنامجك" : "Create Program"}</span>
              </Link>
            </Button>
          ) : (
            <Button asChild variant="primary" size="sm">
              <Link href="/merchant/scanner">
                <QrCode className="h-4 w-4" />
                <span>{isAr ? "احسب زيارة" : "Record Visit"}</span>
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Persistent Ethical Conversion Nudge (only for unpaid or ending-trial merchants) */}
      <ConversionOfferBanner
        locale={locale}
        placement="merchant_home"
        operational={entitlements.operational}
        subscriptionStatus={entitlements.status}
        hasProgram={Boolean(firstProgram)}
        customersCount={safeTotalCustomers}
        planPriceEgp={300}
        trialDaysLeft={trialDaysLeft}
      />

      <ActivationDashboard
        locale={locale}
        businessName={auth.membership.organization.name}
        operational={entitlements.operational}
        subscriptionStatus={entitlements.status}
        summary={activationSummary}
        guidance={guidance}
      />

      {/* Single Prioritized Next Action Banner (when fully activated) */}
      {activationSummary.isFullyActivated && (
        <Card className="p-4 sm:p-5 border-[#6555DC]/20 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6555DC]">
              {isAr ? "الخطوة الجاية" : "Next Step"}
            </p>
            <h2 className="text-base font-bold text-[#171D2B]">{prioritizedNextAction.title}</h2>
            <p className="text-xs text-[#5C6378]">{prioritizedNextAction.desc}</p>
          </div>
          <Button asChild variant="primary" size="default" className="shrink-0">
            <Link href={prioritizedNextAction.href}>{prioritizedNextAction.cta}</Link>
          </Button>
        </Card>
      )}

      {/* Active Rewards Program Card OR Empty State */}
      {firstProgram ? (
        <Card className="p-5 border-[#6555DC]/15 bg-white space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={firstProgram.status === "PUBLISHED" ? "success" : "warning"}>
                  {formatLocalizedProgramStatus(firstProgram.status, locale)}
                </Badge>
                <Badge variant="indigo">
                  {isPointsProgram
                    ? isAr
                      ? "كل جنيه يجيب نقاط"
                      : "Points Program"
                    : isAr
                      ? "كل زيارة تتحسب"
                      : "Visits Program"}
                </Badge>
              </div>
              <h2 className="text-base font-bold text-[#171D2B]">{firstProgram.name}</h2>
              <p className="text-xs text-[#5C6378]">
                {firstProgram.status === "PAUSED"
                  ? isAr
                    ? "برنامجك واقف دلوقتي."
                    : "Your program is currently paused."
                  : isPointsProgram
                    ? isAr
                      ? `اجمع ${firstOffer.requiredVisits ?? 100} نقطة وخد ${localizedRewardTitle} (${firstOffer.pointsPerUnit ?? 1} نقطة لكل ${firstOffer.egpPerPoint ?? 10} جنيه)`
                      : `Collect ${firstOffer.requiredVisits ?? 100} pts for ${localizedRewardTitle}`
                    : isAr
                      ? `بعد ${firstOffer.requiredVisits ?? 6} زيارات، ${localizedRewardTitle}`
                      : `After ${firstOffer.requiredVisits ?? 6} visits, get ${localizedRewardTitle}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm" className="min-h-[40px]">
                <Link href={`/merchant/cards/${firstProgram.id}/editor`}>
                  <CreditCard className="h-4 w-4" />
                  <span>
                    {firstProgram.status === "PAUSED"
                      ? isAr
                        ? "شغّله تاني"
                        : "Resume Program"
                      : isAr
                        ? "عدّل الكارت"
                        : "Edit Card"}
                  </span>
                </Link>
              </Button>
              <Button asChild variant="primary" size="sm" className="min-h-[40px]">
                <Link href="/merchant/qr-studio">
                  <QrCode className="h-4 w-4" />
                  <span>{isAr ? "اعرض كود الاشتراك" : "Show Join QR"}</span>
                </Link>
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="p-6 border-[#6555DC]/20 bg-white text-center space-y-3">
          <h2 className="text-base font-bold text-[#171D2B]">
            {isAr ? "لسه معملتش برنامج مكافآت." : "You haven't created a rewards program yet."}
          </h2>
          <p className="text-xs text-[#5C6378] max-w-md mx-auto">
            {isAr
              ? "ابدأ بحاجة بسيطة تخلي زباينك عندهم سبب يرجعوا."
              : "Start with something simple that gives customers a reason to come back."}
          </p>
          <Button asChild variant="primary">
            <Link href="/merchant/cards/new">
              <Plus className="h-4 w-4" />
              <span>{isAr ? "اعمل أول برنامج" : "Create First Program"}</span>
            </Link>
          </Button>
        </Card>
      )}

      {/* 4 Primary Business KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {primaryKpis.map((m) => {
          const Icon = m.icon;
          return (
            <Card key={m.label} className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#5C6378] truncate">{m.label}</p>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6555DC]/10 text-[#6555DC]">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2.5 text-2xl font-bold tracking-tight text-[#171D2B] tabular-nums">
                {m.value}
              </p>
              <p className="mt-1 text-[11px] text-[#5C6378] truncate">{m.sub}</p>
            </Card>
          );
        })}
      </div>

      {/* Recent Authorized Activity */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#171D2B]">
            {isAr ? "حركة زباينك" : "Recent Activity"}
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/merchant/visits">{isAr ? "سجل الزيارات" : "Visit History"}</Link>
          </Button>
        </div>

        {!recentLedger || recentLedger.length === 0 ? (
          <p className="text-xs text-[#5C6378]">
            {isAr
              ? "لسه مفيش زيارات اتسجلت. امسح كود أول زبون عشان تبدأ."
              : "No visits recorded yet. Scan a customer code to get started."}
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
