import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  computeActivationSummary,
  type AchievedMilestoneRecord,
  type ActivationMilestoneKey,
  type ActivationSummary,
} from "./milestones";

export async function syncAndGetMerchantActivation(input: {
  organizationId: string;
  operational: boolean;
  firstProgramId: string | null;
  firstProgramSlug: string | null;
}): Promise<ActivationSummary> {
  const supabase = await createSupabaseServerClient();

  try {
    const { data, error } = await supabase.rpc("sync_merchant_activation_milestones", {
      p_organization_id: input.organizationId,
    });

    if (!error && data && Array.isArray((data as { milestones?: unknown }).milestones)) {
      const achieved = (data as { milestones: AchievedMilestoneRecord[] }).milestones;
      return computeActivationSummary({
        achieved,
        operational: input.operational,
        firstProgramId: input.firstProgramId,
        firstProgramSlug: input.firstProgramSlug,
      });
    }
  } catch {
    // Graceful fallback if migration 0012 has not yet been applied
  }

  return computeActivationSummary({
    achieved: [],
    operational: input.operational,
    firstProgramId: input.firstProgramId,
    firstProgramSlug: input.firstProgramSlug,
  });
}

export async function recordVerifiedActivationEvent(
  organizationId: string,
  milestoneKey: Extract<
    ActivationMilestoneKey,
    "CARD_PREVIEW_COMPLETED" | "ENROLLMENT_QR_GENERATED"
  >,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  const supabase = await createSupabaseServerClient();
  try {
    await supabase.rpc("record_merchant_activation_event", {
      p_organization_id: organizationId,
      p_milestone_key: milestoneKey,
      p_metadata: metadata,
    });
  } catch {
    // Non-blocking if migration 0012 is pending
  }
}
