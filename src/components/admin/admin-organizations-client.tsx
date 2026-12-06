"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { AppLocale } from "@/config/brand";
import { adminSetOrganizationStatusAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatShortDate } from "@/lib/utils";

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  category: string;
  status: "ACTIVE" | "SUSPENDED";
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

  async function toggleStatus(org: OrgRow) {
    setBusyId(org.id);
    await adminSetOrganizationStatusAction(
      org.id,
      org.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
    );
    setBusyId(null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">
        {isAr ? "إدارة المتاجر" : "Merchant Organizations"}
      </h1>

      <Card className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3 text-start">{isAr ? "النشاط" : "Business"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "المعرف" : "Slug"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الفئة" : "Category"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "تاريخ الإنشاء" : "Created"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الحالة" : "Status"}</th>
              <th className="px-4 py-3 text-end">{isAr ? "إجراء" : "Action"}</th>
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
                  <Badge variant={org.status === "ACTIVE" ? "success" : "danger"}>
                    {org.status}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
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
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
