"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { AppLocale } from "@/config/brand";
import { adminUpdateSubscriptionAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatShortDate } from "@/lib/utils";

interface SubRow {
  id: string;
  organization_id: string;
  organization_name: string;
  plan_code: string;
  status: "TRIAL" | "ACTIVE" | "EXPIRED" | "SUSPENDED";
  trial_ends_at: string;
  current_period_ends_at: string | null;
}

export function AdminSubscriptionsClient({
  locale,
  subscriptions,
}: {
  locale: AppLocale;
  subscriptions: SubRow[];
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function updateSub(
    orgId: string,
    status: "TRIAL" | "ACTIVE" | "EXPIRED" | "SUSPENDED",
    planCode: string,
    periodDays: number,
  ) {
    setBusyId(orgId);
    await adminUpdateSubscriptionAction({
      organizationId: orgId,
      status,
      planCode,
      periodDays,
    });
    setBusyId(null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "إدارة اشتراكات المتاجر" : "Subscription Management"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "تفعيل الاشتراكات يدوياً أو تعليقها مع الحفاظ على بطاقات العملاء مقروءة."
            : "Manually activate, extend trial, expire, or suspend merchant subscriptions."}
        </p>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3 text-start">{isAr ? "المتجر" : "Merchant"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الباقة" : "Plan"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الحالة" : "Status"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "نهاية التجربة" : "Trial Ends"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "نهاية الفترة" : "Period Ends"}</th>
              <th className="px-4 py-3 text-end">{isAr ? "تحديث" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {subscriptions.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3 font-semibold text-slate-900">{s.organization_name}</td>
                <td className="px-4 py-3 font-mono text-xs">{s.plan_code}</td>
                <td className="px-4 py-3">
                  <Badge
                    variant={
                      s.status === "ACTIVE"
                        ? "success"
                        : s.status === "TRIAL"
                          ? "indigo"
                          : "danger"
                    }
                  >
                    {s.status}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {formatShortDate(s.trial_ends_at, locale)}
                </td>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {formatShortDate(s.current_period_ends_at, locale)}
                </td>
                <td className="px-4 py-3 text-end">
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={busyId === s.organization_id}
                      onClick={() => updateSub(s.organization_id, "ACTIVE", "growth_monthly", 30)}
                    >
                      {isAr ? "تفعيل ٣٠ يوم" : "Activate 30d"}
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
                      variant="ghost"
                      disabled={busyId === s.organization_id}
                      onClick={() => updateSub(s.organization_id, "SUSPENDED", s.plan_code, 0)}
                    >
                      {isAr ? "تعليق" : "Suspend"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
