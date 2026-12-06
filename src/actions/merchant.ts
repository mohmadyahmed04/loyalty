"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner, requireAuthenticatedUser } from "@/lib/auth/session";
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
    return { ok: false as const, error: error?.message || "Failed to create business profile" };
  }

  revalidatePath("/onboarding");
  revalidatePath("/dashboard");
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

  const { data, error } = await supabase
    .from("loyalty_programs")
    .insert({
      organization_id: auth.membership.organizationId,
      template_id: dbTemplate?.id ?? null,
      name: parsedOffer.data.programName,
      status: "DRAFT",
      draft_design_config: parsedDesign.data,
      draft_offer_config: parsedOffer.data,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false as const, error: error?.message || "Could not create loyalty card draft" };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/cards");
  return { ok: true as const, programId: data.id as string };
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

  revalidatePath(`/dashboard/cards/${input.programId}/editor`);
  revalidatePath("/dashboard/cards");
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

  const { data: created, error } = await supabase
    .from("loyalty_programs")
    .insert({
      organization_id: auth.membership.organizationId,
      template_id: source.template_id,
      name: `${source.name} (Copy)`,
      status: "DRAFT",
      draft_design_config: source.draft_design_config,
      draft_offer_config: clonedOffer,
    })
    .select("id")
    .single();

  if (error || !created) {
    return { ok: false as const, error: error?.message || "Failed to duplicate draft" };
  }

  revalidatePath("/dashboard/cards");
  return { ok: true as const, programId: created.id as string };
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
    return { ok: false as const, error: error?.message || "Failed to publish loyalty program" };
  }

  const publicSlug = data.public_slug as string;
  const enrollmentUrl = `${getAppBaseUrl()}/join/${publicSlug}`;

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/cards");
  revalidatePath(`/dashboard/cards/${input.programId}/editor`);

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
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/cards");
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

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/settings");
  return { ok: true as const };
}

export async function createBranchAction(input: { name: string; address?: string; phone?: string }) {
  const auth = await requireMerchantOwner();
  if (!input.name || input.name.trim().length < 2) {
    return { ok: false as const, error: "Branch name is required" };
  }

  let phoneE164: string | null = null;
  if (input.phone?.trim()) {
    const norm = normalizePhoneNumber(input.phone);
    if (!norm.valid) {
      return { ok: false as const, error: "Invalid branch phone number" };
    }
    phoneE164 = norm.e164;
  }

  const supabase = await createSupabaseServerClient();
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

  revalidatePath("/dashboard/settings");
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

  revalidatePath("/dashboard/staff");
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
  revalidatePath("/dashboard/staff");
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
  revalidatePath("/dashboard/staff");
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
  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${customerId}`);
  return { ok: true as const };
}
