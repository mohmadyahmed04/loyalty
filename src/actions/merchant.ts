"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isSubscriptionActiveOrTrial,
  requireMerchantOwner,
  requireAuthenticatedUser,
} from "@/lib/auth/session";
import {
  businessIdentitySchema,
  cardDesignConfigSchema,
  loyaltyOfferConfigSchema,
  staffInviteSchema,
} from "@/lib/loyalty/schemas";
import { SYSTEM_CARD_TEMPLATES, personalizeTemplateDesign } from "@/lib/loyalty/templates";
import { normalizePhoneNumber } from "@/lib/security/phone";
import { generateOpaqueToken, sha256Hex } from "@/lib/security/tokens";
import { slugifyText } from "@/lib/utils";
import { getAppBaseUrl } from "@/lib/supabase/env";

function mapProgramError(errorMessage: string | undefined, fallback: string): string {
  const msg = errorMessage || "";
  if (msg.includes("PROGRAM_LIMIT_REACHED")) {
    const match = msg.match(/PROGRAM_LIMIT_REACHED:(\d+)/);
    const limit = match ? match[1] : "1";
    return `Your current subscription plan allows up to ${limit} active loyalty program(s).`;
  }
  if (msg.includes("SUBSCRIPTION_INACTIVE")) {
    return "Your subscription is inactive or expired. Please renew via InstaPay to create or publish loyalty programs.";
  }
  return msg || fallback;
}

export async function createOrganizationAction(input: unknown) {
  await requireAuthenticatedUser();
  const parsed = businessIdentitySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid business details" };
  }

  let phoneE164: string | null = null;
  if (parsed.data.phone.trim()) {
    const normalized = normalizePhoneNumber(parsed.data.phone);
    if (!normalized.valid || !normalized.e164) {
      return { ok: false as const, error: "Please enter a valid business phone number" };
    }
    phoneE164 = normalized.e164;
  }

  const supabase = await createSupabaseServerClient();
  const baseSlug = slugifyText(parsed.data.name) || "merchant";

  const { data, error } = await supabase.rpc("create_merchant_organization", {
    p_name: parsed.data.name,
    p_slug: baseSlug,
    p_category: parsed.data.category,
    p_address: parsed.data.address || null,
    p_phone_e164: phoneE164,
    p_preferred_language: parsed.data.preferredLanguage,
    p_logo_url: parsed.data.logoUrl ?? null,
    p_logo_storage_path: parsed.data.logoStoragePath ?? null,
  });

  if (error || !data) {
    const msg = error?.message || "";
    if (msg.includes("PAYMENT_APPROVAL_REQUIRED")) {
      return {
        ok: false as const,
        error: "Merchant account creation requires payment verification and an approved invitation.",
      };
    }
    return { ok: false as const, error: msg || "Failed to create business profile" };
  }

  revalidatePath("/merchant/onboarding");
  revalidatePath("/merchant");
  return {
    ok: true as const,
    organizationId: data.organization_id as string,
    branchId: data.branch_id as string,
    slug: data.slug as string,
  };
}

export async function createProgramDraftAction(input: {
  templateSlug: string;
  designConfig?: unknown;
  offerConfig?: unknown;
}) {
  const auth = await requireMerchantOwner();
  const supabase = await createSupabaseServerClient();

  const template =
    SYSTEM_CARD_TEMPLATES.find((t) => t.slug === input.templateSlug) ?? SYSTEM_CARD_TEMPLATES[0];

  const { data: dbTemplate } = await supabase
    .from("card_templates")
    .select("id")
    .eq("slug", template.slug)
    .maybeSingle();

  const defaultDesign = personalizeTemplateDesign(template, {
    name: auth.membership.organization.name,
    logoUrl: auth.membership.organization.logo_url,
  });

  const designCandidate = input.designConfig ?? defaultDesign;
  const offerCandidate = input.offerConfig ?? template.defaultOfferConfig;

  const parsedDesign = cardDesignConfigSchema.safeParse(designCandidate);
  if (!parsedDesign.success) {
    return { ok: false as const, error: parsedDesign.error.issues[0]?.message || "Invalid design config" };
  }

  const parsedOffer = loyaltyOfferConfigSchema.safeParse(offerCandidate);
  if (!parsedOffer.success) {
    return { ok: false as const, error: parsedOffer.error.issues[0]?.message || "Invalid offer config" };
  }

  // Enforces subscription status & Starter plan max_loyalty_programs = 1 atomically inside PostgreSQL
  const { data, error } = await supabase.rpc("create_loyalty_program_for_org", {
    p_template_id: dbTemplate?.id ?? null,
    p_name: parsedOffer.data.programName,
    p_draft_design_config: parsedDesign.data,
    p_draft_offer_config: parsedOffer.data,
  });

  if (error || !data) {
    return {
      ok: false as const,
      error: mapProgramError(error?.message, "Could not create loyalty card draft"),
    };
  }

  revalidatePath("/merchant");
  revalidatePath("/merchant/cards");
  return { ok: true as const, programId: (data as { program_id: string }).program_id };
}

export async function saveProgramDraftAction(input: {
  programId: string;
  designConfig: unknown;
  offerConfig: unknown;
}) {
  const auth = await requireMerchantOwner();
  const parsedDesign = cardDesignConfigSchema.safeParse(input.designConfig);
  if (!parsedDesign.success) {
    return { ok: false as const, error: parsedDesign.error.issues[0]?.message || "Invalid design settings" };
  }

  const parsedOffer = loyaltyOfferConfigSchema.safeParse(input.offerConfig);
  if (!parsedOffer.success) {
    return { ok: false as const, error: parsedOffer.error.issues[0]?.message || "Invalid offer configuration" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("loyalty_programs")
    .update({
      name: parsedOffer.data.programName,
      draft_design_config: parsedDesign.data,
      draft_offer_config: parsedOffer.data,
    })
    .eq("id", input.programId)
    .eq("organization_id", auth.membership.organizationId);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath(`/merchant/cards/${input.programId}/editor`);
  revalidatePath("/merchant/cards");
  return { ok: true as const, savedAt: new Date().toISOString() };
}

export async function duplicateProgramDraftAction(programId: string) {
  const auth = await requireMerchantOwner();
  const supabase = await createSupabaseServerClient();

  const { data: source, error: fetchError } = await supabase
    .from("loyalty_programs")
    .select("name, template_id, draft_design_config, draft_offer_config")
    .eq("id", programId)
    .eq("organization_id", auth.membership.organizationId)
    .maybeSingle();

  if (fetchError || !source) {
    return { ok: false as const, error: "Program not found" };
  }

  const clonedOffer = {
    ...(source.draft_offer_config as Record<string, unknown>),
    programName: `${source.name} (Copy)`,
  };

  const { data: created, error } = await supabase.rpc("create_loyalty_program_for_org", {
    p_template_id: source.template_id ?? null,
    p_name: `${source.name} (Copy)`,
    p_draft_design_config: source.draft_design_config,
    p_draft_offer_config: clonedOffer,
  });

  if (error || !created) {
    return {
      ok: false as const,
      error: mapProgramError(error?.message, "Failed to duplicate draft"),
    };
  }

  revalidatePath("/merchant/cards");
  return { ok: true as const, programId: (created as { program_id: string }).program_id };
}

export async function publishProgramAction(input: {
  programId: string;
  designConfig: unknown;
  offerConfig: unknown;
  requestedSlug?: string;
}) {
  const saveRes = await saveProgramDraftAction({
    programId: input.programId,
    designConfig: input.designConfig,
    offerConfig: input.offerConfig,
  });
  if (!saveRes.ok) {
    return saveRes;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("publish_loyalty_program", {
    p_program_id: input.programId,
    p_requested_slug: input.requestedSlug?.trim() || null,
  });

  if (error || !data) {
    return {
      ok: false as const,
      error: mapProgramError(error?.message, "Failed to publish loyalty program"),
    };
  }

  const publicSlug = data.public_slug as string;
  const enrollmentUrl = `${getAppBaseUrl()}/join/${publicSlug}`;

  revalidatePath("/merchant");
  revalidatePath("/merchant/cards");
  revalidatePath(`/merchant/cards/${input.programId}/editor`);

  return {
    ok: true as const,
    programId: data.program_id as string,
    versionId: data.version_id as string,
    versionNumber: data.version_number as number,
    publicSlug,
    rulesChanged: Boolean(data.rules_changed),
    enrollmentUrl,
  };
}

export async function setProgramStatusAction(
  programId: string,
  status: "PUBLISHED" | "PAUSED" | "ARCHIVED",
) {
  await requireMerchantOwner();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("set_program_status", {
    p_program_id: programId,
    p_status: status,
  });

  if (error) {
    return { ok: false as const, error: mapProgramError(error.message, error.message) };
  }

  revalidatePath("/merchant");
  revalidatePath("/merchant/cards");
  return { ok: true as const, status: data?.status as string };
}

export async function updateOrganizationSettingsAction(input: unknown) {
  const auth = await requireMerchantOwner();
  const parsed = businessIdentitySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid settings" };
  }

  let phoneE164: string | null = null;
  if (parsed.data.phone.trim()) {
    const normalized = normalizePhoneNumber(parsed.data.phone);
    if (!normalized.valid || !normalized.e164) {
      return { ok: false as const, error: "Invalid phone number format" };
    }
    phoneE164 = normalized.e164;
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("organizations")
    .update({
      name: parsed.data.name,
      category: parsed.data.category,
      address: parsed.data.address || null,
      phone_e164: phoneE164,
      preferred_language: parsed.data.preferredLanguage,
      logo_url: parsed.data.logoUrl ?? auth.membership.organization.logo_url,
      logo_storage_path: parsed.data.logoStoragePath ?? undefined,
    })
    .eq("id", auth.membership.organizationId);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/merchant");
  revalidatePath("/merchant/settings");
  return { ok: true as const };
}

export async function createBranchAction(input: { name: string; address?: string; phone?: string }) {
  const auth = await requireMerchantOwner();
  if (!input.name || input.name.trim().length < 2) {
    return { ok: false as const, error: "Branch name is required" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: sub } = await supabase
    .from("subscriptions")
    .select("status, trial_ends_at, current_period_ends_at")
    .eq("organization_id", auth.membership.organizationId)
    .maybeSingle();

  if (!isSubscriptionActiveOrTrial(sub)) {
    return { ok: false as const, error: "Active subscription required to add branches." };
  }

  let phoneE164: string | null = null;
  if (input.phone?.trim()) {
    const norm = normalizePhoneNumber(input.phone);
    if (!norm.valid) {
      return { ok: false as const, error: "Invalid branch phone number" };
    }
    phoneE164 = norm.e164;
  }

  const { error } = await supabase.from("branches").insert({
    organization_id: auth.membership.organizationId,
    name: input.name.trim(),
    address: input.address?.trim() || null,
    phone_e164: phoneE164,
    is_default: false,
    is_active: true,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/merchant/settings");
  return { ok: true as const };
}

export async function inviteStaffAction(input: unknown) {
  const auth = await requireMerchantOwner();
  const parsed = staffInviteSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid email" };
  }

  const rawToken = generateOpaqueToken(24);
  const digest = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const supabase = await createSupabaseServerClient();
  const { data: sub } = await supabase
    .from("subscriptions")
    .select("status, trial_ends_at, current_period_ends_at")
    .eq("organization_id", auth.membership.organizationId)
    .maybeSingle();

  if (!isSubscriptionActiveOrTrial(sub)) {
    return { ok: false as const, error: "Active subscription required to invite staff members." };
  }

  const { error } = await supabase.from("staff_invitations").insert({
    organization_id: auth.membership.organizationId,
    branch_id: parsed.data.branchId || auth.membership.defaultBranchId || null,
    email: parsed.data.email.toLowerCase(),
    role: "STAFF",
    token_digest: digest,
    status: "PENDING",
    invited_by: auth.user.id,
    expires_at: expiresAt,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/merchant/staff");
  return {
    ok: true as const,
    inviteUrl: `${getAppBaseUrl()}/invite/${rawToken}`,
  };
}

export async function revokeStaffInvitationAction(invitationId: string) {
  const auth = await requireMerchantOwner();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("staff_invitations")
    .update({ status: "REVOKED" })
    .eq("id", invitationId)
    .eq("organization_id", auth.membership.organizationId);

  if (error) {
    return { ok: false as const, error: error.message };
  }
  revalidatePath("/merchant/staff");
  return { ok: true as const };
}

export async function updateStaffMembershipStatusAction(
  membershipId: string,
  status: "ACTIVE" | "SUSPENDED",
) {
  const auth = await requireMerchantOwner();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("organization_memberships")
    .update({ status })
    .eq("id", membershipId)
    .eq("organization_id", auth.membership.organizationId)
    .eq("role", "STAFF");

  if (error) {
    return { ok: false as const, error: error.message };
  }
  revalidatePath("/merchant/staff");
  return { ok: true as const };
}

export async function anonymizeCustomerAction(customerId: string) {
  await requireMerchantOwner();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("anonymize_customer", {
    p_customer_id: customerId,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }
  revalidatePath("/merchant/customers");
  revalidatePath(`/merchant/customers/${customerId}`);
  return { ok: true as const };
}

export async function updateCustomerPrivacyAndCorrectionAction(input: {
  customerId: string;
  firstName?: string;
  lastName?: string | null;
  marketingConsent?: boolean;
}) {
  const auth = await requireMerchantOwner();
  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  const { data: existing } = await supabase
    .from("customers")
    .select("id, first_name, last_name, marketing_consent, status")
    .eq("id", input.customerId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!existing || existing.status === "ANONYMIZED") {
    return { ok: false as const, error: "Customer not found or anonymized." };
  }

  const patch: Record<string, unknown> = {};
  if (input.firstName && input.firstName.trim().length >= 1) {
    patch.first_name = input.firstName.trim().slice(0, 80);
  }
  if (input.lastName !== undefined) {
    patch.last_name = input.lastName?.trim() ? input.lastName.trim().slice(0, 80) : null;
  }
  if (typeof input.marketingConsent === "boolean") {
    patch.marketing_consent = input.marketingConsent;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: true as const };
  }

  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const admin = createSupabaseAdminClient();

  const { error } = await admin
    .from("customers")
    .update(patch)
    .eq("id", input.customerId)
    .eq("organization_id", orgId);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  if (
    typeof input.marketingConsent === "boolean" &&
    input.marketingConsent !== existing.marketing_consent
  ) {
    await admin.from("consent_records").insert({
      organization_id: orgId,
      customer_id: input.customerId,
      consent_type: "MARKETING",
      granted: input.marketingConsent,
      policy_version: "v1",
      source: input.marketingConsent ? "MERCHANT_CORRECTION" : "CONSENT_WITHDRAWAL",
    });
  }

  await admin.from("audit_logs").insert({
    organization_id: orgId,
    actor_user_id: auth.user.id,
    actor_role: "OWNER",
    action: "MERCHANT_UPDATED_CUSTOMER_PRIVACY_OR_CORRECTION",
    target_type: "customer",
    target_id: input.customerId,
    metadata: {
      updated_fields: Object.keys(patch),
    },
  });

  revalidatePath("/merchant/customers");
  revalidatePath(`/merchant/customers/${input.customerId}`);
  return { ok: true as const };
}
