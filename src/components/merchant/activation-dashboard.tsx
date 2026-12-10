"use client";

import * as React from "react";
import Link from "next/link";
import {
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

export function ActivationDashboard({
  locale,
  businessName,
  operational,
  subscriptionStatus,
  summary,
  guidance,
}: ActivationDashboardProps) {
  const isAr = locale === "ar";
  const [expanded, setExpanded] = React.useState(!summary.isFullyActivated);
  const [showInstructions, setShowInstructions] = React.useState(false);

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
                {summary.completedCount}/{summary.totalCount}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              {summary.nextMilestone
                ? isAr
                  ? `الهدف التالي: ${summary.nextMilestone.labelAr}`
                  : `Next milestone: ${summary.nextMilestone.labelEn}`
                : isAr
                  ? "اكتملت جميع معالم التفعيل الأولى!"
                  : "All 12 first-value milestones achieved!"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="primary">
            <Link href="/merchant/scanner">
              <ScanLine className="h-4 w-4" />
              <span>{isAr ? "فتح ماسح الكاشير" : "Open Scanner"}</span>
            </Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setExpanded(true)}
          >
            <span>{isAr ? "عرض المعالم" : "View Milestones"}</span>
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
      ? "تم إكمال الإعداد"
      : "Setup Complete";

  const nextHelp = summary.nextMilestone
    ? isAr
      ? summary.nextMilestone.helpAr
      : summary.nextMilestone.helpEn
    : "";

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden border-[#123E5C]/20 bg-gradient-to-br from-[#123E5C] via-[#142431] to-[#123E5C] text-white p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E4AD45]/20 border border-[#E4AD45]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#E4AD45]">
                <Sparkles className="h-3 w-3" />
                {isAr ? "محرك التفعيل والقيمة الأولى" : "First-Value Activation"}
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
                      ? "وضع المسودة المجانية"
                      : "Free Draft Mode"}
                </span>
              )}
            </div>

            <h2 className="text-xl font-bold tracking-tight">
              {isAr
                ? `أهلاً بك يا ${businessName} — لنصل لأول عميل عائد`
                : `Welcome, ${businessName} — Let’s reach your first repeat visit`}
            </h2>
            <p className="text-xs text-slate-200 leading-relaxed">
              {isAr
                ? `الإجراء الموصى به الآن: ${nextTitle}. ${nextHelp}`
                : `Next recommended action: ${nextTitle}. ${nextHelp}`}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <div className="text-start lg:text-end">
              <p className="text-xs text-slate-300">
                {isAr
                  ? `أنجزت ${summary.completedCount} من ${summary.totalCount} معلم (${summary.percentComplete}%)`
                  : `${summary.completedCount} of ${summary.totalCount} milestones (${summary.percentComplete}%)`}
              </p>
              <p className="text-[11px] text-[#E4AD45] font-medium">
                {summary.remainingSetupSteps > 0
                  ? isAr
                    ? `متبقي ${summary.remainingSetupSteps} خطوات للإطلاق`
                    : `${summary.remainingSetupSteps} setup step(s) left to launch`
                  : isAr
                    ? "جاهز لاستقبال العملاء والزيارات"
                    : "Ready for live customer visits"}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                asChild
                variant="gold"
                size="sm"
                className="font-bold"
              >
                <Link href={summary.nextActionHref}>
                  <span>
                    {isAr ? summary.nextActionLabelAr : summary.nextActionLabelEn}
                  </span>
                  <ArrowRight className="h-4 w-4" />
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

        {/* Progress Bar */}
        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-[#E4AD45] transition-all duration-500"
            style={{ width: `${Math.max(6, summary.percentComplete)}%` }}
          />
        </div>
      </Card>

      {/* 12 Backend-Verified Milestones + Category Guidance */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#142431]">
                {isAr ? "مسار التفعيل (محسوب تلقائياً من البيانات)" : "Activation Milestones (Backend-Verified)"}
              </h3>
              <p className="text-xs text-slate-500">
                {isAr
                  ? "تُحدَّث المعالم تلقائياً عند إتمام كل خطوة حقيقية في النظام."
                  : "Milestones unlock automatically from real system records—no manual checkboxes."}
              </p>
            </div>
            <Badge variant="neutral">
              {summary.completedCount}/{summary.totalCount}
            </Badge>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                    <Circle className="h-4 w-4 shrink-0 text-slate-400 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-[#142431]">
                      {m.step}. {isAr ? m.labelAr : m.labelEn}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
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
        </Card>

        {/* Contextual Business Guidance & Counter Instructions */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#142431]">
              {isAr ? "توصيات نشاطك" : "Recommended for Your Business"}
            </h3>
            <Badge variant="gold">
              {isAr ? `${guidance.recommendedStamps} زيارات` : `${guidance.recommendedStamps} Visits`}
            </Badge>
          </div>

          <div className="space-y-2.5 text-xs text-slate-600">
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <p className="font-semibold text-[#142431]">
                {isAr ? "المكافأة المقترحة" : "Suggested Reward"}
              </p>
              <p className="mt-0.5">
                {isAr ? guidance.rewardExampleAr : guidance.rewardExampleEn}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {isAr
                  ? `متوسط دورة عودة العميل: ~${guidance.expectedVisitCycleDays} يوم`
                  : `Expected repeat visit cycle: ~${guidance.expectedVisitCycleDays} days`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowInstructions((v) => !v)}
              className="w-full flex items-center justify-between rounded-xl border border-[#123E5C]/20 bg-[#123E5C]/5 px-3 py-2 text-xs font-semibold text-[#123E5C] hover:bg-[#123E5C]/10 transition-colors"
            >
              <span className="flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5" />
                {isAr ? "تعليمات الكاشير وتسجيل العملاء" : "Cashier & Customer Counter Guide"}
              </span>
              {showInstructions ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            {showInstructions && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-relaxed">
                <div>
                  <p className="font-bold text-[#142431] flex items-center gap-1">
                    <QrCode className="h-3 w-3 text-[#123E5C]" />
                    {isAr ? "وضع رمز التسجيل:" : "Customer Registration:"}
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    {isAr ? guidance.customerEnrollTipAr : guidance.customerEnrollTipEn}
                  </p>
                </div>
                <div className="border-t border-slate-100 pt-2">
                  <p className="font-bold text-[#142431] flex items-center gap-1">
                    <ScanLine className="h-3 w-3 text-[#16805D]" />
                    {isAr ? "عبارة الكاشير:" : "Cashier Script:"}
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    {isAr ? guidance.cashierScriptAr : guidance.cashierScriptEn}
                  </p>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
