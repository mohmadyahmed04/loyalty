import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { StaffManagerClient } from "@/components/dashboard/staff-manager-client";

export const dynamic = "force-dynamic";

export default async function DashboardStaffPage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  const [{ data: branches }, { data: memberships }, { data: invites }] = await Promise.all([
    supabase.from("branches").select("id, name").eq("organization_id", orgId).eq("is_active", true),
    supabase
      .from("organization_memberships")
      .select("id, user_id, role, status, default_branch_id")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: true }),
    supabase
      .from("staff_invitations")
      .select("id, email, status, expires_at, branch_id")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const branchNameMap = new Map((branches || []).map((b) => [b.id, b.name]));
  const userIds = (memberships || []).map((m) => m.user_id);
  const { data: profiles } =
    userIds.length > 0
      ? await supabase.from("profiles").select("user_id, full_name, email").in("user_id", userIds)
      : { data: [] };

  const profileMap = new Map((profiles || []).map((p) => [p.user_id, p]));

  return (
    <StaffManagerClient
      locale={locale}
      branches={branches || []}
      members={(memberships || []).map((m) => {
        const prof = profileMap.get(m.user_id);
        return {
          id: m.id,
          user_id: m.user_id,
          role: m.role as "OWNER" | "STAFF",
          status: m.status,
          full_name: prof?.full_name ?? null,
          email: prof?.email ?? null,
          branch_name: m.default_branch_id ? branchNameMap.get(m.default_branch_id) ?? null : null,
        };
      })}
      invitations={(invites || []).map((inv) => ({
        id: inv.id,
        email: inv.email,
        status: inv.status,
        expires_at: inv.expires_at,
        branch_name: inv.branch_id ? branchNameMap.get(inv.branch_id) ?? null : null,
      }))}
    />
  );
}
