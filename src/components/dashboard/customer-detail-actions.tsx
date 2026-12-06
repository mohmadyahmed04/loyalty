"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, ShieldAlert } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { anonymizeCustomerAction } from "@/actions/merchant";
import { reissueCustomerCardAction } from "@/actions/scanner";
import { Button } from "@/components/ui/button";

export function CustomerDetailActions({
  locale,
  customerId,
  loyaltyAccountId,
  isAnonymized,
}: {
  locale: AppLocale;
  customerId: string;
  loyaltyAccountId: string | null;
  isAnonymized: boolean;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [loading, setLoading] = React.useState(false);
  const [reissuedUrl, setReissuedUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleReissue() {
    if (!loyaltyAccountId) return;
    setLoading(true);
    setError(null);
    const res = await reissueCustomerCardAction(loyaltyAccountId);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReissuedUrl(res.cardUrl);
  }

  async function handleAnonymize() {
    const confirmed = window.confirm(
      isAr
        ? "هل أنت متأكد من إخفاء هوية هذا العميل؟ سيتم مسح بياناته الشخصية وإلغاء بطاقته نهائياً."
        : "Anonymize this customer? Personal identifiers will be scrubbed and their active digital card revoked permanently.",
    );
    if (!confirmed) return;

    setLoading(true);
    setError(null);
    const res = await anonymizeCustomerAction(customerId);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {loyaltyAccountId && !isAnonymized && (
          <Button type="button" variant="outline" size="sm" onClick={handleReissue} disabled={loading}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
            <span>{isAr ? "إصدار رابط بطاقة جديد" : "Re-issue Card Link"}</span>
          </Button>
        )}
        {!isAnonymized && (
          <Button type="button" variant="destructive" size="sm" onClick={handleAnonymize} disabled={loading}>
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>{isAr ? "إخفاء بيانات العميل" : "Anonymize Customer"}</span>
          </Button>
        )}
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}
      {reissuedUrl && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950 font-mono break-all">
          {reissuedUrl}
        </div>
      )}
    </div>
  );
}
