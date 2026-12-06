"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { AppLocale } from "@/config/brand";
import { adminToggleTemplateActiveAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";

interface TemplateRow {
  id: string;
  slug: string;
  name: string;
  name_ar: string;
  category: string;
  is_active: boolean;
  sort_order: number;
}

export function AdminTemplatesClient({
  locale,
  templates,
}: {
  locale: AppLocale;
  templates: TemplateRow[];
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function toggleActive(row: TemplateRow) {
    setBusyId(row.id);
    await adminToggleTemplateActiveAction(row.id, !row.is_active);
    setBusyId(null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">
        {isAr ? "إدارة قوالب النظام" : "System Card Templates"}
      </h1>

      <Card className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3 text-start">#</th>
              <th className="px-4 py-3 text-start">{isAr ? "الاسم" : "Template Name"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الفئة" : "Category"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الحالة" : "Status"}</th>
              <th className="px-4 py-3 text-end">{isAr ? "إجراء" : "Action"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {templates.map((tpl) => (
              <tr key={tpl.id}>
                <td className="px-4 py-3 text-xs text-slate-500">{tpl.sort_order}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-900">
                    {isAr ? tpl.name_ar : tpl.name}
                  </p>
                  <p className="font-mono text-xs text-slate-400">{tpl.slug}</p>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">{tpl.category}</td>
                <td className="px-4 py-3">
                  <Badge variant={tpl.is_active ? "success" : "neutral"}>
                    {tpl.is_active ? "ACTIVE" : "HIDDEN"}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === tpl.id}
                    onClick={() => toggleActive(tpl)}
                  >
                    {tpl.is_active
                      ? isAr
                        ? "إخفاء"
                        : "Hide"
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
