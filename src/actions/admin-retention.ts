"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { evaluateAllMerchantsHealthServer } from "@/lib/retention/health-server";

export async function refreshMerchantHealthAction() {
  const auth = await requirePlatformAdmin();
  await evaluateAllMerchantsHealthServer(auth.user.id);
  revalidatePath("/admin/health");
  return { ok: true as const };
}

export async function updateCsTaskStatusAction(
  taskId: string,
  status: "OPEN" | "IN_PROGRESS" | "COMPLETED" | "DISMISSED",
) {
  await requirePlatformAdmin();
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("cs_tasks")
    .update({
      status,
      completed_at: status === "COMPLETED" ? new Date().toISOString() : null,
    })
    .eq("id", taskId);

  if (error) {
    return { ok: false as const, error: error.message };
  }
  revalidatePath("/admin/health");
  return { ok: true as const };
}
