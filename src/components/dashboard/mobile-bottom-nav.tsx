"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  History,
  Home,
  LayoutGrid,
  ScanLine,
  Users,
} from "lucide-react";
import type { AppLocale } from "@/config/brand";
import { cn } from "@/lib/utils";

interface MobileBottomNavProps {
  locale: AppLocale;
  role?: "OWNER" | "STAFF";
  hide?: boolean;
}

export function MobileBottomNav({
  locale,
  role = "OWNER",
  hide = false,
}: MobileBottomNavProps) {
  const pathname = usePathname();
  const isAr = locale === "ar";
  const [pendingNav, setPendingNav] = React.useState<{ href: string; fromPath: string } | null>(null);

  if (hide) return null;

  const activePendingHref =
    pendingNav && pendingNav.fromPath === pathname ? pendingNav.href : null;

  const isHrefActive = (href: string, exact = false) => {
    const cleanHref = href.split("#")[0];
    if (activePendingHref) {
      return activePendingHref === cleanHref;
    }
    return exact
      ? pathname === cleanHref
      : pathname === cleanHref || pathname.startsWith(`${cleanHref}/`);
  };

  if (role === "STAFF") {
    const staffItems = [
      {
        href: "/merchant/scanner/history",
        label: isAr ? "السجل" : "History",
        icon: History,
        exact: false,
        isCenter: false,
      },
      {
        href: "/merchant/scanner",
        label: isAr ? "السكانر" : "Scanner",
        icon: ScanLine,
        exact: true,
        isCenter: true,
      },
      {
        href: "/merchant/scanner#lookup",
        label: isAr ? "بحث" : "Search",
        icon: Users,
        exact: false,
        isCenter: false,
      },
    ];

    return (
      <nav
        aria-label={isAr ? "التنقل السريع للكاشير" : "Cashier bottom navigation"}
        dir={isAr ? "rtl" : "ltr"}
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)] no-print"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 items-end px-3 pt-1.5 pb-2">
          {staffItems.map((item) => {
            const Icon = item.icon;
            const active = isHrefActive(item.href, item.exact);
            if (item.isCenter) {
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setPendingNav({ href: item.href.split("#")[0], fromPath: pathname })}
                  className="flex flex-col items-center justify-center -mt-6"
                >
                  <span
                    className={cn(
                      "flex h-14 w-14 items-center justify-center rounded-full bg-[#123E5C] text-white shadow-md ring-4 ring-white transition-transform active:scale-95",
                      active && "ring-[#E4AD45]/40",
                    )}
                  >
                    <Icon className="h-6 w-6 text-white" />
                  </span>
                  <span className="mt-1 text-[11px] font-bold text-[#123E5C]">{item.label}</span>
                </Link>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setPendingNav({ href: item.href.split("#")[0], fromPath: pathname })}
                className={cn(
                  "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] transition-all active:scale-95",
                  active ? "font-bold text-[#123E5C]" : "font-medium text-[#8196A5]",
                )}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
                {active && <span className="h-1 w-4 rounded-full bg-[#123E5C]" />}
              </Link>
            );
          })}
        </div>
      </nav>
    );
  }

  // Exact 5 primary destinations:
  // Arabic RTL (right-to-left): الرئيسية | العملاء | السكانر (center) | الأداء | المزيد
  // English LTR (left-to-right): Home | Customers | Scanner (center) | Insights | More
  const ownerItems = [
    {
      href: "/merchant",
      label: isAr ? "الرئيسية" : "Home",
      icon: Home,
      exact: true,
      isCenter: false,
    },
    {
      href: "/merchant/customers",
      label: isAr ? "العملاء" : "Customers",
      icon: Users,
      exact: false,
      isCenter: false,
    },
    {
      href: "/merchant/scanner",
      label: isAr ? "السكانر" : "Scanner",
      icon: ScanLine,
      exact: false,
      isCenter: true,
    },
    {
      href: "/merchant/analytics",
      label: isAr ? "الأداء" : "Insights",
      icon: BarChart3,
      exact: false,
      isCenter: false,
    },
    {
      href: "/merchant/more",
      label: isAr ? "المزيد" : "More",
      icon: LayoutGrid,
      exact: false,
      isCenter: false,
    },
  ];

  return (
    <nav
      aria-label={isAr ? "التنقل الرئيسي" : "Merchant bottom navigation"}
      dir={isAr ? "rtl" : "ltr"}
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)] no-print"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-1.5 pt-1.5 pb-2">
        {ownerItems.map((item) => {
          const Icon = item.icon;
          const active = isHrefActive(item.href, item.exact);

          if (item.isCenter) {
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                aria-label={item.label}
                onClick={() => setPendingNav({ href: item.href, fromPath: pathname })}
                className="flex flex-col items-center justify-center -mt-6"
              >
                <span
                  className={cn(
                    "flex h-15 w-15 items-center justify-center rounded-full bg-[#123E5C] text-white shadow-lg ring-4 ring-white transition-transform active:scale-95",
                    active && "ring-[#E4AD45]/50",
                  )}
                >
                  <Icon className="h-6 w-6 text-white" />
                </span>
                <span className="mt-1 text-[11px] font-bold text-[#123E5C] leading-tight">
                  {item.label}
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              aria-current={active ? "page" : undefined}
              onClick={() => setPendingNav({ href: item.href, fromPath: pathname })}
              className={cn(
                "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] transition-all active:scale-95 active:bg-slate-100/70",
                active ? "font-bold text-[#123E5C]" : "font-medium text-[#8196A5] hover:text-[#123E5C]",
              )}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="truncate max-w-full leading-tight">{item.label}</span>
              <span
                className={cn(
                  "h-1 w-4 rounded-full transition-opacity",
                  active ? "bg-[#123E5C] opacity-100" : "opacity-0",
                )}
              />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
