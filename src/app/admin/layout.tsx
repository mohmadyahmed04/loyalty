import Link from "next/link";
import { Building2, CreditCard, LayoutDashboard, Palette, Shield } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const isAr = locale === "ar";

  const links = [
    { href: "/admin", label: isAr ? "إحصائيات المنصة" : "Platform Stats", icon: LayoutDashboard },
    { href: "/admin/organizations", label: isAr ? "المتاجر" : "Organizations", icon: Building2 },
    { href: "/admin/subscriptions", label: isAr ? "الاشتراكات" : "Subscriptions", icon: CreditCard },
    { href: "/admin/templates", label: isAr ? "القوالب" : "Templates", icon: Palette },
  ];

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <header className="border-b border-zinc-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Shield className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold text-slate-900">
              {isAr ? "لوحة مدير المنصة" : "Platform Admin Console"}
            </span>
          </div>

          <nav className="flex flex-wrap items-center gap-2">
            {links.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-zinc-50"
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <Link
              href="/dashboard"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
            >
              {isAr ? "لوحة التاجر" : "Merchant View"}
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
