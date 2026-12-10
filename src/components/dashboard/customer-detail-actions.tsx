"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  anonymizeCustomerAction,
  updateCustomerPrivacyAndCorrectionAction,
} from "@/actions/merchant";
import {
  createStaffRecoveryCodeAction,
  reissueCustomerCardAction,
} from "@/actions/scanner";
import { Button } from "@/components/ui/button";

export function CustomerDetailActions({
  locale,
  customerId,
  loyaltyAccountId,
  isAnonymized,
  marketingConsent,
}: {
  locale: AppLocale;
  customerId: string;
  loyaltyAccountId: string | null;
  isAnonymized: boolean;
  marketingConsent?: boolean;
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [loading, setLoading] = React.useState(false);
  const [reissuedUrl, setReissuedUrl] = React.useState<string | null>(null);
  const [recoveryInfo, setRecoveryInfo] = React.useState<{
    code: string;
    expiresAt: string;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleReissue() {
    if (!loyaltyAccountId || loading) return;
    setLoading(true);
    setError(null);
    const res = await reissueCustomerCardAction(loyaltyAccountId);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReissuedUrl(res.cardUrl);
    router.refresh();
  }

  async function handleCreateRecoveryCode() {
    if (!loyaltyAccountId || loading) return;
    setLoading(true);
    setError(null);
    const res = await createStaffRecoveryCodeAction(loyaltyAccountId);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setRecoveryInfo({
      code: res.recoveryCode,
      expiresAt: res.expiresAt,
    });
  }

  async function handleAnonymize() {
    if (loading) return;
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
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCreateRecoveryCode}
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              <span>
                {isAr ? "رمز استرجاع (١٥ دقيقة)" : "15m Recovery Code"}
              </span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleReissue} disabled={loading}>
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
              <span>{isAr ? "تدوير رابط البطاقة" : "Rotate Card Link"}</span>
            </Button>
          </>
        )}
        {!isAnonymized && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                setLoading(true);
                const res = await updateCustomerPrivacyAndCorrectionAction({
                  customerId,
                  marketingConsent: !marketingConsent,
                });
                setLoading(false);
                if (!res.ok) setError(res.error);
                else router.refresh();
              }}
              disabled={loading}
            >
              <span>
                {marketingConsent
                  ? isAr
                    ? "سحب موافقة التسويق"
                    : "Withdraw Marketing Consent"
                  : isAr
                    ? "تسجيل موافقة التسويق"
                    : "Grant Marketing Consent"}
              </span>
            </Button>
            <Button type="button" variant="destructive" size="sm" onClick={handleAnonymize} disabled={loading}>
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>{isAr ? "إخفاء بيانات العميل" : "Anonymize Customer"}</span>
            </Button>
          </>
        )}
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {recoveryInfo && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 space-y-1">
          <p className="font-semibold">
            {isAr
              ? "رمز استرجاع لمرة واحدة (صالح لمدة ١٥ دقيقة بعد التحقق من هوية العميل):"
              : "One-time recovery code (valid 15 min after verifying customer identity):"}
          </p>
          <p className="font-mono text-base font-bold tracking-wider select-all" dir="ltr">
            {recoveryInfo.code}
          </p>
        </div>
      )}

      {reissuedUrl && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950 font-mono break-all">
          {reissuedUrl}
        </div>
      )}
    </div>
  );
}
