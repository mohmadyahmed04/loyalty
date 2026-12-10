"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireStaffOrOwner } from "@/lib/auth/session";
import { getAppBaseUrl } from "@/lib/supabase/env";
import { broadcastCardUpdated } from "@/lib/security/customer-session";
import {
  generateRecoveryCode,
  issueNewCardCredentials,
  normalizeRecoveryCode,
  sha256Hex,
  verifySignedQrToken,
} from "@/lib/security/tokens";

const resolveQrSchema = z.object({
  qrPayload: z.string().trim().min(8).max(300),
});

const visitSchema = z.object({
  loyaltyAccountId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(160),
  purchaseAmount: z.number().min(0).max(100000).optional().nullable(),
  stampsOverride: z.number().int().min(1).max(10).optional().nullable(),
});

const redeemSchema = z.object({
  rewardId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(160),
});

export interface ResolvedLoyaltyAccountPayload {
  organization_id: string;
  loyalty_account_id: string;
  digital_card_id?: string;
  card_code?: string;
  program_id: string;
  program_name: string;
  program_status: string;
  subscription_operational: boolean;
  customer: {
    id: string;
    first_name: string;
    last_name: string | null;
    phone_masked: string;
    status: string;
  };
  account: {
    current_stamps: number;
    lifetime_stamps: number;
    total_visits: number;
    last_visit_at: string | null;
    status: string;
  };
  rules: {
    program_type?: "VISITS" | "POINTS";
    points_earning_mode?: "PER_PURCHASE" | "FIXED_PER_VISIT";
    points_per_unit?: number;
    egp_per_point?: number;
    required_stamps: number;
    stamps_per_visit: number;
    reward_title: string;
    reward_description: string;
    minimum_purchase_amount: number | null;
    visit_cooldown_minutes?: number;
  };
  available_rewards: Array<{
    id: string;
    reward_title: string;
    reward_description: string;
    stamps_cost?: number;
    earned_at: string;
    expires_at: string | null;
  }>;
  recent_ledger: Array<{
    id: string;
    entry_type: string;
    stamps_delta: number;
    balance_after: number;
    created_at: string;
  }>;
}

export async function resolveScannedCardAction(qrPayload: string) {
  await requireStaffOrOwner();
  const parsed = resolveQrSchema.safeParse({ qrPayload });
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid QR code format." };
  }

  const verified = verifySignedQrToken(parsed.data.qrPayload);
  if (!verified.valid) {
    return { ok: false as const, error: "Unrecognized or tampered loyalty QR code." };
  }

  const scanDigest = sha256Hex(parsed.data.qrPayload);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("resolve_loyalty_card_for_staff", {
    p_scan_token_digest: scanDigest,
  });

  if (error || !data) {
    const msg = error?.message || "";
    if (msg.includes("FORBIDDEN_TENANT_ACCESS") || msg.includes("CARD_NOT_FOUND")) {
      return { ok: false as const, error: "Card not found for your business." };
    }
    return { ok: false as const, error: "Unable to resolve customer card." };
  }

  return { ok: true as const, data: data as ResolvedLoyaltyAccountPayload };
}

export async function resolveAccountByIdForStaffAction(loyaltyAccountId: string) {
  await requireStaffOrOwner();
  if (!z.string().uuid().safeParse(loyaltyAccountId).success) {
    return { ok: false as const, error: "Invalid account identifier." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_loyalty_account_for_staff", {
    p_loyalty_account_id: loyaltyAccountId,
  });

  if (error || !data) {
    return { ok: false as const, error: "Account not found for your business." };
  }

  return { ok: true as const, data: data as ResolvedLoyaltyAccountPayload };
}

export async function searchCustomersForStaffAction(query: string) {
  const auth = await requireStaffOrOwner();
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { ok: false as const, error: "Enter at least 2 characters to look up a customer." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("search_customers_for_staff", {
    p_organization_id: auth.membership.organizationId,
    p_query: trimmed,
  });

  if (error) {
    return { ok: false as const, error: "Customer lookup failed." };
  }

  return {
    ok: true as const,
    results: (data || []) as Array<{
      customer_id: string;
      first_name: string;
      last_name: string | null;
      phone_masked: string;
      loyalty_account_id: string;
      program_id: string;
      program_name: string;
      current_stamps: number;
      required_stamps: number;
      available_rewards_count: number;
    }>,
  };
}

export async function recordVisitAction(input: unknown) {
  await requireStaffOrOwner();
  const parsed = visitSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid visit input" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("record_loyalty_visit", {
    p_loyalty_account_id: parsed.data.loyaltyAccountId,
    p_branch_id: parsed.data.branchId || null,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_purchase_amount: parsed.data.purchaseAmount ?? null,
    p_stamps_override: parsed.data.stampsOverride ?? null,
  });

  if (error || !data) {
    const msg = error?.message || "";
    if (msg.includes("SUBSCRIPTION_INACTIVE")) {
      return {
        ok: false as const,
        error: "Subscription is inactive or expired. Earning visits is paused.",
      };
    }
    if (msg.includes("VISIT_COOLDOWN_ACTIVE")) {
      const minsMatch = msg.match(/VISIT_COOLDOWN_ACTIVE:(\d+)/);
      const mins = minsMatch ? minsMatch[1] : null;
      return {
        ok: false as const,
        error: mins
          ? `A visit was recently recorded. Wait ${mins} minute(s) before recording another visit.`
          : "A visit was recently recorded for this card. Please wait before scanning again.",
      };
    }
    if (msg.includes("MINIMUM_PURCHASE_NOT_MET")) {
      return {
        ok: false as const,
        error: "Purchase amount does not meet the program's minimum spend requirement.",
      };
    }
    if (msg.includes("PROGRAM_NOT_PUBLISHED")) {
      return {
        ok: false as const,
        error: "This loyalty program is currently paused or archived.",
      };
    }
    if (msg.includes("ACTIVE_CARD_NOT_FOUND")) {
      return {
        ok: false as const,
        error: "No active digital card found for this account.",
      };
    }
    return { ok: false as const, error: msg || "Failed to record visit." };
  }

  const result = data as {
    event_id: string;
    visit_id?: string;
    digital_card_id?: string;
    stamps_added: number;
    previous_stamps: number;
    current_stamps: number;
    required_stamps: number;
    total_visits: number;
    rewards_earned_count: number;
    idempotent_replay: boolean;
  };

  await broadcastCardUpdated(result.digital_card_id);

  revalidatePath("/merchant/scanner");
  revalidatePath("/merchant/scanner/history");
  revalidatePath("/merchant");
  revalidatePath("/merchant/customers");
  revalidatePath("/merchant/visits");
  revalidatePath("/merchant/rewards");

  return {
    ok: true as const,
    result,
  };
}

export async function redeemRewardAction(input: unknown) {
  await requireStaffOrOwner();
  const parsed = redeemSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid redemption request" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("redeem_loyalty_reward", {
    p_reward_id: parsed.data.rewardId,
    p_branch_id: parsed.data.branchId || null,
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  if (error || !data) {
    const msg = error?.message || "";
    if (msg.includes("SUBSCRIPTION_INACTIVE")) {
      return {
        ok: false as const,
        error: "Subscription is inactive or expired. Reward redemption is paused until renewal.",
      };
    }
    if (msg.includes("REWARD_ALREADY_REDEEMED")) {
      return { ok: false as const, error: "This reward has already been redeemed." };
    }
    if (msg.includes("REWARD_EXPIRED")) {
      return { ok: false as const, error: "This reward has expired." };
    }
    if (msg.includes("INSUFFICIENT_STAMPS_FOR_REWARD")) {
      return {
        ok: false as const,
        error: "Customer does not have enough stamps in the current balance to redeem this reward.",
      };
    }
    return { ok: false as const, error: msg || "Failed to redeem reward." };
  }

  const result = data as {
    event_id: string;
    reward_id: string;
    digital_card_id?: string;
    reward_title: string;
    status: string;
    stamps_deducted?: number;
    current_stamps: number;
    total_visits?: number;
    idempotent_replay: boolean;
  };

  await broadcastCardUpdated(result.digital_card_id);

  revalidatePath("/merchant/scanner");
  revalidatePath("/merchant/scanner/history");
  revalidatePath("/merchant");
  revalidatePath("/merchant/customers");
  revalidatePath("/merchant/rewards");
  revalidatePath("/merchant/visits");

  return {
    ok: true as const,
    result,
  };
}

export async function reissueCustomerCardAction(loyaltyAccountId: string) {
  await requireStaffOrOwner();
  if (!z.string().uuid().safeParse(loyaltyAccountId).success) {
    return { ok: false as const, error: "Invalid account ID." };
  }

  const creds = issueNewCardCredentials();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("reissue_digital_card", {
    p_loyalty_account_id: loyaltyAccountId,
    p_access_token_digest: creds.accessTokenDigest,
    p_scan_token_digest: creds.scanTokenDigest,
    p_card_code: creds.cardCode,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  const reissued = data as {
    digital_card_id?: string;
    card_code?: string;
    token_version?: number;
  } | null;

  await broadcastCardUpdated(reissued?.digital_card_id);

  revalidatePath("/merchant/scanner");
  revalidatePath("/merchant/customers");

  return {
    ok: true as const,
    cardUrl: `${getAppBaseUrl()}/card/${creds.rawAccessToken}`,
    cardCode: reissued?.card_code || creds.cardCode,
  };
}

export async function createStaffRecoveryCodeAction(loyaltyAccountId: string) {
  await requireStaffOrOwner();
  if (!z.string().uuid().safeParse(loyaltyAccountId).success) {
    return { ok: false as const, error: "Invalid account ID." };
  }

  const recoveryCode = generateRecoveryCode();
  const codeDigest = sha256Hex(normalizeRecoveryCode(recoveryCode));
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.rpc("create_staff_recovery_code", {
    p_loyalty_account_id: loyaltyAccountId,
    p_code_digest: codeDigest,
  });

  if (error || !data) {
    const msg = error?.message || "";
    if (msg.includes("FORBIDDEN_TENANT_ACCESS") || msg.includes("ACCOUNT_NOT_FOUND")) {
      return { ok: false as const, error: "Account not found for your business." };
    }
    return { ok: false as const, error: msg || "Failed to generate recovery code." };
  }

  revalidatePath("/merchant/customers");

  return {
    ok: true as const,
    recoveryCode,
    expiresAt: (data as { expires_at: string }).expires_at,
  };
}
