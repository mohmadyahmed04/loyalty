"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CS_PIPELINE_STAGES } from "@/lib/retention/cs-playbook";

const updateProfileSchema = z.object({
  organizationId: z.string().uuid(),
  csStage: z.enum(CS_PIPELINE_STAGES),
  nextFollowUpAt: z.string().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  assignToMe: z.boolean().optional(),
});

export async function csUpdateMerchantProfileAction(input: unknown) {
  const auth = await requirePlatformAdmin();
  const parsed = updateProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid input" };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("merchant_cs_profiles").upsert(
    {
      organization_id: parsed.data.organizationId,
      cs_stage: parsed.data.csStage,
      next_follow_up_at: parsed.data.nextFollowUpAt || null,
      notes: parsed.data.notes ?? null,
      assigned_owner_id: parsed.data.assignToMe ? auth.user.id : undefined,
    },
    { onConflict: "organization_id" },
  );

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/admin/customer-success");
  return { ok: true as const };
}

const logInteractionSchema = z.object({
  organizationId: z.string().uuid(),
  csTaskId: z.string().uuid().nullable().optional(),
  channel: z.enum(["PHONE", "WHATSAPP_MANUAL", "EMAIL_MANUAL", "IN_PERSON", "INTERNAL_NOTE"]),
  direction: z.enum(["OUTBOUND", "INBOUND", "INTERNAL"]).default("OUTBOUND"),
  templateKey: z.string().max(80).nullable().optional(),
  summary: z.string().trim().min(2).max(2000),
  outcome: z.enum([
    "REACHED",
    "NO_ANSWER",
    "CALLBACK_REQUESTED",
    "ISSUE_RESOLVED",
    "RENEWAL_CONFIRMED",
    "CHURN_CONFIRMED",
    "NOTE_RECORDED",
  ]),
  durationMinutes: z.number().int().min(0).max(480).default(5),
  confirmedSent: z.literal(true),
});

export async function csLogInteractionAction(input: unknown) {
  const auth = await requirePlatformAdmin();
  const parsed = logInteractionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid log data" };
  }

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const { error } = await admin.from("merchant_contact_history").insert({
    organization_id: parsed.data.organizationId,
    cs_task_id: parsed.data.csTaskId ?? null,
    admin_user_id: auth.user.id,
    channel: parsed.data.channel,
    direction: parsed.data.direction,
    template_key: parsed.data.templateKey ?? null,
    summary: parsed.data.summary,
    outcome: parsed.data.outcome,
    duration_minutes: parsed.data.durationMinutes,
    confirmed_sent: true,
    contacted_at: nowIso,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await admin.from("merchant_cs_profiles").upsert(
    {
      organization_id: parsed.data.organizationId,
      last_interaction_at: nowIso,
    },
    { onConflict: "organization_id" },
  );

  revalidatePath("/admin/customer-success");
  return { ok: true as const };
}

const recordFeedbackSchema = z.object({
  organizationId: z.string().uuid(),
  feedbackType: z.enum(["NPS", "CSAT", "SUPPORT_ISSUE", "EXIT_SURVEY"]),
  score: z.number().int().min(0).max(10).nullable().optional(),
  isCriticalIssue: z.boolean().default(false),
  comment: z.string().trim().min(2).max(2000),
});

export async function csRecordMerchantFeedbackAction(input: unknown) {
  const auth = await requirePlatformAdmin();
  const parsed = recordFeedbackSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid feedback" };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("merchant_feedback").insert({
    organization_id: parsed.data.organizationId,
    submitted_by: auth.user.id,
    feedback_type: parsed.data.feedbackType,
    score: parsed.data.score ?? null,
    is_critical_issue: parsed.data.isCriticalIssue,
    comment: parsed.data.comment,
    status: "OPEN",
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/admin/customer-success");
  revalidatePath("/admin/health");
  return { ok: true as const };
}

export async function csManageTaskAction(input: {
  taskId: string;
  action: "ASSIGN_ME" | "COMPLETE" | "REOPEN" | "DISMISS";
}) {
  const auth = await requirePlatformAdmin();
  const admin = createSupabaseAdminClient();

  const patch: Record<string, unknown> = {};
  if (input.action === "ASSIGN_ME") {
    patch.assigned_to = auth.user.id;
    patch.status = "IN_PROGRESS";
  } else if (input.action === "COMPLETE") {
    patch.status = "COMPLETED";
    patch.completed_at = new Date().toISOString();
  } else if (input.action === "REOPEN") {
    patch.status = "OPEN";
    patch.completed_at = null;
  } else if (input.action === "DISMISS") {
    patch.status = "DISMISSED";
  }

  const { error } = await admin.from("cs_tasks").update(patch).eq("id", input.taskId);
  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/admin/customer-success");
  revalidatePath("/admin/health");
  return { ok: true as const };
}
