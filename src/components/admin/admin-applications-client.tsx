"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { adminReissueMerchantInvitationAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/utils";

export interface MerchantApplicationRow {
  id: string;
  owner_name: string;
  business_name: string;
  business_category: string;
  email: string;
  phone_masked: string;
  plan_code: string;
  status: string;
  created_at: string;
  invitation_status: string | null;
}

export function AdminApplicationsClient({
  locale,
  applications,
}: {
  locale: AppLocale;
  applications: MerchantApplicationRow[];
}) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleReissue(appId: string) {
    setBusyId(appId);
    setError(null);
    const res = await adminReissueMerchantInvitationAction(appId);
    setBusyId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setInviteUrl(res.invitationUrl);
    router.refresh();
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "طلبات انضمام التجار" : "Merchant Pre-Registration Applications"}
        </h1>
          <p className="text-sm text-[#64748B]">
            {isAr
              ? "متابعة الطلبات السابقة وإصدار رابط إعداد حساب آمن لمرة واحدة لأي تاجر معتمد لم يفعّل حسابه بعد."
              : "Inspect legacy applications and generate single-use account setup links for approved merchants without an account."}
          </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {inviteUrl && (
        <Card className="p-4 border-indigo-200 bg-indigo-50 space-y-2">
          <p className="text-xs font-bold text-indigo-950">
            {isAr ? "رابط الدعوة الجديد (صالح ٧ أيام):" : "Reissued Single-Use Invitation Link (7d TTL):"}
          </p>
          <div className="flex items-center gap-2">
            <Input value={inviteUrl} readOnly dir="ltr" className="font-mono text-xs bg-white" />
            <Button type="button" size="sm" variant="primary" onClick={copyInvite}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto">
        {applications.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {isAr ? "لا توجد طلبات بعد." : "No merchant applications yet."}
          </div>
        ) : (
          <table className="w-full text-start text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start">{isAr ? "النشاط / المالك" : "Business / Owner"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "البريد والهاتف" : "Email / Phone"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "الباقة" : "Plan"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "حالة الطلب" : "Status"}</th>
                <th className="px-4 py-3 text-start">{isAr ? "تاريخ الطلب" : "Submitted"}</th>
                <th className="px-4 py-3 text-end">{isAr ? "إجراء" : "Invite Action"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {applications.map((app) => (
                <tr key={app.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{app.business_name}</p>
                    <p className="text-xs text-slate-500">{app.owner_name}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p dir="ltr" className="font-mono">{app.email}</p>
                    <p dir="ltr" className="font-mono text-slate-400">{app.phone_masked}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{app.plan_code}</td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        app.status === "COMPLETED" || app.status === "APPROVED"
                          ? "success"
                          : app.status === "REJECTED"
                            ? "danger"
                            : "indigo"
                      }
                    >
                      {app.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDateTime(app.created_at, locale)}
                  </td>
                  <td className="px-4 py-3 text-end">
                    {app.status === "APPROVED" && app.invitation_status !== "ACCEPTED" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId === app.id}
                        onClick={() => handleReissue(app.id)}
                      >
                        {busyId === app.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <KeyRound className="h-3.5 w-3.5" />
                        )}
                        <span>{isAr ? "إعداد حساب التاجر" : "Setup Merchant Account"}</span>
                      </Button>
                    ) : (
                      <span className="text-xs text-slate-400">
                        {app.invitation_status || "—"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
