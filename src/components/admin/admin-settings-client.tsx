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
    payment_method: "INSTAPAY";
    transfer_type: "MOBILE_NUMBER" | "IPA";
    recipient_phone: string;
    recipient_ipa: string;
    ipa_enabled: boolean;
    recipient_name: string;
    enabled_payment_methods: Array<"INSTAPAY">;
    starter_price_egp: number;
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
            ? "يتم عرض رقم التحويل والتعليمات المعتمدة للتجار أثناء الاشتراك والتجديد. لا يتم عرض اسم المستلم أو IPA إلا بعد تفعيلهما."
            : "Displayed on merchant checkout and renewal screens. Recipient name and IPA stay hidden unless explicitly verified and enabled."}
        </p>
      </div>

      <Card className="p-6">
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{isAr ? "رقم الموبايل المستلم (InstaPay)" : "InstaPay Recipient Phone"}</Label>
              <Input
                value={form.recipient_phone}
                onChange={(e) => setForm((p) => ({ ...p, recipient_phone: e.target.value }))}
                placeholder="01122380962"
                required
                dir="ltr"
              />
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "سعر باقة Starter (جنيه/شهر)" : "Starter Subscription Price (EGP)"}</Label>
              <Input
                type="number"
                min={1}
                value={form.starter_price_egp}
                onChange={(e) =>
                  setForm((p) => ({ ...p, starter_price_egp: Number(e.target.value) || 300 }))
                }
                required
                dir="ltr"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>
                {isAr ? "اسم المستلم الموثق (اختياري)" : "Verified Recipient Name (optional)"}
              </Label>
              <Input
                value={form.recipient_name}
                onChange={(e) => setForm((p) => ({ ...p, recipient_name: e.target.value }))}
                placeholder={isAr ? "اتركه فارغاً إذا لم يُوثق بعد" : "Leave blank until verified"}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{isAr ? "اسم البنك / القناة" : "Channel Label"}</Label>
              <Input
                value={form.bank_name}
                onChange={(e) => setForm((p) => ({ ...p, bank_name: e.target.value }))}
              />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.ipa_enabled}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    ipa_enabled: e.target.checked,
                    transfer_type: e.target.checked ? "IPA" : "MOBILE_NUMBER",
                  }))
                }
                className="h-4 w-4 rounded border-zinc-300 text-indigo-600"
              />
              <span>
                {isAr
                  ? "تفعيل عرض عنوان IPA اختياري (افتراضياً معطّل — التحويل برقم الموبايل فقط)"
                  : "Enable optional IPA address display (disabled by default; uses Mobile Number)"}
              </span>
            </label>

            {form.ipa_enabled && (
              <div className="space-y-1.5">
                <Label>{isAr ? "عنوان IPA الاختياري" : "Optional IPA Address"}</Label>
                <Input
                  value={form.recipient_ipa}
                  onChange={(e) => setForm((p) => ({ ...p, recipient_ipa: e.target.value }))}
                  placeholder="handle@instapay"
                  dir="ltr"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>التعليمات (AR)</Label>
            <Textarea
              value={form.instructions_ar}
              onChange={(e) => setForm((p) => ({ ...p, instructions_ar: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Instructions (EN)</Label>
            <Textarea
              value={form.instructions_en}
              onChange={(e) => setForm((p) => ({ ...p, instructions_en: e.target.value }))}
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
