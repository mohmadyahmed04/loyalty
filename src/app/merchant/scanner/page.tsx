import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireStaffOrOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { LockedFeatureCard } from "@/components/merchant/locked-feature-card";
import { StaffScannerClient } from "@/components/scanner/staff-scanner-client";

export const dynamic = "force-dynamic";

export default async function ScannerPage() {
  const [auth, locale] = await Promise.all([requireStaffOrOwner(), getRequestLocale()]);
  const entitlements = await getMerchantEntitlements(auth);

  if (!entitlements.operational) {
    return (
      <div className="min-h-screen bg-[var(--background)] px-4 py-12">
        <div className="mx-auto max-w-xl">
          <LockedFeatureCard
            locale={locale}
            status={entitlements.status}
            featureNameAr="ماسح QR وتسجيل الزيارات"
            featureNameEn="Staff QR Scanner & Visit Recording"
          />
        </div>
      </div>
    );
  }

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
