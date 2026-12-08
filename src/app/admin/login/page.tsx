import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { AdminLoginClient } from "@/components/admin/admin-login-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Login",
  robots: { index: false, follow: false },
};

export default async function AdminLoginPage() {
  const [auth, locale] = await Promise.all([getAuthContext(), getRequestLocale()]);

  if (auth?.profile.platform_role === "PLATFORM_ADMIN") {
    redirect("/admin");
  }

  return <AdminLoginClient locale={locale} />;
}
