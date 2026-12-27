"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Award,
  BarChart3,
  Bell,
  CreditCard,
  History,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Palette,
  QrCode,
  Receipt,
  ScanLine,
  Settings,
  Shield,
  UserCog,
  Users,
} from "lucide-react";
import { BRAND_CONFIG, type AppLocale } from "@/config/brand";
import { DICTIONARIES } from "@/lib/i18n/dictionaries";
import { formatLocalizedSubscriptionStatus } from "@/lib/loyalty/localization";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { RecallMark } from "@/components/brand/recall-logo";
import { MobileBottomNav } from "@/components/dashboard/mobile-bottom-nav";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { Badge } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface DashboardShellProps {
  locale: AppLocale;
  organizationName: string;
  organizationLogoUrl?: string | null;
  subscriptionStatus: string;
  isPlatformAdmin: boolean;
  firstProgramId: string | null;
  children: React.ReactNode;
}

export function DashboardShell({
  locale,
  organizationName,
  organizationLogoUrl,
  subscriptionStatus,
  isPlatformAdmin,
  firstProgramId,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const t = DICTIONARIES[locale];
  const isAr = locale === "ar";

  // Card Studio uses full-bleed studio workspace without overlapping dashboard sidebar
  const isFullScreenStudio =
    /^\/(merchant|dashboard)\/cards\/[^/]+\/editor/.test(pathname);
  if (isFullScreenStudio) {
    return <>{children}</>;
  }

  const primaryNavItems = [
    { href: "/merchant", label: isAr ? "الرئيسية" : "Home", icon: LayoutDashboard, exact: true },
    { href: "/merchant/customers", label: isAr ? "زباينك" : "Customers", icon: Users },
    { href: "/merchant/scanner", label: isAr ? "امسح الكود" : "Scan Code", icon: ScanLine },
    { href: "/merchant/analytics", label: isAr ? "النتائج" : "Results", icon: BarChart3 },
    { href: "/merchant/more", label: isAr ? "المزيد" : "More", icon: LayoutGrid },
  ];

  const secondaryNavItems = [
    { href: "/merchant/cards", label: isAr ? "برنامج المكافآت" : t.dashboardNav.myCards, icon: CreditCard },
    {
      href: firstProgramId ? `/merchant/cards/${firstProgramId}/editor` : "/merchant/cards/new",
      label: t.dashboardNav.cardStudio,
      icon: Palette,
    },
    { href: "/merchant/qr-studio", label: isAr ? "كود الاشتراك (QR)" : "Join QR Code", icon: QrCode },
    { href: "/merchant/rewards", label: t.dashboardNav.rewards, icon: Award },
    { href: "/merchant/visits", label: t.dashboardNav.visits, icon: History },
    { href: "/merchant/staff", label: t.dashboardNav.staff, icon: UserCog },
    { href: "/merchant/subscription", label: t.dashboardNav.subscription, icon: Receipt },
    { href: "/merchant/settings", label: t.dashboardNav.settings, icon: Settings },
  ];

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white border-e border-[#E5E7EF] p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/merchant" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F7F7FA] border border-[#E5E7EF] p-1">
              <RecallMark theme="light" className="h-full w-full" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#171D2B] truncate">{organizationName}</p>
              <p className="text-[11px] font-medium text-[#5C6378]">
                {BRAND_CONFIG.productName} • {isAr ? "إدارة محلك" : "Merchant Portal"}
              </p>
            </div>
          </Link>
        </div>

        <nav className="space-y-1">
          <Link
            href="/merchant/scanner"
            className="mb-3 flex items-center justify-center gap-2 rounded-xl bg-[#6555DC] px-3 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#5344C7] transition-colors"
          >
            <ScanLine className="h-4 w-4 shrink-0" />
            <span>{isAr ? "امسح كود زبون" : "Scan Customer Code"}</span>
          </Link>

          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-[#6555DC] text-white shadow-xs"
                    : "text-[#5C6378] hover:bg-[#F7F7FA] hover:text-[#6555DC]",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="pt-3 pb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {isAr ? "محلك وبرنامجك" : "Management"}
          </div>
          {secondaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-[#6555DC] text-white shadow-xs"
                    : "text-[#5C6378] hover:bg-[#F7F7FA] hover:text-[#6555DC]",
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
            {formatLocalizedSubscriptionStatus(subscriptionStatus, locale)}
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
    <div className="min-h-dvh flex bg-[#F7F7FA] overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Native-style Mobile App Header */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#E5E7EF] bg-white/95 backdrop-blur-sm px-4 py-2.5 no-print">
          <Link href="/merchant" className="flex items-center gap-2.5 min-w-0">
            {organizationLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={organizationLogoUrl}
                alt={organizationName}
                className="h-9 w-9 rounded-full object-cover border border-[#E5E7EF] shrink-0"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#6555DC] text-sm font-bold text-white">
                {organizationName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#171D2B] truncate">{organizationName}</p>
              <p className="text-[10px] font-medium text-[#5C6378]">
                {subscriptionStatus === "ACTIVE"
                  ? isAr
                    ? "اشتراكك شغّال"
                    : "Active Plan"
                  : formatLocalizedSubscriptionStatus(subscriptionStatus, locale)}
              </p>
            </div>
          </Link>

          <Link
            href="/merchant/subscription"
            aria-label={isAr ? "الإشعارات والاشتراك" : "Notifications and subscription"}
            className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#E5E7EF] bg-[#F7F7FA] text-[#6555DC] hover:bg-[#F0F0F6]"
          >
            <Bell className="h-4 w-4" />
            {subscriptionStatus !== "ACTIVE" && (
              <span className="absolute top-2 end-2 h-2 w-2 rounded-full bg-[#E4AD45]" />
            )}
          </Link>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-[calc(6.75rem+env(safe-area-inset-bottom))] lg:pb-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Persistent Mobile Bottom Navigation */}
      <MobileBottomNav locale={locale} role="OWNER" />
    </div>
  );
}
