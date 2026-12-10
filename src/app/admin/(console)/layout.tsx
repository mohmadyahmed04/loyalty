import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Building2,
  ClipboardList,
  CreditCard,
  FileCheck2,
  LayoutDashboard,
  Layers,
  Palette,
  Settings,
  Shield,
  Users,
  HeartPulse,
  QrCode,
} from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLocale } from "@/lib/i18n/server";
import { RecallLogo } from "@/components/brand/recall-logo";
import { LanguageToggle } from "@/components/layout/language-toggle";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [, locale, pendingCountRes] = await Promise.all([
    requirePlatformAdmin(),
    getRequestLocale(),
    createSupabaseAdminClient()
      .from("payment_requests")
      .select("id", { count: "exact", head: true })
      .in("status", ["PENDING_VERIFICATION", "SUBMITTED"]),
  ]);
  const pendingCount = pendingCountRes.count ?? 0;
  const isAr = locale === "ar";

  const links = [
    { href: "/admin", label: isAr ? "نظرة عامة" : "Overview", icon: LayoutDashboard },
    { href: "/admin/customer-success", label: isAr ? "نجاح العملاء" : "Customer Success", icon: Users },
    { href: "/admin/activation", label: isAr ? "تفعيل التجار" : "Activation", icon: HeartPulse },
    { href: "/admin/health", label: isAr ? "صحة التجار" : "Merchant Health", icon: Shield },
    { href: "/admin/renewals", label: isAr ? "التجديد والاستعادة" : "Renewals & Win-Back", icon: CreditCard },
    { href: "/admin/revenue", label: isAr ? "الإيرادات" : "Revenue", icon: BarChart3 },
    { href: "/admin/payments", label: isAr ? "مراجعة المدفوعات" : "Payments", icon: FileCheck2 },
    { href: "/admin/applications", label: isAr ? "الطلبات" : "Applications", icon: ClipboardList },
    { href: "/admin/merchants", label: isAr ? "المتاجر" : "Merchants", icon: Building2 },
    { href: "/admin/programs", label: isAr ? "البرامج" : "Programs", icon: QrCode },
    { href: "/admin/customers", label: isAr ? "العملاء" : "Customers", icon: Users },
    { href: "/admin/subscriptions", label: isAr ? "الاشتراكات" : "Subscriptions", icon: CreditCard },
    { href: "/admin/plans", label: isAr ? "الباقات" : "Plans", icon: Layers },
    { href: "/admin/analytics", label: isAr ? "التحليلات" : "Analytics", icon: BarChart3 },
    { href: "/admin/audit-logs", label: isAr ? "سجل التدقيق" : "Audit Logs", icon: Activity },
    { href: "/admin/system-health", label: isAr ? "صحة النظام" : "Health", icon: HeartPulse },
    { href: "/admin/templates", label: isAr ? "القوالب" : "Templates", icon: Palette },
    { href: "/admin/settings", label: isAr ? "إعدادات InstaPay" : "Settings", icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <header className="border-b border-[#123E5C]/30 bg-[#142431] px-4 py-3.5 text-white sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="flex items-center">
              <RecallLogo variant="horizontal" theme="dark" size="sm" />
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#E4AD45]/40 bg-[#E4AD45]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#E4AD45]">
              <Shield className="h-3 w-3" />
              <span>{isAr ? "مدير المنصة" : "Super Admin"}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <LanguageToggle locale={locale} />
            <Link
              href="/"
              className="rounded-[10px] border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15 transition-colors"
            >
              {isAr ? "الموقع العام" : "Public Site"}
            </Link>
          </div>
        </div>

        <nav className="mx-auto mt-3.5 flex max-w-7xl flex-nowrap overflow-x-auto pb-1 md:flex-wrap md:overflow-visible items-center gap-1.5">
          {links.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-[#123E5C]/60 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#123E5C] hover:border-[#E4AD45]/40 transition-colors"
              >
                <Icon className="h-3.5 w-3.5 text-[#E4AD45]" />
                <span>{item.label}</span>
                {item.href === "/admin/payments" && pendingCount > 0 && (
                  <span className="ms-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E4AD45] px-1 text-[10px] font-bold text-[#142431]">
                    {pendingCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
