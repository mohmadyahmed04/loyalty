"use client";

import * as React from "react";
import { AlertTriangle, Calculator, Info } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { calculateRewardEconomics } from "@/lib/analytics/roi";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

interface RoiSimulatorProps {
  locale: AppLocale;
  initialRequiredVisits?: number;
  onChangeRequiredVisits?: (visits: number) => void;
}

export function RoiSimulator({
  locale,
  initialRequiredVisits = 6,
  onChangeRequiredVisits,
}: RoiSimulatorProps) {
  const isAr = locale === "ar";
  const [subscriptionCostEgp] = React.useState(300);
  const [avgBillStr, setAvgBillStr] = React.useState("150");
  const [marginStr, setMarginStr] = React.useState("55");
  const [rewardCostStr, setRewardCostStr] = React.useState("40");
  const [localRequiredVisits, setLocalRequiredVisits] = React.useState(initialRequiredVisits);
  const [assumedExtraStr, setAssumedExtraStr] = React.useState("20");
  const [baselineShareStr, setBaselineShareStr] = React.useState("20");

  const requiredVisits = onChangeRequiredVisits ? initialRequiredVisits : localRequiredVisits;

  const economics = React.useMemo(
    () =>
      calculateRewardEconomics({
        avgBillEgp: avgBillStr.trim() === "" ? null : Number(avgBillStr),
        contributionMarginPct: marginStr.trim() === "" ? null : Number(marginStr),
        rewardCostEgp: rewardCostStr.trim() === "" ? null : Number(rewardCostStr),
        requiredVisits,
        assumedAdditionalPurchases:
          assumedExtraStr.trim() === "" ? 0 : Number(assumedExtraStr),
        subscriptionCostEgp,
        baselineReturnSharePct:
          baselineShareStr.trim() === "" ? 0 : Number(baselineShareStr),
      }),
    [
      avgBillStr,
      marginStr,
      rewardCostStr,
      requiredVisits,
      assumedExtraStr,
      subscriptionCostEgp,
      baselineShareStr,
    ],
  );

  return (
    <Card className="p-5 space-y-4 border-[#123E5C]/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-[#123E5C]" />
          <h3 className="text-sm font-bold text-[#142431]">
            {isAr
              ? "محاكي العائد واقتصاديات المكافأة (تقديري)"
              : "Reward Economics & ROI Simulator (Hypothetical)"}
          </h3>
        </div>
        <Badge variant="gold">
          {isAr ? "محاكاة افتراضية" : "Simulation Only"}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label className="text-[11px]">
            {isAr ? "اشتراك Recall (ج.م/شهر)" : "Recall Fee (EGP/mo)"}
          </Label>
          <Input type="number" value={subscriptionCostEgp} disabled className="bg-slate-50" />
        </div>

        <div className="space-y-1">
          <Label className="text-[11px]">
            {isAr ? "متوسط الفاتورة (ج.م)" : "Average Bill (EGP)"}
          </Label>
          <Input
            type="number"
            min={0}
            value={avgBillStr}
            onChange={(e) => setAvgBillStr(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-[11px]">
            {isAr ? "هامش الربح (%)" : "Contribution Margin (%)"}
          </Label>
          <Input
            type="number"
            min={0}
            max={100}
            value={marginStr}
            onChange={(e) => setMarginStr(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-[11px]">
            {isAr ? "تكلفة المكافأة (ج.م)" : "Reward Cost (EGP)"}
          </Label>
          <Input
            type="number"
            min={0}
            value={rewardCostStr}
            onChange={(e) => setRewardCostStr(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-[11px]">
            {isAr ? "الزيارات للمكافأة" : "Visits per Reward"}
          </Label>
          <Input
            type="number"
            min={2}
            max={30}
            value={requiredVisits}
            onChange={(e) => {
              const v = Math.min(30, Math.max(2, Number(e.target.value) || 2));
              if (onChangeRequiredVisits) {
                onChangeRequiredVisits(v);
              } else {
                setLocalRequiredVisits(v);
              }
            }}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-[11px]">
            {isAr ? "زيارات إضافية مفترضة/شهر" : "Assumed Extra Visits/mo"}
          </Label>
          <Input
            type="number"
            min={0}
            value={assumedExtraStr}
            onChange={(e) => setAssumedExtraStr(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-[11px]">
          {isAr
            ? "نسبة المكافآت لعملاء كانوا هيرجعوا بدون برنامج (%) — تقديري"
            : "Baseline Returners Receiving Rewards (%) — Cannibalization Estimate"}
        </Label>
        <Input
          type="number"
          min={0}
          max={90}
          value={baselineShareStr}
          onChange={(e) => setBaselineShareStr(e.target.value)}
        />
      </div>

      {economics.warningEn && (
        <div
          className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
            economics.isNegativeContribution
              ? "border-rose-300 bg-rose-50 text-rose-900"
              : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{isAr ? economics.warningAr : economics.warningEn}</span>
        </div>
      )}

      {economics.hasCompleteFinancialInputs && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 pt-1">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">
              {isAr ? "ربح الزيارة قبل المكافأة" : "Pre-Reward Contrib."}
            </p>
            <p className="mt-1 text-base font-bold text-[#142431] tabular-nums">
              {economics.contributionPerPurchaseEgp} EGP
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">
              {isAr ? "صافي ربح الزيارة الإضافية" : "Net Contrib. / Visit"}
            </p>
            <p
              className={`mt-1 text-base font-bold tabular-nums ${
                economics.isNegativeContribution ? "text-rose-600" : "text-[#16805D]"
              }`}
            >
              {economics.netContributionPerAdditionalPurchaseEgp} EGP
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">
              {isAr ? "نقطة التعادل التقديرية" : "Est. Break-Even"}
            </p>
            <p className="mt-1 text-base font-bold text-[#142431] tabular-nums">
              {economics.breakEvenAdditionalPurchases !== null
                ? isAr
                  ? `${economics.breakEvenAdditionalPurchases} زيارة`
                  : `${economics.breakEvenAdditionalPurchases} visits`
                : "N/A"}
            </p>
          </div>

          <div className="rounded-xl border border-[#123E5C]/20 bg-[#123E5C]/5 p-3">
            <p className="text-[11px] text-[#123E5C]">
              {isAr ? "صافي شهري افتراضي" : "Hypothetical Net/mo"}
            </p>
            <p
              className={`mt-1 text-base font-bold tabular-nums ${
                (economics.estimatedIncrementalMonthlyContributionEgp ?? 0) >= 0
                  ? "text-[#16805D]"
                  : "text-rose-600"
              }`}
            >
              {economics.estimatedIncrementalMonthlyContributionEgp} EGP
            </p>
          </div>
        </div>
      )}

      <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
        <span>
          {isAr
            ? "تنبيه: جميع الأرقام أعلاه هي محاكاة افتراضية مبنية على مدخلاتك التقديرية وليست أرباحاً مضمونة أو مُحققة."
            : "Disclaimer: All outputs are hypothetical estimates based on your assumptions—not guaranteed or observed profit."}
        </span>
      </p>
    </Card>
  );
}
