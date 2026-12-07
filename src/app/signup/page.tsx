import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const [auth, params] = await Promise.all([getAuthContext(), searchParams]);

  if (auth) {
    if (auth.profile.platform_role === "PLATFORM_ADMIN" && !auth.membership) {
      redirect("/admin");
    }
    if (auth.membership?.role === "STAFF") redirect("/merchant/scanner");
    if (auth.membership?.role === "OWNER") redirect("/merchant");
  }

  // Unrestricted public merchant creation is disabled; onboarding is payment-gated via /apply.
  redirect(params.plan ? `/apply?plan=${encodeURIComponent(params.plan)}` : "/apply");
}
