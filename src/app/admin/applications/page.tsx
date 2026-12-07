import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  AdminApplicationsClient,
  type MerchantApplicationRow,
} from "@/components/admin/admin-applications-client";

export const dynamic = "force-dynamic";

export default async function AdminApplicationsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const { data } = await supabase
    .from("merchant_applications")
    .select(
      "id, owner_name, business_name, business_category, email, phone_masked, plan_code, status, created_at, invitations:merchant_invitations(status)",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  const applications: MerchantApplicationRow[] = (data || []).map((row) => {
    const inv = Array.isArray(row.invitations) ? row.invitations[0] : row.invitations;
    return {
      id: row.id,
      owner_name: row.owner_name,
      business_name: row.business_name,
      business_category: row.business_category,
      email: row.email,
      phone_masked: row.phone_masked,
      plan_code: row.plan_code,
      status: row.status,
      created_at: row.created_at,
      invitation_status: inv?.status ?? null,
    };
  });

  return <AdminApplicationsClient locale={locale} applications={applications} />;
}
