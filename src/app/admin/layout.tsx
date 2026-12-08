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
import { getRequestLocale } from "@/lib/i18n/server";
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
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";

  const links = [
    { href: "/admin", label: isAr ? "نظرة عامة" : "Overview", icon: LayoutDashboard },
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
    <div className="min-h-screen bg-[#FAFAFA]">
      <header className="border-b border-zinc-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-bold text-slate-900 block">
                {isAr ? "بوابة مدير المنصة (Super Admin)" : "RECALL Super Admin Console"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LanguageToggle locale={locale} />
            <Link
              href="/"
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-zinc-50"
            >
              {isAr ? "الموقع العام" : "Public Site"}
            </Link>
          </div>
        </div>

        <nav className="mx-auto mt-3 flex max-w-7xl flex-wrap items-center gap-1.5">
          {links.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-zinc-50"
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
