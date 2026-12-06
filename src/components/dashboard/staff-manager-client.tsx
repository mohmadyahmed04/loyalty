"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, ShieldOff, UserCheck, UserPlus, XCircle } from "lucide-react";
import type { AppLocale } from "@/config/brand";
import {
  inviteStaffAction,
  revokeStaffInvitationAction,
  updateStaffMembershipStatusAction,
} from "@/actions/merchant";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatShortDate } from "@/lib/utils";

interface StaffManagerClientProps {
  locale: AppLocale;
  branches: Array<{ id: string; name: string }>;
  members: Array<{
    id: string;
    user_id: string;
    role: "OWNER" | "STAFF";
    status: string;
    full_name: string | null;
    email: string | null;
    branch_name: string | null;
  }>;
  invitations: Array<{
    id: string;
    email: string;
    status: string;
    expires_at: string;
    branch_name: string | null;
  }>;
}

export function StaffManagerClient({
  locale,
  branches,
  members,
  invitations,
}: StaffManagerClientProps) {
  const router = useRouter();
  const isAr = locale === "ar";
  const [email, setEmail] = React.useState("");
  const [branchId, setBranchId] = React.useState(branches[0]?.id || "");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [inviteLink, setInviteLink] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInviteLink(null);
    const res = await inviteStaffAction({ email, branchId: branchId || null });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setEmail("");
    setInviteLink(res.inviteUrl);
    router.refresh();
  }

  async function copyInvite() {
    if (!inviteLink) return;
    await navigator.clipboard.writeText(inviteLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {isAr ? "إدارة الموظفين" : "Staff & Cashiers"}
        </h1>
        <p className="text-sm text-slate-500">
          {isAr
            ? "ادعُ موظفي الكاشير للوصول إلى الماسح الضوئي فقط بدون صلاحية الإعدادات أو الاشتراكات."
            : "Invite counter staff to access the QR scanner and bounded customer lookup—never billing or sensitive settings."}
        </p>
      </div>

      {/* Invite Form */}
      <Card className="p-5 sm:p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">
          {isAr ? "دعوة موظف جديد" : "Invite a Staff Member"}
        </h2>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleInvite} className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-5 space-y-1.5">
            <Label>{isAr ? "البريد الإلكتروني للموظف" : "Staff Email"}</Label>
            <Input
              type="email"
              required
              placeholder="cashier@yourshop.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="sm:col-span-4 space-y-1.5">
            <Label>{isAr ? "الفرع الافتراضي" : "Default Branch"}</Label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <Button type="submit" variant="primary" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              <span>{isAr ? "إنشاء دعوة" : "Generate Invite"}</span>
            </Button>
          </div>
        </form>

        {inviteLink && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3.5 space-y-2">
            <p className="text-xs font-semibold text-indigo-950">
              {isAr
                ? "شارك رابط الدعوة الخاص مع الموظف (صالح لمدة ٧ أيام):"
                : "Share this private invite link with your staff member (expires in 7 days):"}
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-lg bg-white px-3 py-2 text-xs font-mono text-slate-700 truncate border border-indigo-200">
                {inviteLink}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={copyInvite}>
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? (isAr ? "نُسخ" : "Copied") : isAr ? "نسخ" : "Copy"}</span>
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Active Team */}
      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          {isAr ? "فريق العمل" : "Team Members"}
        </h2>
        <div className="divide-y divide-zinc-100">
          {members.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {m.full_name || m.email || m.user_id.slice(0, 8)}
                  </p>
                  <Badge variant={m.role === "OWNER" ? "indigo" : "neutral"}>{m.role}</Badge>
                  <Badge variant={m.status === "ACTIVE" ? "success" : "danger"}>{m.status}</Badge>
                </div>
                <p className="text-xs text-slate-500">
                  {m.email} {m.branch_name ? `• ${m.branch_name}` : ""}
                </p>
              </div>
              {m.role === "STAFF" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    await updateStaffMembershipStatusAction(
                      m.id,
                      m.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
                    );
                    router.refresh();
                  }}
                >
                  {m.status === "ACTIVE" ? (
                    <>
                      <ShieldOff className="h-3.5 w-3.5" />
                      <span>{isAr ? "إيقاف" : "Suspend"}</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>{isAr ? "تفعيل" : "Reactivate"}</span>
                    </>
                  )}
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Pending Invitations */}
      {invitations.length > 0 && (
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {isAr ? "الدعوات المعلقة" : "Staff Invitations"}
          </h2>
          <div className="divide-y divide-zinc-100">
            {invitations.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between py-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{inv.email}</p>
                  <p className="text-slate-500">
                    {inv.branch_name || "Default branch"} • {isAr ? "تنتهي في" : "Expires"}{" "}
                    {formatShortDate(inv.expires_at, locale)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={inv.status === "PENDING" ? "warning" : "neutral"}>
                    {inv.status}
                  </Badge>
                  {inv.status === "PENDING" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await revokeStaffInvitationAction(inv.id);
                        router.refresh();
                      }}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>{isAr ? "إلغاء" : "Revoke"}</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
