import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { AuthForm } from "@/components/auth/auth-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "إنشاء حساب تاجر | Recall",
};

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; next?: string; template?: string }>;
}) {
  const [locale, auth, params] = await Promise.all([
    getRequestLocale(),
    getAuthContext(),
    searchParams,
  ]);

  if (auth) {
    if (auth.profile.platform_role === "PLATFORM_ADMIN") {
      redirect("/admin");
    }
    if (auth.membership?.role === "STAFF") redirect("/merchant/scanner");
    if (auth.membership?.role === "OWNER") redirect("/merchant");
    redirect("/merchant/onboarding");
  }

  return (
    <AuthForm
      mode="signup"
      locale={locale}
      nextPath={params.next}
      templateSlug={params.template}
      planCode={params.plan}
    />
  );
}
