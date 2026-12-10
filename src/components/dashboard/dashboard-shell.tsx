"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Award,
  BarChart3,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Receipt,
  ScanLine,
  Settings,
  Shield,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { BRAND_CONFIG, type AppLocale } from "@/config/brand";
import { DICTIONARIES } from "@/lib/i18n/dictionaries";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { RecallMark } from "@/components/brand/recall-logo";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { Badge } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface DashboardShellProps {
  locale: AppLocale;
  organizationName: string;
  subscriptionStatus: string;
  isPlatformAdmin: boolean;
  firstProgramId: string | null;
  children: React.ReactNode;
}

export function DashboardShell({
  locale,
  organizationName,
  subscriptionStatus,
  isPlatformAdmin,
  firstProgramId,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const t = DICTIONARIES[locale];
  const isAr = locale === "ar";

  // Card Studio uses full-bleed studio workspace without overlapping dashboard sidebar
  const isFullScreenStudio =
    /^\/(merchant|dashboard)\/cards\/[^/]+\/editor/.test(pathname);
  if (isFullScreenStudio) {
    return <>{children}</>;
  }

  const primaryNavItems = [
    { href: "/merchant", label: isAr ? "الرئيسية" : t.dashboardNav.overview, icon: LayoutDashboard, exact: true },
    { href: "/merchant/cards", label: isAr ? "برنامج الولاء" : t.dashboardNav.myCards, icon: CreditCard },
    { href: "/merchant/customers", label: isAr ? "العملاء" : t.dashboardNav.customers, icon: Users },
    { href: "/merchant/scanner", label: isAr ? "السكانر" : t.dashboardNav.scanner, icon: ScanLine },
    { href: "/merchant/analytics", label: isAr ? "الأداء" : "Analytics", icon: BarChart3 },
    { href: "/merchant/settings", label: isAr ? "الإعدادات" : t.dashboardNav.settings, icon: Settings },
  ];

  const secondaryNavItems = [
    {
      href: firstProgramId ? `/merchant/cards/${firstProgramId}/editor` : "/merchant/cards/new",
      label: t.dashboardNav.cardStudio,
      icon: Palette,
    },
    { href: "/merchant/rewards", label: t.dashboardNav.rewards, icon: Award },
    { href: "/merchant/visits", label: t.dashboardNav.visits, icon: History },
    { href: "/merchant/staff", label: t.dashboardNav.staff, icon: UserCog },
    { href: "/merchant/subscription", label: t.dashboardNav.subscription, icon: Receipt },
  ];

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white border-e border-[#E2E8F0] p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/merchant" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F8F9FB] border border-[#E2E8F0] p-1">
              <RecallMark theme="light" className="h-full w-full" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#142431] truncate">{organizationName}</p>
              <p className="text-[11px] font-medium text-[#64748B]">
                {BRAND_CONFIG.productName} • {isAr ? "لوحة التاجر" : "Merchant Portal"}
              </p>
            </div>
          </Link>
        </div>

        <nav className="space-y-1">
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-[#123E5C] text-white shadow-xs"
                    : "text-[#64748B] hover:bg-[#F8F9FB] hover:text-[#123E5C]",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="pt-3 pb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {isAr ? "أدوات إضافية" : "More"}
          </div>
          {secondaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-[#123E5C] text-white shadow-xs"
                    : "text-[#64748B] hover:bg-[#F8F9FB] hover:text-[#123E5C]",
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {isPlatformAdmin && (
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className="mt-2 flex items-center gap-2.5 rounded-[10px] border border-[#E4AD45]/40 bg-[#E4AD45]/12 px-3 py-2 text-sm font-semibold text-[#142431] hover:bg-[#E4AD45]/20"
            >
              <Shield className="h-4 w-4 shrink-0 text-[#B7791F]" />
              <span>{t.nav.admin}</span>
            </Link>
          )}
        </nav>
      </div>

      <div className="space-y-3 border-t border-zinc-100 pt-4">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs text-slate-500">{isAr ? "الاشتراك" : "Plan"}</span>
          <Badge
            variant={
              subscriptionStatus === "ACTIVE"
                ? "success"
                : subscriptionStatus === "TRIAL"
                  ? "indigo"
                  : "danger"
            }
          >
            {subscriptionStatus}
          </Badge>
        </div>
        <div className="flex items-center justify-between">
          <LanguageToggle locale={locale} />
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-zinc-100 hover:text-rose-700 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t.nav.signOut}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--background)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute end-3 top-3 rounded-lg p-1.5 text-slate-500 hover:bg-zinc-100"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 no-print">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-slate-700 hover:bg-zinc-100"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold text-slate-900 truncate">{organizationName}</span>
          <Link
            href="/merchant/scanner"
            className="rounded-[10px] bg-[#123E5C] px-2.5 py-1.5 text-xs font-semibold text-white"
          >
            {t.dashboardNav.scanner}
          </Link>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
