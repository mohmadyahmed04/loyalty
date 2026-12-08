"use client";

import * as React from "react";
import { Calculator } from "lucide-react";
import { calculateRetentionRoi } from "@/lib/analytics/roi";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export function RoiCalculator() {
  const [avgPurchase, setAvgPurchase] = React.useState(150);
  const [marginPct, setMarginPct] = React.useState(35);
  const [extraVisits, setExtraVisits] = React.useState(20);

  const result = calculateRetentionRoi({
    avgPurchaseEgp: avgPurchase,
    contributionMarginPct: marginPct,
    estimatedExtraVisits: extraVisits,
    subscriptionCostEgp: 300,
  });

  return (
    <Card className="p-6 sm:p-8 space-y-6 bg-white border-zinc-200/90">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <Calculator className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-xl font-bold text-slate-900">
            احسب بنفسك: هل ٣٠٠ جنيه شهرياً تستاهل لمحلك؟
          </h3>
          <p className="text-xs text-slate-600 mt-1">
            عدّل الأرقام حسب متوسط فاتورة محلك لتقدير عدد الزيارات الإضافية اللازمة لتغطية الاشتراك.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="roi-avg">متوسط قيمة الفاتورة للعميل (جنيه)</Label>
            <Input
              id="roi-avg"
              type="number"
              min={10}
              max={50000}
              value={avgPurchase}
              onChange={(e) => setAvgPurchase(Number(e.target.value) || 0)}
              dir="ltr"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="roi-margin">
              صافي هامش المساهمة بعد التكلفة المتغيرة والمكافأة ({marginPct}%)
            </Label>
            <input
              id="roi-margin"
              type="range"
              min={5}
              max={80}
              value={marginPct}
              onChange={(e) => setMarginPct(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="roi-visits">الزيارات الإضافية التقديرية شهرياً ({extraVisits} زيارة)</Label>
            <input
              id="roi-visits"
              type="range"
              min={1}
              max={200}
              value={extraVisits}
              onChange={(e) => setExtraVisits(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <p className="text-xs text-slate-500">الإيراد الإضافي التقديري</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {result.estimatedAdditionalRevenue.toLocaleString("en-US")} جنيه
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <p className="text-xs text-slate-500">صافي المساهمة التقديرية</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {result.estimatedContribution.toLocaleString("en-US")} جنيه
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <p className="text-xs text-slate-500">تكلفة اشتراك RECALL الشهري</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {result.subscriptionCost} جنيه
            </p>
          </div>

          <div
            className={`rounded-xl border p-4 ${
              result.netContributionAfterSubscription >= 0
                ? "border-emerald-200 bg-emerald-50"
                : "border-amber-200 bg-amber-50"
            }`}
          >
            <p className="text-xs text-slate-600">التقدير بعد تكلفة الاشتراك</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {result.netContributionAfterSubscription.toLocaleString("en-US")} جنيه
            </p>
          </div>

          <div className="sm:col-span-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
            <p className="text-xs text-indigo-900 font-semibold">
              نقطة التعادل التقديرية:{" "}
              {result.breakEvenVisits !== null
                ? `${result.breakEvenVisits} زيارة شراء إضافية فقط شهرياً لتغطية قيمة الاشتراك`
                : "أدخل قيماً أكبر من صفر"}
            </p>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 border-t border-zinc-100 pt-3">
        تنويه: هذه الحسابات أداة تقديرية افتراضية لمساعدتك على تقييم التكلفة مقابل العائد، ولا تمثل ضماناً لزيادة المبيعات أو نتائج فعلية مضمونة.
      </p>
    </Card>
  );
}
