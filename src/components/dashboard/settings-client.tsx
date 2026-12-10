"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Plus, Upload } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { BUSINESS_CATEGORIES, type BusinessCategory } from "@/lib/loyalty/types";
import { CATEGORY_LABELS } from "@/lib/loyalty/templates";
import { createBranchAction, updateOrganizationSettingsAction } from "@/actions/merchant";
import { prepareLogoUploadFile } from "@/lib/loyalty/client-image-upload";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

interface SettingsClientProps {
  locale: AppLocale;
  organization: {
    id: string;
    name: string;
    slug: string;
    category: BusinessCategory;
    logo_url: string | null;
    address: string | null;
    phone_e164: string | null;
    preferred_language: "en" | "ar";
  };
  branches: Array<{
    id: string;
    name: string;
    address: string | null;
    phone_e164: string | null;
    is_default: boolean;
  }>;
}

export function SettingsClient({ locale, organization, branches }: SettingsClientProps) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [name, setName] = React.useState(organization.name);
  const [category, setCategory] = React.useState<BusinessCategory>(organization.category);
  const [address, setAddress] = React.useState(organization.address || "");
  const [phone, setPhone] = React.useState(organization.phone_e164 || "");
  const [preferredLanguage, setPreferredLanguage] = React.useState<"en" | "ar">(
    organization.preferred_language,
  );
  const [logoUrl, setLogoUrl] = React.useState<string | null>(organization.logo_url);
  const [logoStoragePath, setLogoStoragePath] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [branchName, setBranchName] = React.useState("");
  const [branchAddress, setBranchAddress] = React.useState("");
  const [addingBranch, setAddingBranch] = React.useState(false);

  async function handleLogoUpload(file: File) {
    const optimized = await prepareLogoUploadFile(file);
    const fd = new FormData();
    fd.append("file", optimized);
    fd.append("kind", "logo");
    fd.append("organizationId", organization.id);
    const res = await fetch("/api/upload/logo", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Upload failed");
      return;
    }
    setLogoUrl(data.url);
    setLogoStoragePath(data.storagePath);
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    const res = await updateOrganizationSettingsAction({
      name,
      category,
      address,
      phone,
      preferredLanguage,
      logoUrl,
      logoStoragePath,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  async function handleAddBranch(e: React.FormEvent) {
    e.preventDefault();
    setAddingBranch(true);
    setError(null);
    const res = await createBranchAction({ name: branchName, address: branchAddress });
    setAddingBranch(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setBranchName("");
    setBranchAddress("");
    router.refresh();
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "إعدادات النشاط" : "Business Settings"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "حدّث بيانات المتجر والشعار والفروع."
            : "Manage your brand identity, contact details, and physical branches."}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {saved && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>{isAr ? "تم حفظ الإعدادات." : "Settings saved successfully."}</span>
        </div>
      )}

      <Card className="p-6">
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{isAr ? "اسم النشاط" : "Business Name"}</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>{isAr ? "التصنيف" : "Category"}</Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as BusinessCategory)}
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
              >
                {BUSINESS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c][locale]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{isAr ? "الهاتف" : "Phone Number"}</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+20 100 123 4567" />
            </div>
            <div className="space-y-1.5">
              <Label>{isAr ? "اللغة الافتراضية" : "Preferred Language"}</Label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as "en" | "ar")}
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
              >
                <option value="en">English (LTR)</option>
                <option value="ar">العربية (RTL)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>{isAr ? "العنوان" : "Address"}</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label>{isAr ? "الشعار" : "Logo"}</Label>
            <div className="flex items-center gap-3">
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt={name}
                  className="h-12 w-12 rounded-xl border border-zinc-200 object-cover"
                />
              )}
              <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-zinc-100">
                <Upload className="h-3.5 w-3.5" />
                <span>{isAr ? "تحديث الشعار" : "Upload new logo"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleLogoUpload(f);
                  }}
                />
              </label>
            </div>
          </div>

          <Button type="submit" variant="primary" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isAr ? "حفظ التغييرات" : "Save Settings"}</span>
          </Button>
        </form>
      </Card>

      {/* Branches */}
      <Card className="p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">
          {isAr ? "الفروع" : "Branches"}
        </h2>

        <div className="divide-y divide-zinc-100">
          {branches.map((b) => (
            <div key={b.id} className="flex items-center justify-between py-2.5 text-sm">
              <div>
                <p className="font-medium text-slate-900">{b.name}</p>
                {b.address && <p className="text-xs text-slate-500">{b.address}</p>}
              </div>
              {b.is_default && <Badge variant="indigo">{isAr ? "افتراضي" : "Default"}</Badge>}
            </div>
          ))}
        </div>

        <form onSubmit={handleAddBranch} className="grid grid-cols-1 gap-2 sm:grid-cols-12 pt-2 border-t border-zinc-100">
          <Input
            className="sm:col-span-5"
            placeholder={isAr ? "اسم الفرع الجديد" : "New branch name"}
            value={branchName}
            onChange={(e) => setBranchName(e.target.value)}
            required
          />
          <Input
            className="sm:col-span-5"
            placeholder={isAr ? "العنوان (اختياري)" : "Address (optional)"}
            value={branchAddress}
            onChange={(e) => setBranchAddress(e.target.value)}
          />
          <Button type="submit" variant="outline" className="sm:col-span-2" disabled={addingBranch}>
            <Plus className="h-4 w-4" />
            <span>{isAr ? "إضافة" : "Add"}</span>
          </Button>
        </form>
      </Card>
    </div>
  );
}
