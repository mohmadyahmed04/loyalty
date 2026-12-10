"use server";

import { revalidatePath } from "next/cache";
import { requireMerchantOwner } from "@/lib/auth/session";
import { recordVerifiedActivationEvent } from "@/lib/activation/server";

export async function recordCardActivationEventAction(
  milestoneKey: "CARD_PREVIEW_COMPLETED" | "ENROLLMENT_QR_GENERATED",
  metadata: Record<string, unknown> = {},
) {
  const auth = await requireMerchantOwner();
  await recordVerifiedActivationEvent(
    auth.membership.organizationId,
    milestoneKey,
    metadata,
  );
  revalidatePath("/merchant");
  return { ok: true as const };
}
