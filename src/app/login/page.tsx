import { redirect } from "next/navigation";
import { getRequestLocale } from "@/lib/i18n/server";
import { getAuthContext } from "@/lib/auth/session";
import { AuthForm } from "@/components/auth/auth-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [locale, auth, params] = await Promise.all([
    getRequestLocale(),
    getAuthContext(),
    searchParams,
  ]);

  if (auth) {
    if (auth.profile.platform_role === "PLATFORM_ADMIN" && !auth.membership) {
      redirect("/admin");
    }
    if (!auth.membership) redirect("/apply");
    if (auth.membership.role === "STAFF") redirect("/merchant/scanner");
    redirect("/merchant");
  }

  return <AuthForm mode="login" locale={locale} nextPath={params.next} />;
}
