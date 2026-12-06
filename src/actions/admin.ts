"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";

export async function adminSetOrganizationStatusAction(
  organizationId: string,
  status: "ACTIVE" | "SUSPENDED",
) {
  await requirePlatformAdmin();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_organization_status", {
    p_organization_id: organizationId,
    p_status: status,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/organizations");
  return { ok: true as const };
}

export async function adminUpdateSubscriptionAction(input: {
  organizationId: string;
  status: "TRIAL" | "ACTIVE" | "EXPIRED" | "SUSPENDED";
  planCode: string;
  periodDays: number;
}) {
  await requirePlatformAdmin();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_update_subscription", {
    p_organization_id: input.organizationId,
    p_status: input.status,
    p_plan_code: input.planCode,
    p_period_days: input.periodDays,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/subscriptions");
  return { ok: true as const };
}

export async function adminToggleTemplateActiveAction(templateId: string, isActive: boolean) {
  const auth = await requirePlatformAdmin();
  const supabase = await createSupabaseServerClient();

  const { error } = await supabase
    .from("card_templates")
    .update({ is_active: isActive })
    .eq("id", templateId);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_TEMPLATE_VISIBILITY_UPDATED",
    target_type: "card_template",
    target_id: templateId,
    metadata: { is_active: isActive },
  });

  revalidatePath("/admin/templates");
  revalidatePath("/templates");
  return { ok: true as const };
}
