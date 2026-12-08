import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  AdminOrganizationsClient,
  type OrgRow,
} from "@/components/admin/admin-organizations-client";

export const dynamic = "force-dynamic";

export default async function AdminMerchantsPage() {
  const [, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const admin = createSupabaseAdminClient();

  const [{ data: orgs }, { data: subs }, { data: owners }, { data: progs }, { data: cards }, { data: visits }] =
    await Promise.all([
      admin
        .from("organizations")
        .select("id, name, slug, category, phone_e164, status, migration_review_status, suspension_reason, created_at")
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(200),
      admin
        .from("subscriptions")
        .select("organization_id, status, plan_code, starts_at, current_period_ends_at, is_complimentary, complimentary_reason, suspension_reason"),
      admin
        .from("organization_memberships")
        .select("organization_id, user_id, role")
        .eq("role", "OWNER")
        .eq("status", "ACTIVE"),
      admin
        .from("loyalty_programs")
        .select("organization_id")
        .is("deleted_at", null)
        .neq("status", "ARCHIVED"),
      admin
        .from("digital_cards")
        .select("organization_id"),
      admin
        .from("loyalty_events")
        .select("organization_id")
        .eq("event_type", "VISIT_RECORDED"),
    ]);

  const ownerUserIds = Array.from(new Set((owners || []).map((o) => o.user_id).filter(Boolean)));
  const { data: profiles } = ownerUserIds.length
    ? await admin
        .from("profiles")
        .select("user_id, full_name, email, phone_e164")
        .in("user_id", ownerUserIds)
    : { data: [] };

  const profileByUid = new Map((profiles || []).map((p) => [p.user_id, p]));
  const ownerByOrg = new Map<string, { full_name: string | null; email: string | null; phone: string | null }>();
  for (const m of owners || []) {
    if (!ownerByOrg.has(m.organization_id)) {
      const p = profileByUid.get(m.user_id);
      ownerByOrg.set(m.organization_id, {
        full_name: p?.full_name ?? null,
        email: p?.email ?? null,
        phone: p?.phone_e164 ?? null,
      });
    }
  }

  const subByOrg = new Map((subs || []).map((s) => [s.organization_id, s]));

  const progCountByOrg = new Map<string, number>();
  for (const p of progs || []) {
    progCountByOrg.set(p.organization_id, (progCountByOrg.get(p.organization_id) || 0) + 1);
  }
  const cardCountByOrg = new Map<string, number>();
  for (const c of cards || []) {
    cardCountByOrg.set(c.organization_id, (cardCountByOrg.get(c.organization_id) || 0) + 1);
  }
  const visitCountByOrg = new Map<string, number>();
  for (const v of visits || []) {
    visitCountByOrg.set(v.organization_id, (visitCountByOrg.get(v.organization_id) || 0) + 1);
  }

  const rows: OrgRow[] = (orgs || []).map((o) => {
    const owner = ownerByOrg.get(o.id);
    const sub = subByOrg.get(o.id);
    return {
      id: o.id,
      name: o.name,
      slug: o.slug,
      category: o.category,
      status: o.status,
      migration_review_status: o.migration_review_status,
      suspension_reason: o.suspension_reason ?? null,
      created_at: o.created_at,
      owner_name: owner?.full_name ?? null,
      owner_email: owner?.email ?? null,
      owner_phone: o.phone_e164 || owner?.phone || null,
      subscription_status: sub?.status ?? "UNPAID",
      plan_code: sub?.plan_code ?? "starter",
      starts_at: sub?.starts_at ?? null,
      current_period_ends_at: sub?.current_period_ends_at ?? null,
      is_complimentary: Boolean(sub?.is_complimentary),
      complimentary_reason: sub?.complimentary_reason ?? null,
      subscription_suspension_reason: sub?.suspension_reason ?? null,
      programs_count: progCountByOrg.get(o.id) ?? 0,
      cards_count: cardCountByOrg.get(o.id) ?? 0,
      visits_count: visitCountByOrg.get(o.id) ?? 0,
    };
  });

  return <AdminOrganizationsClient locale={locale} organizations={rows} />;
}
