"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Loader2, Plus } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { adminUpsertPlanAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/primitives";

export interface AdminPlanRow {
  id: string;
  code: string;
  name: string;
  name_ar: string;
  price_egp: number;
  currency: string;
  billing_period_months: number;
  max_loyalty_programs: number;
  max_branches: number;
  is_active: boolean;
  is_public: boolean;
}

export function AdminPlansClient({
  locale,
  plans,
}: {
  locale: AppLocale;
  plans: AdminPlanRow[];
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [code, setCode] = React.useState("starter");
  const [name, setName] = React.useState("Starter");
  const [nameAr, setNameAr] = React.useState("الباقة الأساسية (Starter)");
  const [priceEgp, setPriceEgp] = React.useState(300);
  const [billingMonths, setBillingMonths] = React.useState(1);
  const [maxPrograms, setMaxPrograms] = React.useState(1);
  const [maxBranches, setMaxBranches] = React.useState(1);
  const [isActive, setIsActive] = React.useState(true);
  const [isPublic, setIsPublic] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [togglingCode, setTogglingCode] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [savedOk, setSavedOk] = React.useState(false);

  async function handleQuickTogglePublic(plan: AdminPlanRow) {
    setTogglingCode(plan.code);
    setError(null);
    const nextPublic = !plan.is_public;
    const res = await adminUpsertPlanAction({
      code: plan.code,
      name: plan.name,
      nameAr: plan.name_ar,
      priceEgp: plan.price_egp,
      billingPeriodMonths: plan.billing_period_months,
      maxLoyaltyPrograms: plan.max_loyalty_programs,
      maxBranches: plan.max_branches,
      isActive: nextPublic ? true : plan.is_active,
      isPublic: nextPublic,
    });
    setTogglingCode(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  function loadIntoForm(plan: AdminPlanRow) {
    setCode(plan.code);
    setName(plan.name);
    setNameAr(plan.name_ar);
    setPriceEgp(plan.price_egp);
    setBillingMonths(plan.billing_period_months);
    setMaxPrograms(plan.max_loyalty_programs);
    setMaxBranches(plan.max_branches);
    setIsActive(plan.is_active);
    setIsPublic(plan.is_public);
    setSavedOk(false);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedOk(false);
    const res = await adminUpsertPlanAction({
      code,
      name,
      nameAr,
      priceEgp,
      billingPeriodMonths: billingMonths,
      maxLoyaltyPrograms: maxPrograms,
      maxBranches,
      isActive,
      isPublic,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSavedOk(true);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAr ? "إدارة خطط الاشتراك" : "Subscription Plans Management"}
          </h1>
          <p className="text-sm text-slate-500">
            {isAr
              ? "تكوين الأسعار والحد الأقصى لبرامج الولاء وتطبيقها مباشرة على قواعد البيانات."
              : "Configure subscription tiers, pricing, and max loyalty program entitlements."}
          </p>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link href="/pricing?preview=drafts" target="_blank">
            <Eye className="h-3.5 w-3.5" />
            <span>{isAr ? "معاينة المسودات" : "Preview Draft Pricing"}</span>
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-3">
          {plans.map((p) => (
            <Card key={p.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-slate-900">{isAr ? p.name_ar : p.name}</h2>
                  <span className="font-mono text-xs text-slate-500">({p.code})</span>
                  <Badge variant={p.is_active ? "success" : "neutral"}>
                    {p.is_active ? (isAr ? "نشط" : "Active") : isAr ? "موقوف" : "Inactive"}
                  </Badge>
                  <Badge variant={p.is_public ? "indigo" : "warning"}>
                    {p.is_public
                      ? isAr
                        ? "ظاهر للعملاء"
                        : "Visible"
                      : isAr
                        ? "مخفي عن العملاء"
                        : "Hidden"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {p.price_egp} {p.currency} / {p.billing_period_months} mo • Max Programs:{" "}
                  <strong>{p.max_loyalty_programs}</strong> • Max Branches:{" "}
                  <strong>{p.max_branches}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={p.is_public ? "outline" : "primary"}
                  disabled={togglingCode === p.code}
                  onClick={() => handleQuickTogglePublic(p)}
                >
                  {togglingCode === p.code ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : p.is_public ? (
                    isAr ? "إخفاء" : "Hide"
                  ) : isAr ? (
                    "إظهار"
                  ) : (
                    "Show"
                  )}
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => loadIntoForm(p)}>
                  {isAr ? "تعديل" : "Edit"}
                </Button>
              </div>
            </Card>
          ))}
        </div>

        <Card className="lg:col-span-5 p-6">
          <form onSubmit={handleSave} className="space-y-3.5">
            <h2 className="text-base font-bold text-slate-900">
              {isAr ? "إنشاء أو تحديث خطة" : "Create / Update Plan"}
            </h2>
            {error && <p className="text-xs text-rose-600">{error}</p>}
            {savedOk && (
              <p className="text-xs text-emerald-700 font-semibold">
                {isAr ? "تم حفظ الباقة في قاعدة البيانات." : "Plan saved successfully."}
              </p>
            )}

            <div className="space-y-1">
              <Label>Code</Label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} required dir="ltr" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Name (EN)</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Name (AR)</Label>
                <Input value={nameAr} onChange={(e) => setNameAr(e.target.value)} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Price (EGP)</Label>
                <Input
                  type="number"
                  min={0}
                  value={priceEgp}
                  onChange={(e) => setPriceEgp(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label>Months / Cycle</Label>
                <Input
                  type="number"
                  min={1}
                  value={billingMonths}
                  onChange={(e) => setBillingMonths(Number(e.target.value))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Max Loyalty Programs</Label>
                <Input
                  type="number"
                  min={1}
                  value={maxPrograms}
                  onChange={(e) => setMaxPrograms(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label>Max Branches</Label>
                <Input
                  type="number"
                  min={1}
                  value={maxBranches}
                  onChange={(e) => setMaxBranches(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="flex items-center justify-between py-1">
              <Label>Active</Label>
              <Switch checked={isActive} onCheckedChange={setIsActive} />
            </div>
            <div className="flex items-center justify-between py-1">
              <Label>Visible on Public Pricing / Apply</Label>
              <Switch checked={isPublic} onCheckedChange={setIsPublic} />
            </div>

            <Button type="submit" variant="primary" className="w-full" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>{isAr ? "حفظ الباقة" : "Save Plan"}</span>
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
