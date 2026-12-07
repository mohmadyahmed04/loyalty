import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";
import { buildCsvDocument } from "@/lib/security/csv";

export async function GET() {
  const auth = await getAuthContext();
  if (!auth || !auth.membership || auth.membership.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  const [{ data: customers }, { data: accounts }, { data: rewards }] = await Promise.all([
    supabase
      .from("customers")
      .select("id, first_name, last_name, phone_masked, status, created_at")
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
      .eq("status", "AVAILABLE"),
  ]);

  const accountByCustomer = new Map(
    (accounts || []).map((a) => [a.customer_id, a]),
  );
  const availableRewardsMap = new Map<string, number>();
  (rewards || []).forEach((r) => {
    availableRewardsMap.set(r.customer_id, (availableRewardsMap.get(r.customer_id) ?? 0) + 1);
  });

  const csv = buildCsvDocument(
    [
      "Customer ID",
      "First Name",
      "Last Name",
      "Phone (Masked)",
      "Status",
      "Enrolled At",
      "Last Visit",
      "Total Visits",
      "Current Stamps",
      "Available Rewards",
    ],
    (customers || []).map((c) => {
      const acc = accountByCustomer.get(c.id);
      return [
        c.id,
        c.first_name,
        c.last_name || "",
        c.phone_masked,
        c.status,
        c.created_at,
        acc?.last_visit_at || "",
        acc?.total_visits ?? 0,
        acc?.current_stamps ?? 0,
        availableRewardsMap.get(c.id) ?? 0,
      ];
    }),
  );

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="customers-${auth.membership.organization.slug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
