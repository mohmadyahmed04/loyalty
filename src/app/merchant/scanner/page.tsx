import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireStaffOrOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { StaffScannerClient } from "@/components/scanner/staff-scanner-client";

export const dynamic = "force-dynamic";

export default async function ScannerPage() {
  const [auth, locale] = await Promise.all([requireStaffOrOwner(), getRequestLocale()]);

  const supabase = await createSupabaseServerClient();
  const { data: branches } = await supabase
    .from("branches")
    .select("id, name")
    .eq("organization_id", auth.membership.organizationId)
    .eq("is_active", true)
    .order("is_default", { ascending: false });

  return (
    <StaffScannerClient
      locale={locale}
      organizationName={auth.membership.organization.name}
      role={auth.membership.role}
      branches={branches || []}
      defaultBranchId={auth.membership.defaultBranchId}
    />
  );
}
