"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Lock,
  MessageSquare,
  QrCode,
  ScanLine,
  Sparkles,
  Store,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  MILESTONE_DEFINITIONS,
  type ActivationMilestoneKey,
  type ActivationSummary,
} from "@/lib/activation/milestones";
import type { BusinessActivationGuidance } from "@/lib/loyalty/activation-guidance";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

interface ActivationDashboardProps {
  locale: AppLocale;
  businessName: string;
  operational: boolean;
  subscriptionStatus: string;
  summary: ActivationSummary;
  guidance: BusinessActivationGuidance;
}

const CORE_SETUP_STEPS: Array<{
  key: ActivationMilestoneKey;
  labelAr: string;
  labelEn: string;
}> = [
  {
    key: "SUBSCRIPTION_ACTIVATED",
    labelAr: "فعّل اشتراكك",
    labelEn: "Activate subscription",
  },
  {
    key: "PROGRAM_PUBLISHED",
    labelAr: "شغّل البرنامج",
    labelEn: "Activate program",
  },
  {
    key: "ENROLLMENT_QR_GENERATED",
    labelAr: "خد كود الاشتراك",
    labelEn: "Get join QR code",
  },
  {
    key: "FIRST_CUSTOMER_REGISTERED",
    labelAr: "أول زبون يشترك",
    labelEn: "Enroll first customer",
  },
  {
    key: "FIRST_VALID_VISIT_RECORDED",
    labelAr: "احسب أول زيارة",
    labelEn: "Record first visit",
  },
];

function formatCoreRemainingMessage(remainingCore: number, isAr: boolean): string {
  if (remainingCore <= 0) {
    return isAr ? "برنامجك شغال وجاهز يستقبل عملاء" : "Ready for live customer visits";
  }
  if (remainingCore === 1) {
    return isAr
      ? "باقي خطوة واحدة على استقبال عملاء محلك."
      : "1 step left to start welcoming customers.";
  }
  if (remainingCore === 2) {
    return isAr
      ? "خطوتين وهنبدأ نسجل عملاء محلك."
      : "2 steps left until you enroll customers.";
  }
  return isAr
    ? `باقي ${remainingCore} خطوات على تشغيل برنامج محلك.`
    : `${remainingCore} steps left to launch your loyalty program.`;
}

export function ActivationDashboard({
  locale,
  businessName,
  operational,
  subscriptionStatus,
  summary,
  guidance,
}: ActivationDashboardProps) {
  const isAr = locale === "ar";
  const ActionArrow = isAr ? ArrowLeft : ArrowRight;
  const [expanded, setExpanded] = React.useState(!summary.isFullyActivated);
  const [showAllDetails, setShowAllDetails] = React.useState(false);

  const completedCoreCount = CORE_SETUP_STEPS.filter((s) =>
    Boolean(summary.achievedMap[s.key]),
  ).length;
  const remainingCore = CORE_SETUP_STEPS.length - completedCoreCount;
  const corePercent = Math.round((completedCoreCount / CORE_SETUP_STEPS.length) * 100);

  // Progressive replacement: once first valid visit is recorded, collapse into a sleek operational bar
  if (summary.isFullyActivated && !expanded) {
    return (
      <Card className="p-4 border-[#123E5C]/15 bg-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#16805D]/10 text-[#16805D]">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-bold text-[#142431]">
                {isAr
                  ? `برنامج ${businessName} يعمل بنجاح`
                  : `${businessName} is Live & Recording Visits`}
              </p>
              <Badge variant="success">
                {completedCoreCount}/{CORE_SETUP_STEPS.length}
              </Badge>
            </div>
            <p className="text-xs text-[#526575]">
              {summary.nextMilestone
                ? isAr
                  ? `الهدف التالي: ${summary.nextMilestone.labelAr}`
                  : `Next milestone: ${summary.nextMilestone.labelEn}`
                : isAr
                  ? "اكتملت جميع خطوات التشغيل الأولى!"
                  : "All setup milestones achieved!"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="primary">
            <Link href="/merchant/scanner">
              <ScanLine className="h-4 w-4" />
              <span>{isAr ? "امسح كود زبون" : "Scan Customer Code"}</span>
            </Link>
          </Button>
          <Button size="sm" variant="outline" onClick={() => setExpanded(true)}>
            <span>{isAr ? "خطوات الإعداد" : "Setup Steps"}</span>
            <ChevronDown className="h-4 w-4" />
          </Button>
        </div>
      </Card>
    );
  }

  const nextTitle = summary.nextMilestone
    ? isAr
      ? summary.nextMilestone.labelAr
      : summary.nextMilestone.labelEn
    : isAr
      ? "كل حاجة جاهزة"
      : "Setup Complete";

  const nextHelp = summary.nextMilestone
    ? isAr
      ? summary.nextMilestone.helpAr
      : summary.nextMilestone.helpEn
    : "";

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden border-[#6555DC]/20 bg-[#171D2B] text-white p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E4AD45]/20 border border-[#E4AD45]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#E4AD45]">
                <Sparkles className="h-3 w-3" />
                {formatCoreRemainingMessage(remainingCore, isAr)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                <Store className="h-3 w-3" />
                {isAr ? guidance.labelAr : guidance.labelEn}
              </span>
              {!operational && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                  <Lock className="h-3 w-3" />
                  {subscriptionStatus === "PENDING_PAYMENT"
                    ? isAr
                      ? "بانتظار مراجعة الدفع"
                      : "Payment Under Review"
                    : isAr
                      ? "بانتظار التفعيل"
                      : "Pending Activation"}
                </span>
              )}
            </div>

            <h2 className="text-xl font-bold tracking-tight">
              {isAr
                ? `الخطوة التالية: ${nextTitle}`
                : `Next step: ${nextTitle}`}
            </h2>
            <p className="text-xs text-slate-200 leading-relaxed">{nextHelp}</p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <p className="text-xs font-semibold text-[#E4AD45] tabular-nums">
              {isAr
                ? `${completedCoreCount} من ${CORE_SETUP_STEPS.length} خطوات مكتملة`
                : `${completedCoreCount} of ${CORE_SETUP_STEPS.length} steps complete`}
            </p>

            <div className="flex items-center gap-2">
              <Button asChild variant="gold" size="lg" className="font-bold">
                <Link href={summary.nextActionHref}>
                  <span>
                    {isAr ? summary.nextActionLabelAr : summary.nextActionLabelEn}
                  </span>
                  <ActionArrow className="h-4 w-4" />
                </Link>
              </Button>

              {summary.isFullyActivated && (
                <Button
                  size="sm"
                  variant="outline"
                  className="border-white/20 bg-white/10 text-white hover:bg-white/20"
                  onClick={() => setExpanded(false)}
                >
                  <ChevronUp className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Compact 5-step operational setup checklist */}
        <div className="mt-5 space-y-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-[#E4AD45] transition-all duration-300"
              style={{ width: `${Math.max(8, corePercent)}%` }}
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
            {CORE_SETUP_STEPS.map((step, idx) => {
              const done = Boolean(summary.achievedMap[step.key]);
              return (
                <div
                  key={step.key}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${
                    done
                      ? "bg-[#16805D]/25 text-white border border-emerald-400/30"
                      : "bg-white/8 text-slate-200 border border-white/10"
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#E4AD45]" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-slate-300/70" />
                  )}
                  <span className="truncate font-medium">
                    {idx + 1}. {isAr ? step.labelAr : step.labelEn}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Collapsible Full Milestones & Cashier Guide (secondary so dashboard stays calm) */}
      <Card className="p-4 bg-white">
        <button
          type="button"
          onClick={() => setShowAllDetails((v) => !v)}
          className="flex w-full items-center justify-between text-xs font-bold text-[#142431] cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#123E5C]" />
            <span>
              {isAr
                ? `عرض كل تفاصيل التفعيل وتعليمات الكاشير (${summary.completedCount}/${summary.totalCount})`
                : `View full milestones & cashier counter guide (${summary.completedCount}/${summary.totalCount})`}
            </span>
          </span>
          {showAllDetails ? (
            <ChevronUp className="h-4 w-4 text-[#526575]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#526575]" />
          )}
        </button>

        {showAllDetails && (
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#E2E8F0] pt-4 lg:grid-cols-3">
            <div className="lg:col-span-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {MILESTONE_DEFINITIONS.map((m) => {
                const achieved = Boolean(summary.achievedMap[m.key]);
                const lockedByPlan = m.requiresPaidSubscription && !operational && !achieved;
                return (
                  <div
                    key={m.key}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-xs ${
                      achieved
                        ? "border-[#16805D]/30 bg-[#16805D]/5"
                        : lockedByPlan
                          ? "border-amber-200/80 bg-amber-50/40"
                          : "border-slate-200 bg-slate-50/60"
                    }`}
                  >
                    {achieved ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16805D] mt-0.5" />
                    ) : lockedByPlan ? (
                      <Lock className="h-4 w-4 shrink-0 text-[#B7791F] mt-0.5" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-[#526575] mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-[#142431]">
                        {m.step}. {isAr ? m.labelAr : m.labelEn}
                      </p>
                      <p className="text-[11px] text-[#526575] truncate">
                        {lockedByPlan
                          ? isAr
                            ? "يتطلب تفعيل الاشتراك (٣٠٠ ج.م/شهر)"
                            : "Requires active subscription (300 EGP/mo)"
                          : isAr
                            ? m.helpAr
                            : m.helpEn}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8F9FB] p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-bold text-[#142431]">
                  {isAr ? "توصيات نشاطك" : "Recommended Setup"}
                </p>
                <Badge variant="gold">
                  {isAr ? `${guidance.recommendedStamps} زيارات` : `${guidance.recommendedStamps} Visits`}
                </Badge>
              </div>
              <div>
                <p className="font-semibold text-[#142431] flex items-center gap-1">
                  <QrCode className="h-3.5 w-3.5 text-[#123E5C]" />
                  {isAr ? "تسجيل العملاء:" : "Customer Enrollment:"}
                </p>
                <p className="text-[#526575] mt-0.5 leading-relaxed">
                  {isAr ? guidance.customerEnrollTipAr : guidance.customerEnrollTipEn}
                </p>
              </div>
              <div className="border-t border-[#E2E8F0] pt-2">
                <p className="font-semibold text-[#142431] flex items-center gap-1">
                  <ScanLine className="h-3.5 w-3.5 text-[#16805D]" />
                  {isAr ? "عبارة الكاشير:" : "Cashier Script:"}
                </p>
                <p className="text-[#526575] mt-0.5 leading-relaxed">
                  {isAr ? guidance.cashierScriptAr : guidance.cashierScriptEn}
                </p>
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
