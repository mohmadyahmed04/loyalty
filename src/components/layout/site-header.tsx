import Link from "next/link";
import { type AppLocale } from "@/config/brand";
import { DICTIONARIES } from "@/lib/i18n/dictionaries";
import { Button } from "@/components/ui/button";
import { RecallLogo } from "@/components/brand/recall-logo";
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

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5E7EF] bg-white/95 backdrop-blur-md no-print">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8 overflow-x-hidden">
        <div className="flex items-center gap-6 sm:gap-8 min-w-0">
          <Link href="/" className="flex items-center min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6555DC] rounded-lg">
            <RecallLogo variant="horizontal" theme="light" size="md" />
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5C6378]">
            <Link href="/#designer" className="hover:text-[#6555DC] transition-colors">
              {locale === "ar" ? "صمّم كارتك" : "Card Designer"}
            </Link>
            <Link href="/demo" className="hover:text-[#6555DC] transition-colors">
              {locale === "ar" ? "شوف إزاي بيشتغل" : "Demo"}
            </Link>
            <Link href="/templates" className="hover:text-[#6555DC] transition-colors">
              {t.nav.templates}
            </Link>
            <Link href="/pricing" className="hover:text-[#6555DC] transition-colors">
              {t.nav.pricing}
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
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
                    auth.profile.platform_role === "PLATFORM_ADMIN"
                      ? "/admin"
                      : auth.membership?.role === "STAFF"
                        ? "/merchant/scanner"
                        : auth.membership?.role === "OWNER"
                          ? "/merchant"
                          : "/merchant/onboarding"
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
              <Button asChild variant="primary" size="sm" className="px-2.5 sm:px-3 text-xs sm:text-sm">
                <Link href="/signup">{locale === "ar" ? "اعمل برنامجك" : t.nav.getStarted}</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
