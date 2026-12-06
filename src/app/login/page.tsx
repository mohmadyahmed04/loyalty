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
    if (!auth.membership) redirect("/onboarding");
    if (auth.membership.role === "STAFF") redirect("/scanner");
    redirect("/dashboard");
  }

  return <AuthForm mode="login" locale={locale} nextPath={params.next} />;
}
