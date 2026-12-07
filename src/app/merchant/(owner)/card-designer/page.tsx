import { redirect } from "next/navigation";
import { requireMerchantOwner } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function MerchantCardDesignerAliasPage() {
  const auth = await requireMerchantOwner();
  const supabase = await createSupabaseServerClient();

  const { data: program } = await supabase
    .from("loyalty_programs")
    .select("id")
    .eq("organization_id", auth.membership.organizationId)
    .neq("status", "ARCHIVED")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (program?.id) {
    redirect(`/merchant/cards/${program.id}/editor`);
  }

  redirect("/merchant/cards/new");
}
