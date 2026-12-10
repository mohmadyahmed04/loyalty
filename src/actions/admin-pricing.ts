"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMerchantOwner, requirePlatformAdmin } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const createDraftPlanSchema = z.object({
  code: z.string().regex(/^[a-z0-9_]{2,40}$/),
  name: z.string().trim().min(2).max(80),
  nameAr: z.string().trim().min(2).max(80),
  priceEgp: z.number().min(0).max(50000),
  maxLoyaltyPrograms: z.number().int().min(1).max(100).default(1),
  maxBranches: z.number().int().min(1).max(500).default(1),
  recallAdvisor: z.boolean().default(false),
  recallInsights: z.boolean().default(false),
  partnerCoaching: z.boolean().default(false),
});

export async function adminCreateDraftPlanAction(input: unknown) {
  const auth = await requirePlatformAdmin();
  const parsed = createDraftPlanSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid plan" };
  }

  const admin = createSupabaseAdminClient();
  const d = parsed.data;
  const featureFlags = {
    customer_database: true,
    csv_export: true,
    basic_analytics: true,
    recall_advisor: d.recallAdvisor,
    recall_insights: d.recallInsights,
    partner_coaching: d.partnerCoaching,
  };

  const { data, error } = await admin
    .from("plans")
    .insert({
      code: d.code,
      name: d.name,
      name_ar: d.nameAr,
      price_egp: d.priceEgp,
      currency: "EGP",
      billing_period_months: 1,
      max_loyalty_programs: d.maxLoyaltyPrograms,
      max_branches: d.maxBranches,
      is_active: false,
      is_public: false,
      status: "DRAFT",
      feature_flags: featureFlags,
    })
    .select("id")
    .single();

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await admin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_CREATED_DRAFT_PLAN",
    target_type: "plan",
    target_id: data.id,
    metadata: { code: d.code, price_egp: d.priceEgp },
  });

  revalidatePath("/admin/plans");
  return { ok: true as const, planId: data.id };
}

export async function adminPublishOrArchivePlanAction(
  planId: string,
  action: "PUBLISH" | "ARCHIVE",
) {
  await requirePlatformAdmin();
  const supabase = await createSupabaseServerClient();
  const rpcName = action === "PUBLISH" ? "admin_publish_plan" : "admin_archive_plan";
  const { error } = await supabase.rpc(rpcName, { p_plan_id: planId });
  if (error) {
    return { ok: false as const, error: error.message };
  }
  revalidatePath("/");
  revalidatePath("/admin/plans");
  revalidatePath("/pricing");
  revalidatePath("/merchant/subscription");
  return { ok: true as const };
}

export async function requestNextRenewalPlanChangeAction(targetPlanCode: string) {
  const auth = await requireMerchantOwner();
  const admin = createSupabaseAdminClient();
  const orgId = auth.membership.organizationId;

  const [{ data: sub }, { data: targetPlan }] = await Promise.all([
    admin
      .from("subscriptions")
      .select("id, plan_id, plan_code, status")
      .eq("organization_id", orgId)
      .maybeSingle(),
    admin
      .from("plans")
      .select("id, code, price_egp, is_active, is_public")
      .eq("code", targetPlanCode)
      .maybeSingle(),
  ]);

  if (!sub || !sub.plan_id) {
    return { ok: false as const, error: "Active subscription record not found." };
  }
  if (!targetPlan || !targetPlan.is_active || !targetPlan.is_public) {
    return { ok: false as const, error: "Selected plan is not currently published." };
  }
  if (targetPlan.code === sub.plan_code) {
    return { ok: false as const, error: "You are already on this plan." };
  }

  const { data: currentPlan } = await admin
    .from("plans")
    .select("price_egp")
    .eq("id", sub.plan_id)
    .maybeSingle();

  const currentPrice = Number(currentPlan?.price_egp ?? 300);
  const targetPrice = Number(targetPlan.price_egp);
  const changeType = targetPrice >= currentPrice ? "UPGRADE" : "DOWNGRADE";

  // Next-renewal default: schedule without altering active subscription or deleting data
  await admin
    .from("subscriptions")
    .update({ scheduled_next_plan_id: targetPlan.id })
    .eq("id", sub.id);

  await admin.from("subscription_change_requests").insert({
    organization_id: orgId,
    subscription_id: sub.id,
    from_plan_id: sub.plan_id,
    to_plan_id: targetPlan.id,
    change_type: changeType,
    effective_mode: "NEXT_RENEWAL",
    expected_amount_egp: targetPrice,
    status: changeType === "DOWNGRADE" ? "SCHEDULED" : "PENDING_PAYMENT",
    requested_by: auth.user.id,
  });

  await admin.from("audit_logs").insert({
    organization_id: orgId,
    actor_user_id: auth.user.id,
    actor_role: "OWNER",
    action: "MERCHANT_REQUESTED_PLAN_CHANGE",
    target_type: "subscription",
    target_id: sub.id,
    metadata: {
      from_plan: sub.plan_code,
      to_plan: targetPlan.code,
      change_type: changeType,
      effective_mode: "NEXT_RENEWAL",
    },
  });

  revalidatePath("/merchant/subscription");
  revalidatePath("/admin/subscriptions");
  return { ok: true as const, changeType, targetPrice };
}
