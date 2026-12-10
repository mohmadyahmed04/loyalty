"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMerchantOwner, requirePlatformAdmin } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CHURN_REASON_CODES,
  getWinBackPlaybookForReason,
  type ChurnReasonCode,
} from "@/lib/retention/renewal-engine";

const merchantChurnFeedbackSchema = z.object({
  subscriptionId: z.string().uuid(),
  reasonCode: z.enum(CHURN_REASON_CODES),
  notes: z.string().max(1000).optional(),
});

export async function submitOptionalMerchantChurnReasonAction(input: unknown) {
  const auth = await requireMerchantOwner();
  const parsed = merchantChurnFeedbackSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid feedback selection." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("churn_records").insert({
    organization_id: auth.membership.organizationId,
    subscription_id: parsed.data.subscriptionId,
    churn_type: "EXPIRED",
    reason_code: parsed.data.reasonCode,
    notes: parsed.data.notes?.trim() || null,
    submitted_by_role: "MERCHANT_OPTIONAL",
    recorded_by: auth.user.id,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/merchant/subscription");
  revalidatePath("/admin/renewals");
  return { ok: true as const };
}

const adminRecordChurnSchema = z.object({
  organizationId: z.string().uuid(),
  subscriptionId: z.string().uuid(),
  churnType: z.enum(["EXPIRED", "CANCELLED", "SUSPENDED"]),
  reasonCode: z.enum(CHURN_REASON_CODES),
  notes: z.string().max(1500).optional(),
});

export async function adminRecordChurnReasonAction(input: unknown) {
  const auth = await requirePlatformAdmin();
  const parsed = adminRecordChurnSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid churn record input." };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("churn_records").insert({
    organization_id: parsed.data.organizationId,
    subscription_id: parsed.data.subscriptionId,
    churn_type: parsed.data.churnType,
    reason_code: parsed.data.reasonCode,
    notes: parsed.data.notes?.trim() || null,
    submitted_by_role: "PLATFORM_ADMIN",
    recorded_by: auth.user.id,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/admin/renewals");
  return { ok: true as const };
}

const adminWinbackSchema = z.object({
  churnRecordId: z.string().uuid(),
  organizationId: z.string().uuid(),
  reasonCode: z.enum(CHURN_REASON_CODES),
  channel: z.enum(["PHONE", "WHATSAPP_MANUAL", "EMAIL_MANUAL", "IN_APP"]),
  outcome: z.enum(["PENDING", "NO_RESPONSE", "DECLINED", "PROMISED_RENEWAL", "REACTIVATED"]),
  notes: z.string().max(1500).optional(),
  followUpAt: z.string().nullable().optional(),
});

export async function adminLogWinBackAttemptAction(input: unknown) {
  const auth = await requirePlatformAdmin();
  const parsed = adminWinbackSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid win-back attempt input." };
  }

  const playbook = getWinBackPlaybookForReason(parsed.data.reasonCode as ChurnReasonCode);
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("winback_attempts").insert({
    churn_record_id: parsed.data.churnRecordId,
    organization_id: parsed.data.organizationId,
    admin_user_id: auth.user.id,
    channel: parsed.data.channel,
    playbook_key: playbook.key,
    notes: parsed.data.notes?.trim() || null,
    outcome: parsed.data.outcome,
    follow_up_at: parsed.data.followUpAt || null,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/admin/renewals");
  return { ok: true as const };
}
