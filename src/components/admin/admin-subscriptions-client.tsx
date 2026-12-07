"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  adminRunLifecycleSweepAction,
  adminUpdateSubscriptionAction,
} from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatDateTime, formatShortDate } from "@/lib/utils";

export interface SubRow {
  id: string;
  organization_id: string;
  organization_name: string;
  plan_code: string;
  status:
    | "PENDING_ACTIVATION"
    | "ACTIVE"
    | "EXPIRED"
    | "SUSPENDED"
    | "CANCELLED"
    | "TRIAL";
  starts_at: string | null;
  trial_ends_at: string | null;
  current_period_ends_at: string | null;
  last_confirmed_payment_id: string | null;
  migration_review_status: string;
}

export interface SubHistoryRow {
  id: string;
  organization_name: string;
  event_type: string;
  previous_status: string | null;
  new_status: string;
  period_ends_at: string | null;
  note: string | null;
  created_at: string;
}

export function AdminSubscriptionsClient({
  locale,
  subscriptions,
  history,
}: {
  locale: AppLocale;
  subscriptions: SubRow[];
  history: SubHistoryRow[];
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [sweeping, setSweeping] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);

  async function updateSub(
    orgId: string,
    status: SubRow["status"],
    planCode: string,
    periodDays: number,
  ) {
    setBusyId(orgId);
    setMessage(null);
    const res = await adminUpdateSubscriptionAction({
      organizationId: orgId,
      status,
      planCode,
      periodDays,
    });
    setBusyId(null);
    if (!res.ok) setMessage(res.error);
    router.refresh();
  }

  async function runSweep() {
    setSweeping(true);
    setMessage(null);
    const res = await adminRunLifecycleSweepAction();
    setSweeping(false);
    if (res.summary) {
      setMessage(
        isAr
          ? `تم فحص الاشتراكات: تذكير ٧ أيام (${res.summary.reminded_7d})، تذكير ٣ أيام (${res.summary.reminded_3d})، انتهت (${res.summary.expired}).`
          : `Sweep completed: 7d reminders (${res.summary.reminded_7d}), 3d reminders (${res.summary.reminded_3d}), expired (${res.summary.expired}).`,
      );
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "إدارة اشتراكات المتاجر" : "Subscription Lifecycle Management"}
          </h1>
          <p className="text-sm text-slate-500">
            {isAr
              ? "متابعة الحالات (بانتظار التفعيل، نشط، منتهي، موقوف، ملغي) وسجل التجديدات المبكرة."
              : "Monitor Pending Activation, Active, Expired, Suspended, and Cancelled states plus renewal history."}
          </p>
        </div>

        <Button type="button" size="sm" variant="outline" onClick={runSweep} disabled={sweeping}>
          {sweeping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          <span>{isAr ? "تشغيل فحص التجديد والانتهاء" : "Run Expiry & Reminder Sweep"}</span>
        </Button>
      </div>

      {message && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs font-medium text-indigo-950">
          {message}
        </div>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3 text-start">{isAr ? "المتجر" : "Merchant"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الباقة" : "Plan"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الحالة" : "Status"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "تاريخ البدء" : "Starts At"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "تاريخ الانتهاء" : "Expires At"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "آخر دفعة" : "Last Payment"}</th>
              <th className="px-4 py-3 text-end">{isAr ? "تحديث" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {subscriptions.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3 font-semibold text-slate-900">
                  {s.organization_name}
                  {s.migration_review_status === "PENDING_REVIEW" && (
                    <span className="ms-2 text-[10px] font-normal text-amber-700">
                      (Legacy Review)
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-xs">{s.plan_code}</td>
                <td className="px-4 py-3">
                  <Badge
                    variant={
                      s.status === "ACTIVE"
                        ? "success"
                        : s.status === "PENDING_ACTIVATION" || s.status === "TRIAL"
                          ? "indigo"
                          : "danger"
                    }
                  >
                    {s.status}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {formatShortDate(s.starts_at, locale)}
                </td>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {formatShortDate(s.current_period_ends_at || s.trial_ends_at, locale)}
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                  {s.last_confirmed_payment_id ? s.last_confirmed_payment_id.slice(0, 8) : "None"}
                </td>
                <td className="px-4 py-3 text-end">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={busyId === s.organization_id}
                      onClick={() => updateSub(s.organization_id, "ACTIVE", "starter", 30)}
                    >
                      {isAr ? "تمديد ٣٠ يوم" : "Extend 30d"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === s.organization_id}
                      onClick={() => updateSub(s.organization_id, "EXPIRED", s.plan_code, 0)}
                    >
                      {isAr ? "إنهاء" : "Expire"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === s.organization_id}
                      onClick={() => updateSub(s.organization_id, "SUSPENDED", s.plan_code, 0)}
                    >
                      {isAr ? "إيقاف" : "Suspend"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === s.organization_id}
                      onClick={() => updateSub(s.organization_id, "CANCELLED", s.plan_code, 0)}
                    >
                      {isAr ? "إلغاء" : "Cancel"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Renewal History Timeline */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          {isAr ? "سجل تجديدات وتغييرات الاشتراكات" : "Subscription Renewal & State History"}
        </h2>
        <Card className="overflow-x-auto">
          {history.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {isAr ? "لا توجد أحداث سجل بعد." : "No subscription transitions recorded yet."}
            </div>
          ) : (
            <table className="w-full text-start text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-start">{isAr ? "المتجر" : "Merchant"}</th>
                  <th className="px-4 py-2.5 text-start">{isAr ? "الحدث" : "Event"}</th>
                  <th className="px-4 py-2.5 text-start">{isAr ? "التحول" : "Transition"}</th>
                  <th className="px-4 py-2.5 text-start">{isAr ? "الانتهاء الجديد" : "Period Ends"}</th>
                  <th className="px-4 py-2.5 text-start">{isAr ? "الوقت" : "At"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{h.organization_name}</td>
                    <td className="px-4 py-2.5 font-mono">{h.event_type}</td>
                    <td className="px-4 py-2.5">
                      {h.previous_status || "—"} → <strong>{h.new_status}</strong>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {formatShortDate(h.period_ends_at, locale)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {formatDateTime(h.created_at, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
