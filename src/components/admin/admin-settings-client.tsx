"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Save } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { adminUpdateInstapayConfigAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";

export function AdminSettingsClient({
  locale,
  initialConfig,
}: {
  locale: AppLocale;
  initialConfig: {
    instapay_handle: string;
    recipient_name: string;
    wallet_phone: string;
    bank_name: string;
    instructions_en: string;
    instructions_ar: string;
  };
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [form, setForm] = React.useState(initialConfig);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    const res = await adminUpdateInstapayConfigAction(form);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "إعدادات استلام مدفوعات InstaPay" : "Configurable InstaPay Recipient Settings"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "يتم عرض هذه البيانات للتجار المتقدمين وأصحاب الاشتراكات أثناء السداد والتجديد."
            : "These details are displayed on applicant and merchant renewal InstaPay payment screens."}
        </p>
      </div>

      <Card className="p-6">
        <form onSubmit={handleSave} className="space-y-4">
          {error && <p className="text-xs text-rose-600">{error}</p>}

          <div className="space-y-1.5">
            <Label>{isAr ? "عنوان InstaPay (IPA)" : "InstaPay Handle / Address (IPA)"}</Label>
            <Input
              value={form.instapay_handle}
              onChange={(e) => setForm((p) => ({ ...p, instapay_handle: e.target.value }))}
              required
              dir="ltr"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{isAr ? "اسم المستلم" : "Recipient Name"}</Label>
              <Input
                value={form.recipient_name}
                onChange={(e) => setForm((p) => ({ ...p, recipient_name: e.target.value }))}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "رقم الهاتف / المحفظة" : "Wallet / Phone (optional)"}</Label>
              <Input
                value={form.wallet_phone}
                onChange={(e) => setForm((p) => ({ ...p, wallet_phone: e.target.value }))}
                dir="ltr"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>{isAr ? "اسم البنك / القناة" : "Bank / Channel Label"}</Label>
            <Input
              value={form.bank_name}
              onChange={(e) => setForm((p) => ({ ...p, bank_name: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Instructions (EN)</Label>
            <Textarea
              value={form.instructions_en}
              onChange={(e) => setForm((p) => ({ ...p, instructions_en: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label>التعليمات (AR)</Label>
            <Textarea
              value={form.instructions_ar}
              onChange={(e) => setForm((p) => ({ ...p, instructions_ar: e.target.value }))}
            />
          </div>

          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>{isAr ? "حفظ الإعدادات" : "Save Settings"}</span>
            </Button>
            {saved && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <Check className="h-3.5 w-3.5" />
                {isAr ? "تم الحفظ" : "Saved"}
              </span>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}
