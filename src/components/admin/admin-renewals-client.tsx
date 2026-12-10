"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CreditCard, RefreshCw, ShieldAlert, TrendingUp } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  CHURN_REASON_CODES,
  CHURN_REASON_LABELS,
  getWinBackPlaybookForReason,
  type ChurnReasonCode,
  type RenewalTimelineInfo,
  type RevenueRetentionOutput,
} from "@/lib/retention/renewal-engine";
import {
  adminLogWinBackAttemptAction,
  adminRecordChurnReasonAction,
} from "@/actions/renewal";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatShortDate } from "@/lib/utils";

export interface AdminRenewalQueueItem {
  organizationId: string;
  organizationName: string;
  subscriptionId: string;
  status: string;
  isComplimentary: boolean;
  currentPeriodEndsAt: string | null;
  hasPendingRenewalRequest: boolean;
  timeline: RenewalTimelineInfo;
}

export interface AdminChurnRecordView {
  id: string;
  organizationId: string;
  organizationName: string;
  subscriptionId: string;
  churnType: string;
  reasonCode: ChurnReasonCode;
  notes: string | null;
  submittedByRole: string;
  churnedAt: string;
  attemptsCount: number;
}

export function AdminRenewalsClient({
  locale,
  revenue,
  renewalQueue,
  churnRecords,
}: {
  locale: AppLocale;
  revenue: RevenueRetentionOutput;
  renewalQueue: AdminRenewalQueueItem[];
  churnRecords: AdminChurnRecordView[];
}) {
  const isAr = locale === "ar";
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);

  // Quick churn reason form
  const [selectedQueueOrg, setSelectedQueueOrg] = React.useState(
    renewalQueue.find((q) => q.timeline.urgency === "expired")?.organizationId ??
      renewalQueue[0]?.organizationId ??
      "",
  );
  const [reasonCode, setReasonCode] = React.useState<ChurnReasonCode>("PRICE");
  const [churnNotes, setChurnNotes] = React.useState("");

  // Win-back logger
  const [selectedChurnId, setSelectedChurnId] = React.useState(churnRecords[0]?.id ?? "");
  const [wbChannel, setWbChannel] = React.useState<"PHONE" | "WHATSAPP_MANUAL" | "EMAIL_MANUAL" | "IN_APP">("PHONE");
  const [wbOutcome, setWbOutcome] = React.useState<"PENDING" | "NO_RESPONSE" | "DECLINED" | "PROMISED_RENEWAL" | "REACTIVATED">("PENDING");
  const [wbNotes, setWbNotes] = React.useState("");

  const activeChurn = churnRecords.find((c) => c.id === selectedChurnId) ?? churnRecords[0] ?? null;
  const matchedPlaybook = activeChurn ? getWinBackPlaybookForReason(activeChurn.reasonCode) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142431]">
            {isAr ? "التجديدات والتسرب والاستعادة" : "Renewals, Churn Reasons & Win-Back"}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isAr
              ? "فصل الاشتراكات المدفوعة عن المجانية والمعلقة، ومراقبة الاحتفاظ الشهري والأفواج."
              : "Separates paid subscriptions from complimentary & pending, with cohort retention and matched win-back playbooks."}
          </p>
        </div>

        <Button asChild size="sm" variant="primary">
          <Link href="/admin/payments">
            <CreditCard className="h-3.5 w-3.5" />
            <span>{isAr ? "طابور مراجعة InstaPay" : "InstaPay Verification Queue"}</span>
          </Link>
        </Button>
      </div>

      {msg && (
        <div className="rounded-xl border border-[#123E5C]/25 bg-[#123E5C]/5 px-4 py-2.5 text-xs font-medium text-[#123E5C]">
          {msg}
        </div>
      )}

      {/* Revenue Retention Analytics (Paid vs Complimentary vs Pending) */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-5">
        <Card className="p-4 border-[#123E5C]/20">
          <p className="text-xs text-slate-500">Active Paid MRR</p>
          <p className="mt-1 text-xl font-bold text-[#142431] tabular-nums">
            {revenue.activePaidMrrEgp} EGP
          </p>
          <p className="text-[11px] text-slate-500">
            {revenue.activePaidSubscriptions} paid • {revenue.complimentarySubscriptions} comp • {revenue.pendingRenewalRequests} pending
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Collected Revenue</p>
          <p className="mt-1 text-xl font-bold text-[#16805D] tabular-nums">
            {revenue.actualCollectedRevenueEgp} EGP
          </p>
          <p className="text-[11px] text-slate-500">Verified InstaPay ledger</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">First Renewal Rate</p>
          <p className="mt-1 text-xl font-bold text-[#142431] tabular-nums">
            {revenue.firstRenewalRatePct !== null ? `${revenue.firstRenewalRatePct}%` : "—"}
          </p>
          <p className="text-[11px] text-slate-500">
            {revenue.firstRenewalConvertedCount}/{revenue.firstRenewalEligibleCount} eligible
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Churned MRR</p>
          <p className="mt-1 text-xl font-bold text-rose-700 tabular-nums">
            {revenue.churnedMrrEgp} EGP
          </p>
          <p className="text-[11px] text-slate-500">
            {revenue.monthlyPaidChurnCount} paid churned ({revenue.monthlyPaidChurnRatePct ?? 0}%)
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Reactivated MRR (30d)</p>
          <p className="mt-1 text-xl font-bold text-[#123E5C] tabular-nums">
            {revenue.reactivatedMrrEgp} EGP
          </p>
          <p className="text-[11px] text-slate-500">
            {revenue.verifiedSuccessfulRenewalsCount} total renewals
          </p>
        </Card>
      </div>

      {/* Cohort Retention (Month 2 & Month 3) */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-[#123E5C]" />
          <h2 className="text-base font-bold text-[#142431]">
            {isAr ? "احتفاظ الأفواج الشهرية (الشهر ٢ و٣)" : "Cohort Retention (Month 2 & Month 3)"}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">Cohort Month</th>
                <th className="px-3 py-2 text-start font-semibold">Paid Cohort Size</th>
                <th className="px-3 py-2 text-start font-semibold">Month 2 Retention</th>
                <th className="px-3 py-2 text-start font-semibold">Month 3 Retention</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {revenue.cohorts.map((c) => (
                <tr key={c.cohortMonth}>
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900">{c.cohortMonth}</td>
                  <td className="px-3 py-2 tabular-nums">{c.cohortSize}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {c.month2Eligible
                      ? `${c.month2RetentionPct}% (${c.month2RetainedCount}/${c.cohortSize})`
                      : "Pending (Immature)"}
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    {c.month3Eligible
                      ? `${c.month3RetentionPct}% (${c.month3RetainedCount}/${c.cohortSize})`
                      : "Pending (Immature)"}
                  </td>
                </tr>
              ))}
              {revenue.cohorts.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                    No paid cohorts yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Admin Renewal Queue */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-[#123E5C]" />
          <h2 className="text-base font-bold text-[#142431]">
            {isAr ? "طابور التجديد والانتهاء" : "Admin Renewal Queue"}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs">
            <thead className="bg-zinc-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">Merchant</th>
                <th className="px-3 py-2 text-start font-semibold">Status</th>
                <th className="px-3 py-2 text-start font-semibold">Timeline Window</th>
                <th className="px-3 py-2 text-start font-semibold">Period Ends</th>
                <th className="px-3 py-2 text-start font-semibold">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {renewalQueue.map((q) => (
                <tr key={q.subscriptionId}>
                  <td className="px-3 py-2 font-semibold text-slate-900">{q.organizationName}</td>
                  <td className="px-3 py-2">
                    <Badge variant={q.status === "ACTIVE" ? "success" : "danger"}>{q.status}</Badge>
                    {q.isComplimentary && <Badge variant="gold" className="ms-1">Comp</Badge>}
                  </td>
                  <td className="px-3 py-2">
                    <Badge
                      variant={
                        q.timeline.urgency === "expired"
                          ? "danger"
                          : q.timeline.urgency === "urgent"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {q.timeline.state}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-slate-600">{formatShortDate(q.currentPeriodEndsAt, locale)}</td>
                  <td className="px-3 py-2">
                    {q.hasPendingRenewalRequest ? (
                      <Link href="/admin/payments" className="font-semibold text-[#123E5C] underline">
                        Verify Receipt
                      </Link>
                    ) : (
                      <span className="text-slate-400">None submitted</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Churn Reason Tracking & Matched Win-Back Playbooks */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-600" />
            <h2 className="text-base font-bold text-[#142431]">Record Churn Reason</h2>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const target = renewalQueue.find((q) => q.organizationId === selectedQueueOrg);
              if (!target) return;
              setBusy(true);
              const res = await adminRecordChurnReasonAction({
                organizationId: target.organizationId,
                subscriptionId: target.subscriptionId,
                churnType: target.status === "SUSPENDED" ? "SUSPENDED" : "EXPIRED",
                reasonCode,
                notes: churnNotes,
              });
              setBusy(false);
              setMsg(res.ok ? "Churn reason recorded." : res.error);
              setChurnNotes("");
              router.refresh();
            }}
            className="space-y-3 text-xs"
          >
            <div className="space-y-1">
              <Label>Merchant</Label>
              <select
                value={selectedQueueOrg}
                onChange={(e) => setSelectedQueueOrg(e.target.value)}
                className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
              >
                {renewalQueue.map((q) => (
                  <option key={q.organizationId} value={q.organizationId}>
                    {q.organizationName} ({q.status})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Churn Reason</Label>
              <select
                value={reasonCode}
                onChange={(e) => setReasonCode(e.target.value as ChurnReasonCode)}
                className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
              >
                {CHURN_REASON_CODES.map((c) => (
                  <option key={c} value={c}>
                    {CHURN_REASON_LABELS[c].en}
                  </option>
                ))}
              </select>
            </div>
            <Input
              value={churnNotes}
              onChange={(e) => setChurnNotes(e.target.value)}
              placeholder="Optional context notes..."
              className="h-9 text-xs"
            />
            <Button type="submit" size="sm" variant="primary" disabled={busy || !selectedQueueOrg}>
              Save Churn Reason
            </Button>
          </form>
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-base font-bold text-[#142431]">Win-Back Playbook & Attempt Log</h2>
          {activeChurn && matchedPlaybook ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                const res = await adminLogWinBackAttemptAction({
                  churnRecordId: activeChurn.id,
                  organizationId: activeChurn.organizationId,
                  reasonCode: activeChurn.reasonCode,
                  channel: wbChannel,
                  outcome: wbOutcome,
                  notes: wbNotes,
                });
                setBusy(false);
                setMsg(res.ok ? "Win-back attempt logged." : res.error);
                setWbNotes("");
                router.refresh();
              }}
              className="space-y-3 text-xs"
            >
              <select
                value={selectedChurnId}
                onChange={(e) => setSelectedChurnId(e.target.value)}
                className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
              >
                {churnRecords.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.organizationName} — {c.reasonCode} ({c.attemptsCount} attempts)
                  </option>
                ))}
              </select>

              <div className="rounded-xl border border-[#123E5C]/20 bg-[#123E5C]/5 p-3 space-y-1">
                <p className="font-bold text-[#123E5C]">{matchedPlaybook.titleEn}</p>
                <p className="text-slate-700">{matchedPlaybook.actionEn}</p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={wbChannel}
                  onChange={(e) => setWbChannel(e.target.value as typeof wbChannel)}
                  className="h-9 rounded-lg border border-zinc-200 bg-white px-2 text-xs"
                >
                  <option value="PHONE">Phone</option>
                  <option value="WHATSAPP_MANUAL">WhatsApp (Manual)</option>
                  <option value="EMAIL_MANUAL">Email (Manual)</option>
                </select>
                <select
                  value={wbOutcome}
                  onChange={(e) => setWbOutcome(e.target.value as typeof wbOutcome)}
                  className="h-9 rounded-lg border border-zinc-200 bg-white px-2 text-xs"
                >
                  <option value="PENDING">Pending</option>
                  <option value="NO_RESPONSE">No Response</option>
                  <option value="PROMISED_RENEWAL">Promised Renewal</option>
                  <option value="DECLINED">Declined</option>
                  <option value="REACTIVATED">Reactivated</option>
                </select>
              </div>
              <Input
                value={wbNotes}
                onChange={(e) => setWbNotes(e.target.value)}
                placeholder="Win-back call summary..."
                className="h-9 text-xs"
              />
              <Button type="submit" size="sm" variant="primary" disabled={busy}>
                Log Win-Back Attempt
              </Button>
            </form>
          ) : (
            <p className="text-xs text-slate-500">No churn records logged yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
