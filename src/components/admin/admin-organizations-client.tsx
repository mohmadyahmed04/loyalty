"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AppLocale } from "@/config/brand";
import {
  adminDeleteOrganizationAction,
  adminGrantComplimentarySubscriptionAction,
  adminPurgeE2ETestDataAction,
  adminSetOrganizationStatusAction,
  adminSuspendOrRestoreSubscriptionAction,
} from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { formatShortDate } from "@/lib/utils";

export interface OrgRow {
  id: string;
  name: string;
  slug: string;
  category: string;
  status: "ACTIVE" | "SUSPENDED";
  migration_review_status: string;
  suspension_reason?: string | null;
  created_at: string;
  owner_name?: string | null;
  owner_email?: string | null;
  owner_phone?: string | null;
  subscription_status?: string;
  plan_code?: string;
  starts_at?: string | null;
  current_period_ends_at?: string | null;
  is_complimentary?: boolean;
  complimentary_reason?: string | null;
  subscription_suspension_reason?: string | null;
  programs_count?: number;
  cards_count?: number;
  visits_count?: number;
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
  const [notice, setNotice] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");

  const [compOrgId, setCompOrgId] = React.useState<string | null>(null);
  const [compReason, setCompReason] = React.useState("");
  const [compDays, setCompDays] = React.useState("14");
  const [purging, setPurging] = React.useState(false);

  const hasE2EOrgs = React.useMemo(
    () => organizations.some((o) => o.slug.startsWith("e2e-cafe-") || o.name.startsWith("E2E Cafe ")),
    [organizations],
  );

  async function handleDeleteOrg(org: OrgRow) {
    const ok = window.confirm(
      isAr
        ? `هل أنت متأكد من حذف المتجر "${org.name}" وكل مدفوعاته وبياناته نهائياً؟`
        : `Permanently delete merchant "${org.name}" and all its payments/records?`,
    );
    if (!ok) return;
    setBusyId(org.id);
    setError(null);
    setNotice(null);
    const res = await adminDeleteOrganizationAction(org.id);
    setBusyId(null);
    if (!res.ok) setError(res.error);
    else setNotice(isAr ? `تم حذف "${org.name}" بنجاح.` : `Deleted "${org.name}".`);
    router.refresh();
  }

  async function handlePurgeE2E() {
    const ok = window.confirm(
      isAr
        ? "هل تريد حذف جميع متاجر ومدفوعات الاختبار الوهمية (E2E Cafe) فقط مع الإبقاء على التجار الحقيقيين؟"
        : "Delete all E2E test merchants and their test payments while preserving real merchants?",
    );
    if (!ok) return;
    setPurging(true);
    setError(null);
    setNotice(null);
    const res = await adminPurgeE2ETestDataAction();
    setPurging(false);
    if (!res.ok) setError(res.error);
    else
      setNotice(
        isAr
          ? `تم حذف ${res.deletedCount} حساب اختبار وهمي بنجاح.`
          : `Purged ${res.deletedCount} E2E test account(s).`,
      );
    router.refresh();
  }

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return organizations.filter((o) => {
      if (statusFilter !== "ALL" && o.subscription_status !== statusFilter && o.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.slug.toLowerCase().includes(q) ||
        (o.owner_email || "").toLowerCase().includes(q) ||
        (o.owner_name || "").toLowerCase().includes(q) ||
        (o.owner_phone || "").toLowerCase().includes(q) ||
        o.id.toLowerCase().includes(q)
      );
    });
  }, [organizations, search, statusFilter]);

  async function toggleOrgStatus(org: OrgRow) {
    let reason: string | undefined;
    if (org.status === "ACTIVE") {
      const input = window.prompt(
        isAr ? "أدخل سبب تعليق حساب المتجر:" : "Enter reason for suspending merchant account:",
      );
      if (!input || input.trim().length < 3) return;
      reason = input.trim();
    }
    setBusyId(org.id);
    setError(null);
    setNotice(null);
    const res = await adminSetOrganizationStatusAction(
      org.id,
      org.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
      reason,
    );
    setBusyId(null);
    if (!res.ok) setError(res.error);
    else setNotice(isAr ? "تم تحديث حالة المتجر." : "Merchant account status updated.");
    router.refresh();
  }

  async function toggleSubSuspend(org: OrgRow) {
    const isSubSuspended = org.subscription_status === "SUSPENDED";
    let reason: string | undefined;
    if (!isSubSuspended) {
      const input = window.prompt(
        isAr ? "أدخل سبب إيقاف الاشتراك:" : "Enter reason for suspending subscription:",
      );
      if (!input || input.trim().length < 3) return;
      reason = input.trim();
    }
    setBusyId(org.id);
    setError(null);
    setNotice(null);
    const res = await adminSuspendOrRestoreSubscriptionAction({
      organizationId: org.id,
      action: isSubSuspended ? "RESTORE" : "SUSPEND",
      reason,
    });
    setBusyId(null);
    if (!res.ok) setError(res.error);
    else setNotice(isAr ? "تم تحديث حالة الاشتراك." : "Subscription status updated.");
    router.refresh();
  }

  async function grantComplimentary(e: React.FormEvent) {
    e.preventDefault();
    if (!compOrgId) return;
    const days = Math.max(1, Math.min(365, Number(compDays) || 14));
    const expiresAt = new Date(Date.now() + days * 86400_000).toISOString();

    setBusyId(compOrgId);
    setError(null);
    setNotice(null);
    const res = await adminGrantComplimentarySubscriptionAction({
      organizationId: compOrgId,
      expiresAt,
      reason: compReason,
      planCode: "starter",
    });
    setBusyId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setCompOrgId(null);
    setCompReason("");
    setNotice(
      isAr
        ? "تم منح صلاحية مجانية مؤقتة (بدون تسجيل إيرادات)."
        : "Complimentary access granted (no revenue recorded).",
    );
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142431]">
            {isAr ? "إدارة المتاجر والاشتراكات" : "Merchant Management"}
          </h1>
          <p className="text-sm text-[#64748B]">
            {isAr
              ? "متابعة المتاجر، حالة الاشتراك، البطاقات، الزيارات، والتفعيل أو التعليق المباشر."
              : "Manage merchant accounts, subscription states, usage counts, and manual admin overrides."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasE2EOrgs && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={purging}
              onClick={handlePurgeE2E}
            >
              {purging
                ? isAr
                  ? "جارٍ التنظيف..."
                  : "Purging..."
                : isAr
                  ? "حذف حسابات الاختبار الوهمية (E2E)"
                  : "Purge E2E Test Accounts"}
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/payments">
              {isAr ? "مراجعة طلبات الدفع" : "Review Payment Requests"}
            </Link>
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-[10px] border border-rose-200 bg-rose-50 p-3 text-xs text-[#DC3545]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[10px] border border-emerald-200 bg-emerald-50 p-3 text-xs text-[#16805D]">
          {notice}
        </div>
      )}

      {/* Search & Filter */}
      <Card className="p-4 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px]">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isAr
                ? "بحث بالاسم، البريد، الموبايل، أو المعرف..."
                : "Search by business, owner, email, phone, or ID..."
            }
          />
        </div>
        <div className="w-52">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">{isAr ? "كل الحالات" : "All Statuses"}</option>
            <option value="UNPAID">UNPAID</option>
            <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="EXPIRED">EXPIRED</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </Select>
        </div>
      </Card>

      {/* Complimentary Grant Panel */}
      {compOrgId && (
        <Card className="p-5 border-[#E4AD45]/50 bg-[#E4AD45]/8 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#142431]">
              {isAr
                ? "منح اشتراك مجاني مؤقت (للاختبار الداخلي / بدون إيرادات)"
                : "Grant Audited Complimentary Access (No Revenue Recorded)"}
            </h2>
            <Button type="button" size="sm" variant="ghost" onClick={() => setCompOrgId(null)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
          </div>
          <form onSubmit={grantComplimentary} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2 space-y-1">
              <Label>{isAr ? "السبب الإلزامي" : "Mandatory Reason"}</Label>
              <Input
                required
                minLength={3}
                value={compReason}
                onChange={(e) => setCompReason(e.target.value)}
                placeholder={isAr ? "اختبار داخلي / شريك تجريبي..." : "Internal QA / Founding pilot"}
              />
            </div>
            <div className="space-y-1">
              <Label>{isAr ? "المدة (أيام)" : "Duration (days)"}</Label>
              <Input
                type="number"
                min={1}
                max={365}
                value={compDays}
                onChange={(e) => setCompDays(e.target.value)}
              />
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" variant="primary" size="sm" disabled={busyId === compOrgId}>
                {isAr ? "تأكيد المنح المجاني" : "Confirm Complimentary Grant"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-[#E2E8F0] bg-[#F8F9FB] text-xs font-semibold text-[#64748B]">
            <tr>
              <th className="px-4 py-3 text-start">{isAr ? "المتجر والمالك" : "Merchant & Owner"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "حالة الحساب" : "Account"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الاشتراك" : "Subscription"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الانتهاء" : "Expires"}</th>
              <th className="px-4 py-3 text-start">{isAr ? "الاستخدام" : "Usage"}</th>
              <th className="px-4 py-3 text-end">{isAr ? "الإجراءات" : "Admin Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {filtered.map((org) => (
              <tr key={org.id} className="hover:bg-[#F8F9FB]/60">
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#142431]">{org.name}</p>
                  <p className="text-xs text-[#64748B]">
                    {org.owner_name || "—"} • {org.owner_email || "—"}
                    {org.owner_phone ? ` • ${org.owner_phone}` : ""}
                  </p>
                  <p className="font-mono text-[11px] text-[#64748B]" dir="ltr">
                    {org.id.slice(0, 8)} • {formatShortDate(org.created_at, locale)}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <Badge variant={org.status === "ACTIVE" ? "success" : "danger"}>
                    {org.status}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={
                        org.subscription_status === "ACTIVE"
                          ? "success"
                          : org.subscription_status === "PENDING_PAYMENT"
                            ? "warning"
                            : org.subscription_status === "SUSPENDED" ||
                                org.subscription_status === "EXPIRED"
                              ? "danger"
                              : "neutral"
                      }
                    >
                      {org.subscription_status || "UNPAID"}
                    </Badge>
                    {org.is_complimentary && <Badge variant="gold">COMPLIMENTARY</Badge>}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-[#64748B] tabular-nums">
                  {org.current_period_ends_at
                    ? formatShortDate(org.current_period_ends_at, locale)
                    : "—"}
                </td>
                <td className="px-4 py-3 text-xs text-[#64748B] tabular-nums">
                  {org.programs_count ?? 0} prog • {org.cards_count ?? 0} cards •{" "}
                  {org.visits_count ?? 0} visits
                </td>
                <td className="px-4 py-3 text-end">
                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === org.id}
                      onClick={() => toggleSubSuspend(org)}
                    >
                      {org.subscription_status === "SUSPENDED"
                        ? isAr
                          ? "استعادة الاشتراك"
                          : "Restore Sub"
                        : isAr
                          ? "إيقاف الاشتراك"
                          : "Suspend Sub"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === org.id}
                      onClick={() => setCompOrgId(org.id)}
                    >
                      {isAr ? "منح مجاني" : "Complimentary"}
                    </Button>
                    <Button
                      size="sm"
                      variant={org.status === "ACTIVE" ? "destructive" : "primary"}
                      disabled={busyId === org.id}
                      onClick={() => toggleOrgStatus(org)}
                    >
                      {org.status === "ACTIVE"
                        ? isAr
                          ? "تعليق الحساب"
                          : "Suspend Acct"
                        : isAr
                          ? "تفعيل الحساب"
                          : "Restore Acct"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                      disabled={busyId === org.id}
                      onClick={() => handleDeleteOrg(org)}
                    >
                      {isAr ? "حذف" : "Delete"}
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
