"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { formatLocalizedLedgerEntryType } from "@/lib/loyalty/localization";
import { Button } from "@/components/ui/button";

interface VisitsFilterBarProps {
  locale: AppLocale;
  initialDays: string;
  initialBranchId: string;
  initialStaffId: string;
  initialEntryType: string;
  branches: Array<{ id: string; name: string }>;
  staffOptions: Array<{ id: string; label: string }>;
}

const ENTRY_TYPES = [
  "VISIT_STAMP",
  "WELCOME_STAMP",
  "REWARD_ISSUED",
  "REWARD_REDEEMED",
  "CYCLE_RESET",
] as const;

export function VisitsFilterBar({
  locale,
  initialDays,
  initialBranchId,
  initialStaffId,
  initialEntryType,
  branches,
  staffOptions,
}: VisitsFilterBarProps) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [isPending, startTransition] = React.useTransition();

  const [days, setDays] = React.useState(initialDays);
  const [branchId, setBranchId] = React.useState(initialBranchId);
  const [staffId, setStaffId] = React.useState(initialStaffId);
  const [entryType, setEntryType] = React.useState(initialEntryType);

  function applyFilters(next?: Partial<{
    days: string;
    branchId: string;
    staffId: string;
    entryType: string;
  }>) {
    const params = new URLSearchParams();
    const d = next?.days ?? days;
    const b = next?.branchId ?? branchId;
    const s = next?.staffId ?? staffId;
    const e = next?.entryType ?? entryType;
    if (d) params.set("days", d);
    if (b) params.set("branchId", b);
    if (s) params.set("staffId", s);
    if (e) params.set("entryType", e);
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/merchant/visits?${qs}` : "/merchant/visits");
    });
  }

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        applyFilters();
      }}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
    >
      <select
        name="days"
        value={days}
        onChange={(e) => {
          setDays(e.target.value);
          applyFilters({ days: e.target.value });
        }}
        className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm"
      >
        <option value="">{isAr ? "كل التواريخ" : "All dates"}</option>
        <option value="7">{isAr ? "آخر ٧ أيام" : "Last 7 days"}</option>
        <option value="30">{isAr ? "آخر ٣٠ يوم" : "Last 30 days"}</option>
        <option value="90">{isAr ? "آخر ٩٠ يوم" : "Last 90 days"}</option>
      </select>

      <select
        name="branchId"
        value={branchId}
        onChange={(e) => {
          setBranchId(e.target.value);
          applyFilters({ branchId: e.target.value });
        }}
        className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm"
      >
        <option value="">{isAr ? "كل الفروع" : "All branches"}</option>
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>

      <select
        name="staffId"
        value={staffId}
        onChange={(e) => {
          setStaffId(e.target.value);
          applyFilters({ staffId: e.target.value });
        }}
        className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm"
      >
        <option value="">{isAr ? "كل الموظفين" : "All staff"}</option>
        {staffOptions.map((st) => (
          <option key={st.id} value={st.id}>
            {st.label}
          </option>
        ))}
      </select>

      <select
        name="entryType"
        value={entryType}
        onChange={(e) => {
          setEntryType(e.target.value);
          applyFilters({ entryType: e.target.value });
        }}
        className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm"
      >
        <option value="">{isAr ? "كل الأنواع" : "All types"}</option>
        {ENTRY_TYPES.map((type) => (
          <option key={type} value={type}>
            {formatLocalizedLedgerEntryType(type, locale)}
          </option>
        ))}
      </select>

      <Button type="submit" variant="default" disabled={isPending}>
        {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        <span>{isAr ? "تصفية" : "Apply Filters"}</span>
      </Button>
    </form>
  );
}
