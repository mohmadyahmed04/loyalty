"use client";

import * as React from "react";
import { Calculator, Info, TrendingUp } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import type { RevenueRetentionOutput } from "@/lib/retention/renewal-engine";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export interface RevenueByPlanRow {
  planCode: string;
  activePaidCount: number;
  mrrEgp: number;
}

export function AdminRevenueClient({
  locale,
  revenue,
  byPlan,
  weeklySupportHours,
  upgradeCount,
  downgradeCount,
  expansionMrrEgp,
  contractionMrrEgp,
  grrPct,
  nrrPct,
}: {
  locale: AppLocale;
  revenue: RevenueRetentionOutput;
  byPlan: RevenueByPlanRow[];
  weeklySupportHours: number;
  upgradeCount: number;
  downgradeCount: number;
  expansionMrrEgp: number;
  contractionMrrEgp: number;
  grrPct: number | null;
  nrrPct: number | null;
}) {
  const isAr = locale === "ar";
  const [infraCostEgp, setInfraCostEgp] = React.useState("0");
  const [laborCostEgp, setLaborCostEgp] = React.useState("0");
  const [starterVarCost, setStarterVarCost] = React.useState("60");

  const arpu =
    revenue.activePaidSubscriptions > 0
      ? Math.round((revenue.activePaidMrrEgp / revenue.activePaidSubscriptions) * 100) / 100
      : 0;

  const estVariableCosts =
    revenue.activePaidSubscriptions * (Number(starterVarCost) || 0);
  const estFixedCosts = (Number(infraCostEgp) || 0) + (Number(laborCostEgp) || 0);
  const estContribution = revenue.activePaidMrrEgp - estVariableCosts - estFixedCosts;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#142431]">
          {isAr ? "لوحة الإيرادات والربحية" : "Platform Revenue & Profitability"}
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          {isAr
            ? "فصل تام بين الإيرادات الفعلية المؤكدة وبين محاكاة التكاليف والهوامش."
            : "Strictly separates verified financial revenue from editable cost & margin simulations."}
        </p>
      </div>

      {/* Section 1: Verified Financial Data */}
      <Card className="p-5 space-y-4 border-[#123E5C]/20">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#123E5C] flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            <span>{isAr ? "بيانات مالية موثقة (Verified Financial)" : "Verified Financial Metrics"}</span>
          </h2>
          <Badge variant="success">{isAr ? "تحويلات InstaPay مؤكدة فقط" : "Excludes Pending & Complimentary"}</Badge>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Active Paid MRR</p>
            <p className="mt-1 text-xl font-bold text-[#142431] tabular-nums">{revenue.activePaidMrrEgp} EGP</p>
            <p className="text-[11px] text-slate-500">{revenue.activePaidSubscriptions} paid • ARPU {arpu} EGP</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Actual Collected Revenue</p>
            <p className="mt-1 text-xl font-bold text-[#16805D] tabular-nums">{revenue.actualCollectedRevenueEgp} EGP</p>
            <p className="text-[11px] text-slate-500">All verified payments</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-500">GRR / NRR</p>
            <p className="mt-1 text-xl font-bold text-[#142431] tabular-nums">
              {grrPct !== null ? `${grrPct}%` : "—"} / {nrrPct !== null ? `${nrrPct}%` : "—"}
            </p>
            <p className="text-[11px] text-slate-500">Exp: {expansionMrrEgp} • Con: {contractionMrrEgp} • Churn: {revenue.churnedMrrEgp}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-500">First Renewal / Upgrades / Downgrades</p>
            <p className="mt-1 text-xl font-bold text-[#142431] tabular-nums">
              {revenue.firstRenewalRatePct !== null ? `${revenue.firstRenewalRatePct}%` : "—"}
            </p>
            <p className="text-[11px] text-slate-500">Upgrades: {upgradeCount} • Downgrades: {downgradeCount}</p>
          </div>
        </div>

        <div className="overflow-x-auto pt-2">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">Plan</th>
                <th className="px-3 py-2 text-start font-semibold">Active Paid Merchants</th>
                <th className="px-3 py-2 text-start font-semibold">Plan MRR (EGP)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {byPlan.map((row) => (
                <tr key={row.planCode}>
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900">{row.planCode}</td>
                  <td className="px-3 py-2 tabular-nums">{row.activePaidCount}</td>
                  <td className="px-3 py-2 font-bold tabular-nums">{row.mrrEgp} EGP</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Section 2: Editable Operating Cost & Margin Simulator */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#142431] flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[#E4AD45]" />
            <span>{isAr ? "محاكاة التكاليف وهامش المساهمة (تقديري)" : "Editable Operating Cost & Margin Simulation"}</span>
          </h2>
          <Badge variant="gold">Simulation Only (Not Actual Profit)</Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div className="space-y-1">
            <Label>Infra Fixed Cost (EGP/mo)</Label>
            <Input type="number" min={0} value={infraCostEgp} onChange={(e) => setInfraCostEgp(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Labor / CS Cost (EGP/mo)</Label>
            <Input type="number" min={0} value={laborCostEgp} onChange={(e) => setLaborCostEgp(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Est. Variable Cost / Merchant (EGP)</Label>
            <Input type="number" min={0} value={starterVarCost} onChange={(e) => setStarterVarCost(e.target.value)} />
          </div>
          <div className="rounded-xl border border-[#123E5C]/20 bg-[#123E5C]/5 p-3">
            <p className="text-slate-500">Simulated Net Contribution</p>
            <p className="mt-1 text-lg font-bold text-[#142431] tabular-nums">{estContribution} EGP</p>
            <p className="text-[10px] text-slate-500">Logged CS workload: {weeklySupportHours} hrs/wk</p>
          </div>
        </div>

        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>Initial 60 / 100 / 250 EGP variable costs are hypotheses only; enter actual bills above.</span>
        </p>
      </Card>
    </div>
  );
}
