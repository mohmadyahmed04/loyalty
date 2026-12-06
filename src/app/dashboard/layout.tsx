import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const [{ data: sub }, { data: programs }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("status")
      .eq("organization_id", auth.membership.organizationId)
      .maybeSingle(),
    supabase
      .from("loyalty_programs")
      .select("id")
      .eq("organization_id", auth.membership.organizationId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  return (
    <DashboardShell
      locale={locale}
      organizationName={auth.membership.organization.name}
      subscriptionStatus={sub?.status || "TRIAL"}
      isPlatformAdmin={auth.profile.platform_role === "PLATFORM_ADMIN"}
      firstProgramId={programs?.[0]?.id ?? null}
    >
      {children}
    </DashboardShell>
  );
}
