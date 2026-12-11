"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { CUSTOMER_SEGMENT_LABELS, type CustomerSegmentKey } from "@/lib/crm/segmentation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CustomerFilterBarProps {
  locale: AppLocale;
  initialQuery: string;
  initialSegment: CustomerSegmentKey | "ALL";
  initialConsent: string;
  initialSort: string;
}

export function CustomerFilterBar({
  locale,
  initialQuery,
  initialSegment,
  initialConsent,
  initialSort,
}: CustomerFilterBarProps) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [isPending, startTransition] = React.useTransition();

  const [q, setQ] = React.useState(initialQuery);
  const [segment, setSegment] = React.useState(initialSegment);
  const [consent, setConsent] = React.useState(initialConsent);
  const [sort, setSort] = React.useState(initialSort);

  function navigateWithFilters(next: {
    q?: string;
    segment?: string;
    consent?: string;
    sort?: string;
  }) {
    const params = new URLSearchParams();
    const nq = (next.q ?? q).trim();
    const nseg = next.segment ?? segment;
    const ncon = next.consent ?? consent;
    const nsort = next.sort ?? sort;

    if (nq) params.set("q", nq);
    if (nseg && nseg !== "ALL") params.set("segment", nseg);
    if (ncon && ncon !== "ALL") params.set("consent", ncon);
    if (nsort && nsort !== "created_desc") params.set("sort", nsort);

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/merchant/customers?${qs}` : "/merchant/customers");
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    navigateWithFilters({});
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
      <Input
        name="q"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={isAr ? "بحث بالاسم أو الهاتف..." : "Search by name or phone..."}
      />
      <select
        name="segment"
        value={segment}
        onChange={(e) => {
          const val = e.target.value as CustomerSegmentKey | "ALL";
          setSegment(val);
          navigateWithFilters({ segment: val });
        }}
        className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-slate-800"
      >
        <option value="ALL">{isAr ? "كل الشرائح" : "All Segments"}</option>
        {(Object.keys(CUSTOMER_SEGMENT_LABELS) as CustomerSegmentKey[]).map((k) => (
          <option key={k} value={k}>
            {isAr ? CUSTOMER_SEGMENT_LABELS[k].ar : CUSTOMER_SEGMENT_LABELS[k].en}
          </option>
        ))}
      </select>
      <select
        name="consent"
        value={consent}
        onChange={(e) => {
          const val = e.target.value;
          setConsent(val);
          navigateWithFilters({ consent: val });
        }}
        className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-slate-800"
      >
        <option value="ALL">{isAr ? "كل حالات الموافقة" : "All Consent States"}</option>
        <option value="GRANTED">{isAr ? "موافقة تسويقية" : "Marketing Opt-In"}</option>
        <option value="DENIED">{isAr ? "بدون موافقة تسويق" : "No Marketing Consent"}</option>
      </select>
      <select
        name="sort"
        value={sort}
        onChange={(e) => {
          const val = e.target.value;
          setSort(val);
          navigateWithFilters({ sort: val });
        }}
        className="h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-slate-800"
      >
        <option value="created_desc">{isAr ? "الأحدث تسجيلاً" : "Newest Enrolled"}</option>
        <option value="visits_desc">{isAr ? "الأكثر زيارات" : "Most Visits"}</option>
        <option value="last_visit_desc">{isAr ? "أحدث زيارة" : "Most Recent Visit"}</option>
      </select>
      <Button type="submit" variant="default" disabled={isPending}>
        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
        <span>{isAr ? "تطبيق" : "Filter"}</span>
      </Button>
    </form>
  );
}
