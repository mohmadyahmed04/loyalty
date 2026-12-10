"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, Sparkles } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  BUSINESS_ACTIVATION_GUIDANCE,
  type BusinessSubCategory,
} from "@/lib/loyalty/activation-guidance";
import {
  recommendLoyaltyStrategy,
  type ExistingLoyaltyProgramType,
  type LoyaltyObjective,
  type LoyaltyStrategyRecommendation,
} from "@/lib/loyalty/strategy-engine";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

interface StrategyQuestionnaireProps {
  locale: AppLocale;
  initialCategory?: string;
  onApplyRecommendation: (rec: LoyaltyStrategyRecommendation) => void;
}

export function StrategyQuestionnaire({
  locale,
  initialCategory = "coffee_shop",
  onApplyRecommendation,
}: StrategyQuestionnaireProps) {
  const isAr = locale === "ar";
  const [category, setCategory] = React.useState<BusinessSubCategory>(
    (initialCategory in BUSINESS_ACTIVATION_GUIDANCE
      ? initialCategory
      : "coffee_shop") as BusinessSubCategory,
  );
  const [avgBillStr, setAvgBillStr] = React.useState("");
  const [marginStr, setMarginStr] = React.useState("");
  const [revisitStr, setRevisitStr] = React.useState("7");
  const [rewardCostStr, setRewardCostStr] = React.useState("");
  const [currentProgram, setCurrentProgram] =
    React.useState<ExistingLoyaltyProgramType>("none");
  const [objective, setObjective] = React.useState<LoyaltyObjective>(
    "increase_repeat_visits",
  );

  const parsedAvgBill = avgBillStr.trim() === "" ? null : Number(avgBillStr);
  const parsedMargin = marginStr.trim() === "" ? null : Number(marginStr);
  const parsedRevisit = revisitStr.trim() === "" ? null : Number(revisitStr);
  const parsedRewardCost =
    rewardCostStr.trim() === "" ? null : Number(rewardCostStr);

  const recommendation = React.useMemo(
    () =>
      recommendLoyaltyStrategy({
        category,
        avgBillEgp: Number.isFinite(parsedAvgBill) ? parsedAvgBill : null,
        contributionMarginPct: Number.isFinite(parsedMargin) ? parsedMargin : null,
        revisitIntervalDays: Number.isFinite(parsedRevisit) ? parsedRevisit : null,
        rewardCostEgp: Number.isFinite(parsedRewardCost) ? parsedRewardCost : null,
        currentProgram,
        objective,
      }),
    [
      category,
      parsedAvgBill,
      parsedMargin,
      parsedRevisit,
      parsedRewardCost,
      currentProgram,
      objective,
    ],
  );

  return (
    <Card className="p-5 space-y-5 border-[#123E5C]/20">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#E4AD45]" />
            <h3 className="text-sm font-bold text-[#142431]">
              {isAr
                ? "استبيان استراتيجية الولاء (اختياري)"
                : "Loyalty Strategy Questionnaire (Optional)"}
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {isAr
              ? "أجب عن الأسئلة اللي تعرفها وسيب أي رقم مش متأكد منه فاضي — هنساعدك باقتراح مبدئي قابل للتعديل."
              : "Answer what you know and skip unknown financial fields—get a deterministic, editable starting setup."}
          </p>
        </div>
        <Badge variant="neutral">
          {isAr ? "اقتراح مبدئي" : "Starting Suggestion"}
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* 1. Category */}
        <div className="space-y-1">
          <Label>{isAr ? "١. نوع النشاط" : "1. Business Category"}</Label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as BusinessSubCategory)}
            className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-slate-900"
          >
            {Object.values(BUSINESS_ACTIVATION_GUIDANCE).map((g) => (
              <option key={g.key} value={g.key}>
                {isAr ? g.labelAr : g.labelEn}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500 flex items-center gap-1">
            <HelpCircle className="h-3 w-3 shrink-0" />
            {isAr
              ? "بنختار لك القالب وعدد الزيارات الأنسب لطبيعة شغلك."
              : "Determines the baseline template and visit cycle."}
          </p>
        </div>

        {/* 2. Objective */}
        <div className="space-y-1">
          <Label>{isAr ? "٢. هدفك الأساسي" : "2. Primary Business Objective"}</Label>
          <select
            value={objective}
            onChange={(e) => setObjective(e.target.value as LoyaltyObjective)}
            className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-slate-900"
          >
            <option value="increase_repeat_visits">
              {isAr ? "تزويد عدد الزيارات المتكررة" : "Increase repeat visits"}
            </option>
            <option value="encourage_retention">
              {isAr ? "الحفاظ على العملاء الحاليين" : "Encourage customer retention"}
            </option>
            <option value="increase_frequency">
              {isAr ? "تقصير المدة بين كل زيارة والتانية" : "Increase purchase frequency"}
            </option>
            <option value="reward_loyal_customers">
              {isAr ? "تقدير ومكافأة العملاء المخلصين" : "Reward loyal customers"}
            </option>
          </select>
          <p className="text-[11px] text-slate-500">
            {isAr
              ? "يعني عايز العميل يرجعلك أسرع ولا تحافظ عليه على المدى الطويل؟"
              : "Tunes the recommended stamp threshold."}
          </p>
        </div>

        {/* 3. Average bill */}
        <div className="space-y-1">
          <Label>
            {isAr ? "٣. متوسط فاتورة العميل (ج.م) — اختياري" : "3. Average Bill (EGP) — Optional"}
          </Label>
          <Input
            type="number"
            min={0}
            placeholder={isAr ? "مثال: 120 (أو سيبه فاضي)" : "e.g. 120 (or skip)"}
            value={avgBillStr}
            onChange={(e) => setAvgBillStr(e.target.value)}
          />
          <p className="text-[11px] text-slate-500">
            {isAr
              ? "العميل بيدفع كام في المرة الواحدة تقريباً؟"
              : "Approximate spend per visit before rewards."}
          </p>
        </div>

        {/* 4. Contribution margin */}
        <div className="space-y-1">
          <Label>
            {isAr ? "٤. هامش الربح التقريبي (%) — اختياري" : "4. Contribution Margin (%) — Optional"}
          </Label>
          <Input
            type="number"
            min={0}
            max={100}
            placeholder={isAr ? "مثال: 55 (أو سيبه فاضي)" : "e.g. 55 (or skip)"}
            value={marginStr}
            onChange={(e) => setMarginStr(e.target.value)}
          />
          <p className="text-[11px] text-slate-500">
            {isAr
              ? "بعد خصم تكلفة الخامات أو البضاعة، بيتبقى كام % ربح قبل المكافأة؟"
              : "Estimated gross margin % before loyalty reward cost."}
          </p>
        </div>

        {/* 5. Revisit interval */}
        <div className="space-y-1">
          <Label>{isAr ? "٥. العميل بيرجع كل كام يوم؟" : "5. Expected Revisit Interval (Days)"}</Label>
          <Input
            type="number"
            min={1}
            max={180}
            value={revisitStr}
            onChange={(e) => setRevisitStr(e.target.value)}
          />
          <p className="text-[11px] text-slate-500">
            {isAr
              ? "الزبون العادي بيزورك كل كام يوم تقريباً؟ (مثلاً كافيه: ٤ أيام، حلاق: ٢١ يوم)"
              : "Typical days between visits for your business."}
          </p>
        </div>

        {/* 6. Reward cost */}
        <div className="space-y-1">
          <Label>
            {isAr ? "٦. تكلفة المكافأة عليك (ج.م) — اختياري" : "6. Reward Fulfillment Cost (EGP) — Optional"}
          </Label>
          <Input
            type="number"
            min={0}
            placeholder={isAr ? "مثال: 35 (أو سيبه فاضي)" : "e.g. 35 (or skip)"}
            value={rewardCostStr}
            onChange={(e) => setRewardCostStr(e.target.value)}
          />
          <p className="text-[11px] text-slate-500">
            {isAr
              ? "المكافأة المجانية بتكلفك كام فعلياً خامات (مش سعر البيع)؟"
              : "Actual cost to fulfill 1 reward (COGS, not menu price)."}
          </p>
        </div>
      </div>

      {/* 7. Current program */}
      <div className="space-y-1">
        <Label>{isAr ? "٧. هل عندك نظام ولاء حالياً؟" : "7. Current Loyalty Program (if any)"}</Label>
        <select
          value={currentProgram}
          onChange={(e) => setCurrentProgram(e.target.value as ExistingLoyaltyProgramType)}
          className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-slate-900"
        >
          <option value="none">{isAr ? "لا يوجد حالياً" : "None yet"}</option>
          <option value="paper_cards">{isAr ? "كروت ورقية بأختام" : "Paper stamp cards"}</option>
          <option value="manual_discounts">{isAr ? "خصومات يدوية / واتساب" : "Manual discounts"}</option>
          <option value="other_app">{isAr ? "برنامج أو تطبيق آخر" : "Other loyalty tool"}</option>
        </select>
      </div>

      {/* Deterministic Recommendation Output */}
      <div className="rounded-xl border border-[#123E5C]/20 bg-[#123E5C]/5 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#123E5C]">
              {isAr ? "التكوين المقترح للبدء (قابل للتعديل)" : "Recommended Starting Configuration"}
            </p>
            <p className="mt-0.5 text-sm font-bold text-[#142431]">
              {isAr ? recommendation.offerTitleAr : recommendation.offerTitleEn}
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => onApplyRecommendation(recommendation)}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {isAr ? "تطبيق الاقتراح على البطاقة" : "Apply to Card Builder"}
            </span>
          </Button>
        </div>

        <p className="text-xs text-slate-600">
          {isAr ? recommendation.rationaleAr : recommendation.rationaleEn}
        </p>

        {recommendation.economics.isNegativeContribution && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <span>
              {isAr
                ? recommendation.economics.warningAr
                : recommendation.economics.warningEn}
            </span>
          </div>
        )}

        <p className="text-[11px] text-slate-500 italic">
          {isAr ? recommendation.disclaimerAr : recommendation.disclaimerEn}
        </p>
      </div>
    </Card>
  );
}
