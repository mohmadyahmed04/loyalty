import Link from "next/link";
import { Sparkles } from "lucide-react";
import { BRAND_CONFIG, type AppLocale } from "@/config/brand";
import { DICTIONARIES } from "@/lib/i18n/dictionaries";
import { Button } from "@/components/ui/button";
import { LanguageToggle } from "./language-toggle";
import type { AuthContext } from "@/lib/auth/session";

export function SiteHeader({
  locale,
  auth,
}: {
  locale: AppLocale;
  auth: AuthContext | null;
}) {
  const t = DICTIONARIES[locale];
  const productName = locale === "ar" ? BRAND_CONFIG.productNameAr : BRAND_CONFIG.productName;

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md no-print">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
              <Sparkles className="h-4 w-4 text-indigo-300" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900">
              {productName}
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <Link href="/#designer" className="hover:text-slate-900 transition-colors">
              {locale === "ar" ? "صمم بطاقتك" : "Card Designer"}
            </Link>
            <Link href="/demo" className="hover:text-slate-900 transition-colors">
              {locale === "ar" ? "جرب النظام" : "Demo"}
            </Link>
            <Link href="/templates" className="hover:text-slate-900 transition-colors">
              {t.nav.templates}
            </Link>
            <Link href="/pricing" className="hover:text-slate-900 transition-colors">
              {t.nav.pricing}
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageToggle locale={locale} />
          {auth ? (
            <>
              {auth.profile.platform_role === "PLATFORM_ADMIN" && (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin">{t.nav.admin}</Link>
                </Button>
              )}
              <Button asChild variant="primary" size="sm">
                <Link
                  href={
                    auth.membership?.role === "STAFF"
                      ? "/merchant/scanner"
                      : auth.membership?.role === "OWNER"
                        ? "/merchant"
                        : auth.profile.platform_role === "PLATFORM_ADMIN"
                          ? "/admin"
                          : "/apply"
                  }
                >
                  {auth.membership?.role === "STAFF" ? t.nav.scanner : t.nav.dashboard}
                </Link>
              </Button>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/login">{t.nav.login}</Link>
              </Button>
              <Button asChild variant="primary" size="sm">
                <Link href="/apply">{t.nav.getStarted}</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
