"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { AppLocale } from "@/config/brand";
import {
  adminReviewLegacyMerchantAction,
  adminSetOrganizationStatusAction,
} from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatShortDate } from "@/lib/utils";

export interface OrgRow {
  id: string;
  name: string;
  slug: string;
  category: string;
  status: "ACTIVE" | "SUSPENDED";
  migration_review_status: string;
  created_at: string;
}

export function AdminOrganizationsClient({
  locale,
  organizations,
}: {
  locale: AppLocale;
  organizations: OrgRow[];
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function toggleStatus(org: OrgRow) {
    setBusyId(org.id);
    setError(null);
    const res = await adminSetOrganizationStatusAction(
      org.id,
      org.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
    );
    setBusyId(null);
    if (!res.ok) setError(res.error);
    router.refresh();
  }

  async function reviewLegacy(
    orgId: string,
    decision: "REQUIRE_PAYMENT_EXPIRE" | "KEEP_LEGACY_TRIAL_UNTIL_END",
  ) {
    setBusyId(orgId);
    setError(null);
    const res = await adminReviewLegacyMerchantAction({
      organizationId: orgId,
      decision,
    });
    setBusyId(null);
    if (!res.ok) setError(res.error);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "إدارة المتاجر ومراجعة الترحيل" : "Merchant Organizations & Legacy Migration"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "إدارة المتاجر النشطة أو المعلقة ومراجعة الحسابات السابقة دون حذف البيانات أو تفعيل اشتراك غير مدفوع."
            : "Manage merchant tenants and review pre-upgrade accounts without deleting data or auto-activating unpaid plans."}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3 text-start">{isAr ? "النشاط" : "Business"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "المعرف" : "Slug"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الفئة" : "Category"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "تاريخ الإنشاء" : "Created"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "مراجعة الترحيل" : "Migration"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الحالة" : "Status"}</th>
              <th className="px-4 py-3 text-end">{isAr ? "إجراءات" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {organizations.map((org) => (
              <tr key={org.id}>
                <td className="px-4 py-3 font-semibold text-slate-900">{org.name}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-500">{org.slug}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{org.category}</td>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {formatShortDate(org.created_at, locale)}
                </td>
                <td className="px-4 py-3">
                  <Badge
                    variant={
                      org.migration_review_status === "PENDING_REVIEW"
                        ? "indigo"
                        : "neutral"
                    }
                  >
                    {org.migration_review_status}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <Badge variant={org.status === "ACTIVE" ? "success" : "danger"}>
                    {org.status}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-end">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {org.migration_review_status === "PENDING_REVIEW" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyId === org.id}
                          onClick={() => reviewLegacy(org.id, "REQUIRE_PAYMENT_EXPIRE")}
                        >
                          {isAr ? "طلب سداد وإنهاء التجربة" : "Require Payment"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyId === org.id}
                          onClick={() => reviewLegacy(org.id, "KEEP_LEGACY_TRIAL_UNTIL_END")}
                        >
                          {isAr ? "الإبقاء حتى انتهاء التجربة" : "Keep Trial Window"}
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant={org.status === "ACTIVE" ? "destructive" : "primary"}
                      disabled={busyId === org.id}
                      onClick={() => toggleStatus(org)}
                    >
                      {org.status === "ACTIVE"
                        ? isAr
                          ? "تعليق"
                          : "Suspend"
                        : isAr
                          ? "تفعيل"
                          : "Activate"}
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
