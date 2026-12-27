import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAuthContext, isSubscriptionActiveOrTrial } from "@/lib/auth/session";
import { buildCsvDocument } from "@/lib/security/csv";
import { classifyCustomerSegment } from "@/lib/crm/segmentation";

export async function GET() {
  const auth = await getAuthContext();
  if (!auth || !auth.membership || auth.membership.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  // Enforce active subscription entitlement for bulk CSV export
  const { data: sub } = await supabase
    .from("subscriptions")
    .select("status, trial_ends_at, current_period_ends_at")
    .eq("organization_id", orgId)
    .maybeSingle();

  if (
    auth.membership.organization.status !== "ACTIVE" ||
    !isSubscriptionActiveOrTrial(sub ?? null)
  ) {
    return NextResponse.json(
      { error: "Active subscription required for customer CSV export." },
      { status: 403 },
    );
  }

  const [{ data: customers }, { data: accounts }, { data: rewards }, { data: visits }, { data: programs }] =
    await Promise.all([
      supabase
        .from("customers")
        .select("id, first_name, last_name, phone_e164, phone_masked, marketing_consent, status, created_at")
        .eq("organization_id", orgId)
        .neq("status", "ANONYMIZED")
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(5000),
      supabase
        .from("loyalty_accounts")
        .select("customer_id, current_stamps, total_visits, last_visit_at")
        .eq("organization_id", orgId),
      supabase
        .from("rewards")
        .select("customer_id, status")
        .eq("organization_id", orgId)
        .in("status", ["AVAILABLE", "REDEEMED"]),
      supabase
        .from("visits")
        .select("customer_id, visited_at")
        .eq("organization_id", orgId)
        .eq("status", "CONFIRMED"),
      supabase
        .from("loyalty_programs")
        .select("draft_offer_config")
        .eq("organization_id", orgId)
        .is("deleted_at", null)
        .limit(1),
    ]);

  const offerCfg = (programs?.[0]?.draft_offer_config ?? {}) as {
    requiredVisits?: number;
    stampsPerVisit?: number;
  };
  const requiredStamps = Number(offerCfg.requiredVisits ?? 6);
  const stampsPerVisit = Number(offerCfg.stampsPerVisit ?? 1);

  const accountByCustomer = new Map(
    (accounts || []).map((a) => [a.customer_id, a]),
  );
  const availableRewardsMap = new Map<string, number>();
  const redeemedRewardsMap = new Map<string, number>();
  (rewards || []).forEach((r) => {
    if (r.status === "AVAILABLE") {
      availableRewardsMap.set(r.customer_id, (availableRewardsMap.get(r.customer_id) ?? 0) + 1);
    } else if (r.status === "REDEEMED") {
      redeemedRewardsMap.set(r.customer_id, (redeemedRewardsMap.get(r.customer_id) ?? 0) + 1);
    }
  });

  const firstVisitMap = new Map<string, string>();
  for (const v of visits || []) {
    const prev = firstVisitMap.get(v.customer_id);
    if (!prev || v.visited_at < prev) firstVisitMap.set(v.customer_id, v.visited_at);
  }

  const csvBody = buildCsvDocument(
    [
      "Customer ID",
      "First Name",
      "Last Name",
      "Phone",
      "Status",
      "Marketing Consent",
      "Enrolled At",
      "First Visit",
      "Last Visit",
      "Total Visits",
      "Loyalty Progress",
      "Available Rewards",
      "Redeemed Rewards",
      "Segment",
    ],
    (customers || []).map((c) => {
      const acc = accountByCustomer.get(c.id);
      const avail = availableRewardsMap.get(c.id) ?? 0;
      const redeemed = redeemedRewardsMap.get(c.id) ?? 0;
      const seg = classifyCustomerSegment({
        category: auth.membership!.organization.category,
        enrolledAt: c.created_at,
        totalVisits: acc?.total_visits ?? 0,
        currentStamps: acc?.current_stamps ?? 0,
        requiredStamps,
        stampsPerVisit,
        lastVisitAt: acc?.last_visit_at ?? null,
        availableRewardsCount: avail,
      });

      return [
        c.id,
        c.first_name,
        c.last_name || "",
        c.phone_e164 || c.phone_masked,
        c.status,
        c.marketing_consent ? "GRANTED" : "NOT_GRANTED",
        c.created_at,
        firstVisitMap.get(c.id) || "",
        acc?.last_visit_at || "",
        acc?.total_visits ?? 0,
        `${acc?.current_stamps ?? 0}/${requiredStamps}`,
        avail,
        redeemed,
        seg.segment,
      ];
    }),
  );

  // Audit log (PII-free)
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("audit_logs").insert({
      organization_id: orgId,
      actor_user_id: auth.user.id,
      actor_role: "OWNER",
      action: "MERCHANT_EXPORTED_CUSTOMERS_CSV",
      target_type: "organization",
      target_id: orgId,
      metadata: { exported_count: (customers || []).length },
    });
  } catch {
    // Non-blocking audit log fallback
  }

  // Prepend UTF-8 BOM (\uFEFF) for Arabic Excel compatibility
  const csvWithBom = `\uFEFF${csvBody}`;

  return new NextResponse(csvWithBom, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="customers-${auth.membership.organization.slug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
