"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Award,
  Calendar,
  Download,
  Gift,
  Info,
  Lightbulb,
  Lock,
  Printer,
  Repeat,
  Users,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import type {
  ActionInsight,
  CustomerSegmentSummary,
  RetentionMetricsOutput,
  RetentionRangeKey,
} from "@/lib/analytics/retention";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

export interface SegmentCustomerPreview {
  id: string;
  first_name: string;
  last_name: string | null;
  phone_e164?: string | null;
  phone_masked: string;
  marketing_consent: boolean;
}

interface RetentionValueDashboardProps {
  locale: AppLocale;
  organizationName: string;
  operational: boolean;
  subscriptionStatus: string;
  range: RetentionRangeKey;
  metrics: RetentionMetricsOutput;
  segments: CustomerSegmentSummary[];
  insights: ActionInsight[];
  customerLookup: Record<string, SegmentCustomerPreview>;
}

export function RetentionValueDashboard({
  locale,
  organizationName,
  operational,
  subscriptionStatus,
  range,
  metrics,
  segments,
  insights,
  customerLookup,
}: RetentionValueDashboardProps) {
  const isAr = locale === "ar";
  const [selectedSegmentKey, setSelectedSegmentKey] =
    React.useState<CustomerSegmentSummary["key"]>("one_visit_away");

  const isNewMerchant =
    metrics.totalConfirmedVisitsAllTime === 0 && metrics.totalRegisteredCustomers < 3;

  const activeSegment =
    segments.find((s) => s.key === selectedSegmentKey) ?? segments[0];

  function handleDownloadMonthlyReport() {
    const lines = [
      `# ${organizationName} — Monthly Value Report (${range.toUpperCase()})`,
      `Generated: ${new Date().toISOString()}`,
      `Subscription Status: ${subscriptionStatus}`,
      "",
      "## Measured Loyalty Activity",
      `- Total Registered Customers: ${metrics.totalRegisteredCustomers}`,
      `- New Customers (${range}): ${metrics.newCustomersInPeriod}`,
      `- Customers with Qualifying Visits (${range}): ${metrics.customersWithQualifyingVisitsInPeriod}`,
      `- Confirmed Visits (${range}): ${metrics.confirmedVisitsInPeriod}`,
      `- Returning Customers (2+ visits): ${metrics.returningCustomers}`,
      `- 1st-to-2nd Visit Conversion (Mature Cohort >= ${metrics.matureCohortAgeDays}d): ${metrics.firstToSecondVisitConversionPct ?? "N/A"}%`,
      `- Repeat Visit Rate: ${metrics.repeatVisitRatePct}%`,
      `- Avg Visit Frequency: ${metrics.averageVisitFrequency}`,
      `- Avg Days Between Visits: ${metrics.averageDaysBetweenVisits ?? "N/A"}`,
      `- Rewards Earned (${range}): ${metrics.rewardsEarnedInPeriod}`,
      `- Rewards Redeemed (${range}): ${metrics.rewardsRedeemedInPeriod}`,
      `- Eligible for Reward Now: ${metrics.customersEligibleForRewards}`,
      `- 1 Visit Away from Reward: ${metrics.customersOneVisitAway}`,
      `- Potentially Inactive (>${metrics.inactivityThresholdDays}d): ${metrics.potentiallyInactiveCustomers}`,
      "",
      "## Recommended Actions",
      ...insights.map((ins) => `- ${ins.whatHappenedEn} -> ${ins.recommendedActionEn}`),
      "",
      "## Data Limitations & Attribution",
      "- Recorded visits are not verified monetary purchases unless purchase_amount is recorded.",
      "- Recall measures observed repeat visits and does not claim causation for all returning visits.",
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `recall-value-report-${range}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const kpiCards = [
    {
      label: isAr ? "إجمالي العملاء المسجلين" : "Total Registered Customers",
      value: metrics.totalRegisteredCustomers,
      sub: isAr ? `+${metrics.newCustomersInPeriod} جديد في الفترة` : `+${metrics.newCustomersInPeriod} new in ${range}`,
      icon: Users,
    },
    {
      label: isAr ? "عملاء بزيارات مؤكدة" : "Customers w/ Qualifying Visits",
      value: metrics.customersWithQualifyingVisitsInPeriod,
      sub: isAr ? `${metrics.confirmedVisitsInPeriod} زيارة مؤكدة` : `${metrics.confirmedVisitsInPeriod} confirmed visits`,
      icon: Activity,
    },
    {
      label: isAr ? "العملاء العائدون" : "Returning Customers",
      value: metrics.returningCustomers,
      sub: isAr ? "زيارتان مؤكدتان فأكثر" : "2+ confirmed visits",
      icon: Repeat,
    },
    {
      label: isAr ? "تحويل الزيارة ١ ← ٢ (ناضج)" : "1st→2nd Visit Conv. (Mature)",
      value:
        metrics.firstToSecondVisitConversionPct !== null
          ? `${metrics.firstToSecondVisitConversionPct}%`
          : "—",
      sub: isAr
        ? `عينة ≥ ${metrics.matureCohortAgeDays} يوم (${metrics.matureCohortSize} عميل)`
        : `Cohort ≥ ${metrics.matureCohortAgeDays}d (${metrics.matureCohortSize} cust.)`,
      icon: Repeat,
    },
    {
      label: isAr ? "معدل الزيارات المتكررة" : "Repeat Visit Rate",
      value: `${metrics.repeatVisitRatePct}%`,
      sub: isAr ? "من العملاء ذوي الزيارة المؤكدة" : "Returning / visited customers",
      icon: Activity,
    },
    {
      label: isAr ? "متوسط تكرار الزيارات" : "Avg. Visit Frequency",
      value: metrics.averageVisitFrequency,
      sub:
        metrics.averageDaysBetweenVisits !== null
          ? isAr
            ? `متوسط الفاصل: ${metrics.averageDaysBetweenVisits} يوم`
            : `Avg gap: ${metrics.averageDaysBetweenVisits} days`
          : isAr
            ? "بانتظار زيارات متكررة"
            : "Awaiting repeat gaps",
      icon: Calendar,
    },
    {
      label: isAr ? "على بُعد زيارة من المكافأة" : "1 Visit Away from Reward",
      value: metrics.customersOneVisitAway,
      sub: isAr ? "فرصة عودة سريعة" : "High-intent returners",
      icon: Gift,
    },
    {
      label: isAr ? "مؤهلون لمكافأة حالياً" : "Eligible for Rewards",
      value: metrics.customersEligibleForRewards,
      sub: isAr
        ? `${metrics.rewardsEarnedInPeriod} مكتسبة • ${metrics.rewardsRedeemedInPeriod} مستبدلة`
        : `${metrics.rewardsEarnedInPeriod} earned • ${metrics.rewardsRedeemedInPeriod} redeemed`,
      icon: Award,
    },
    {
      label: isAr ? "خمول محتمل" : "Potentially Inactive",
      value: metrics.potentiallyInactiveCustomers,
      sub: isAr
        ? `لم يزر منذ +${metrics.inactivityThresholdDays} يوم`
        : `No visit in >${metrics.inactivityThresholdDays} days`,
      icon: AlertTriangle,
    },
  ];

  // Expired / Suspended State: Permitted historical summary + contextual renewal prompt
  if (!operational) {
    return (
      <div className="space-y-6">
        <Card className="p-6 border-amber-300 bg-amber-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#B7791F]" />
              <h2 className="text-base font-bold text-[#142431]">
                {isAr
                  ? "تحليلات الاحتفاظ المتقدمة متوقفة لانتهاء الاشتراك"
                  : "Detailed Retention Segments Locked — Subscription Inactive"}
              </h2>
            </div>
            <p className="text-xs text-slate-700">
              {isAr
                ? "ملخصك التاريخي محفوظ بالكامل. جدّد اشتراكك للوصول إلى شرائح العملاء ومركز الإجراءات والتقارير."
                : "Your historical totals remain preserved. Renew your Starter subscription to unlock customer segments, Action Center, and live reports."}
            </p>
          </div>
          <Button asChild variant="primary" size="sm" className="shrink-0">
            <Link href="/merchant/subscription">
              {isAr ? "تجديد الاشتراك" : "Renew Subscription"}
            </Link>
          </Button>
        </Card>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="p-5">
            <p className="text-xs text-slate-500">{isAr ? "إجمالي العملاء المسجلين" : "Historical Customers"}</p>
            <p className="mt-2 text-2xl font-bold text-[#142431] tabular-nums">
              {metrics.totalRegisteredCustomers}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">{isAr ? "إجمالي الزيارات المؤكدة" : "Historical Confirmed Visits"}</p>
            <p className="mt-2 text-2xl font-bold text-[#142431] tabular-nums">
              {metrics.totalConfirmedVisitsAllTime}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">{isAr ? "العملاء العائدون" : "Historical Returning Customers"}</p>
            <p className="mt-2 text-2xl font-bold text-[#142431] tabular-nums">
              {metrics.returningCustomers}
            </p>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* New Merchant Insufficient-Data Guidance */}
      {isNewMerchant && (
        <Card className="p-5 border-[#123E5C]/20 bg-[#123E5C]/5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Badge variant="indigo">
              {isAr ? "بانتظار البيانات التشغيلية" : "Insufficient Data Yet"}
            </Badge>
            <h2 className="text-sm font-bold text-[#142431]">
              {isAr
                ? "ستظهر تحليلات الاحتفاظ بدقة بمجرد تسجيل أول زيارات عملائك"
                : "Retention insights will populate once your first customer visits are recorded"}
            </h2>
            <p className="text-xs text-slate-600">
              {isAr
                ? "شارك رمز QR التسجيل مع عملائك وامسح أول زيارة من ماسح الكاشير."
                : "Share your Program QR with customers and scan their first visit in the Staff Scanner."}
            </p>
          </div>
          <Button asChild size="sm" variant="primary">
            <Link href="/merchant/scanner">
              {isAr ? "فتح ماسح الكاشير" : "Open Staff Scanner"}
            </Link>
          </Button>
        </Card>
      )}

      {/* 9 Retention KPI Cards (covering all 13 metrics) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpiCards.map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label} className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">{k.label}</p>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#123E5C]/8 text-[#123E5C]">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-[#142431] tabular-nums">
                {k.value}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">{k.sub}</p>
            </Card>
          );
        })}
      </div>

      {/* Action Center & Customer Segments */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Action Center */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-[#E4AD45]" />
              <h2 className="text-base font-bold text-[#142431]">
                {isAr ? "مركز الإجراءات المقترحة" : "Retention Action Center"}
              </h2>
            </div>
            <Badge variant="neutral">{insights.length}</Badge>
          </div>

          {insights.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              {isAr
                ? "لا توجد تنبيهات حالياً — استمر في تسجيل زيارات العملاء بانتظام."
                : "No urgent alerts right now—keep recording customer visits consistently."}
            </p>
          ) : (
            <div className="space-y-3">
              {insights.map((ins) => (
                <div
                  key={ins.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-[#142431]">
                      {isAr ? ins.whatHappenedAr : ins.whatHappenedEn}
                    </p>
                    <Badge
                      variant={
                        ins.severity === "attention"
                          ? "warning"
                          : ins.severity === "opportunity"
                            ? "success"
                            : "neutral"
                      }
                    >
                      {isAr ? ins.supportingDataAr : ins.supportingDataEn}
                    </Badge>
                  </div>
                  <p className="text-slate-600">
                    <span className="font-semibold text-slate-800">
                      {isAr ? "لماذا يهم: " : "Why it matters: "}
                    </span>
                    {isAr ? ins.whyItMattersAr : ins.whyItMattersEn}
                  </p>
                  <p className="text-[#123E5C] font-medium">
                    <span className="font-bold">
                      {isAr ? "الإجراء المقترح: " : "Recommended action: "}
                    </span>
                    {isAr ? ins.recommendedActionAr : ins.recommendedActionEn}
                  </p>
                  {ins.segmentKey !== "all_customers" && (
                    <button
                      type="button"
                      onClick={() => setSelectedSegmentKey(ins.segmentKey as CustomerSegmentSummary["key"])}
                      className="text-[11px] font-semibold text-[#123E5C] underline hover:text-[#0E314A]"
                    >
                      {isAr ? "عرض هذه الشريحة ←" : "Inspect this customer segment →"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Authorized Customer Segment Views */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#142431]">
              {isAr ? "شرائح العملاء" : "Customer Segment Views"}
            </h2>
            <Button asChild size="sm" variant="ghost">
              <Link href="/merchant/customers">
                {isAr ? "كل العملاء" : "All Customers"}
              </Link>
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {segments.map((seg) => (
              <button
                key={seg.key}
                type="button"
                onClick={() => setSelectedSegmentKey(seg.key)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  selectedSegmentKey === seg.key
                    ? "border-[#123E5C] bg-[#123E5C] text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {isAr ? seg.labelAr : seg.labelEn} ({seg.count})
              </button>
            ))}
          </div>

          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {(activeSegment?.customerIds ?? []).slice(0, 15).map((cid) => {
              const cust = customerLookup[cid];
              if (!cust) return null;
              return (
                <div key={cid} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <Link
                      href={`/merchant/customers/${cid}`}
                      className="font-semibold text-[#142431] hover:underline"
                    >
                      {cust.first_name} {cust.last_name ?? ""}
                    </Link>
                    <p className="text-[11px] text-slate-600 font-mono" dir="ltr">
                      {cust.phone_e164 || cust.phone_masked}
                    </p>
                  </div>
                  <Badge variant={cust.marketing_consent ? "success" : "neutral"}>
                    {cust.marketing_consent
                      ? isAr
                        ? "موافقة تسويقية"
                        : "Marketing OK"
                      : isAr
                        ? "بدون موافقة تسويق"
                        : "No Mktg Consent"}
                  </Badge>
                </div>
              );
            })}
            {(activeSegment?.customerIds.length ?? 0) === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">
                {isAr ? "لا يوجد عملاء في هذه الشريحة حالياً." : "No customers in this segment yet."}
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Monthly Value Report */}
      <Card className="p-6 space-y-4 border-[#123E5C]/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge variant="gold">{isAr ? "تقرير القيمة الشهري" : "Monthly Value Report"}</Badge>
            <h2 className="mt-1.5 text-base font-bold text-[#142431]">
              {isAr
                ? `ماذا قدّم Recall لـ ${organizationName}؟`
                : `What value did ${organizationName} receive from Recall?`}
            </h2>
          </div>

          <div className="flex items-center gap-2 print:hidden">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{isAr ? "طباعة التقرير" : "Print"}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={handleDownloadMonthlyReport}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isAr ? "تحميل التقرير" : "Download (.md)"}</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 text-xs">
          <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
            <p className="text-slate-500">{isAr ? "الفترة" : "Reporting Window"}</p>
            <p className="mt-1 font-bold text-[#142431] uppercase">{range}</p>
            <p className="text-[11px] text-slate-500">{subscriptionStatus}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
            <p className="text-slate-500">{isAr ? "النشاط المُسجل (حقيقي)" : "Measured Activity"}</p>
            <p className="mt-1 font-bold text-[#142431] tabular-nums">
              {metrics.confirmedVisitsInPeriod} {isAr ? "زيارة" : "visits"}
            </p>
            <p className="text-[11px] text-slate-500">
              {metrics.weeklyVisitDeltaPct !== null
                ? `${metrics.weeklyVisitDeltaPct >= 0 ? "+" : ""}${metrics.weeklyVisitDeltaPct}% WoW`
                : "—"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
            <p className="text-slate-500">{isAr ? "العملاء العائدون" : "Returning Customers"}</p>
            <p className="mt-1 font-bold text-[#142431] tabular-nums">
              {metrics.returningCustomers} ({metrics.repeatVisitRatePct}%)
            </p>
            <p className="text-[11px] text-slate-500">
              {isAr ? "تحويل ١←٢:" : "1st→2nd:"} {metrics.firstToSecondVisitConversionPct ?? "—"}%
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
            <p className="text-slate-500">{isAr ? "حركة المكافآت" : "Reward Activity"}</p>
            <p className="mt-1 font-bold text-[#142431] tabular-nums">
              {metrics.rewardsRedeemedInPeriod} {isAr ? "مستبدلة" : "redeemed"}
            </p>
            <p className="text-[11px] text-slate-500">
              {metrics.rewardsEarnedInPeriod} {isAr ? "مكتسبة" : "earned"}
            </p>
          </div>
        </div>

        {/* Strict Attribution & Data Limitations */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 flex items-start gap-2">
          <Info className="h-4 w-4 shrink-0 text-[#123E5C] mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-[#142431]">
              {isAr ? "حدود البيانات وقواعد الإسناد" : "Data Limitations & Attribution Notice"}
            </p>
            <p>
              {isAr
                ? "الزيارات المُسجلة تعكس أختاماً مؤكدة ولا تعني فواتير مالية ما لم يتم إدخال قيمة الشراء. كما لا يدّعي Recall أنه السبب الوحيد في جميع الزيارات المتكررة."
                : "Measured activity reflects confirmed loyalty visits—not verified monetary purchases unless purchase amounts are recorded. Recall reports observed repeat behavior without claiming causation for all returning visits."}
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
