import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function ApplyPage() {
  const auth = await getAuthContext();

  if (auth) {
    if (auth.profile.platform_role === "PLATFORM_ADMIN") {
      redirect("/admin");
    }
    if (auth.membership?.role === "STAFF") {
      redirect("/merchant/scanner");
    }
    if (auth.membership?.role === "OWNER") {
      redirect("/merchant/subscription");
    }
    redirect("/merchant/onboarding");
  }

  // Account First, Payment Second: new merchants create their account before paying
  redirect("/signup?next=/merchant/subscription");
}
