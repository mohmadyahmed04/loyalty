"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getAppBaseUrl } from "@/lib/supabase/env";
import {
  adminPaymentReviewSchema,
  adminPlanUpsertSchema,
  instapayConfigSchema,
} from "@/lib/loyalty/schemas";
import { generateOpaqueToken, sha256Hex } from "@/lib/security/tokens";
import {
  enqueueWebhookEvent,
  notifyAutomationPaymentSubmitted,
  runSubscriptionLifecycleSweepSafe,
} from "@/lib/webhooks/dispatcher";
import { sendMerchantDecisionEmail } from "@/lib/email/resend";

function revalidateAdminPaths() {
  revalidatePath("/admin");
  revalidatePath("/admin/applications");
  revalidatePath("/admin/payments");
  revalidatePath("/admin/merchants");
  revalidatePath("/admin/organizations");
  revalidatePath("/admin/subscriptions");
  revalidatePath("/admin/plans");
  revalidatePath("/admin/analytics");
  revalidatePath("/admin/audit-logs");
  revalidatePath("/admin/settings");
  revalidatePath("/merchant/subscription");
}

export async function adminSetOrganizationStatusAction(
  organizationId: string,
  status: "ACTIVE" | "SUSPENDED",
  reason?: string,
) {
  await requirePlatformAdmin();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_organization_status", {
    p_organization_id: organizationId,
    p_status: status,
    p_reason: reason?.trim() || null,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidateAdminPaths();
  return { ok: true as const };
}

export async function adminSuspendOrRestoreSubscriptionAction(input: {
  organizationId: string;
  action: "SUSPEND" | "RESTORE";
  reason?: string;
}) {
  await requirePlatformAdmin();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_suspend_or_restore_subscription", {
    p_organization_id: input.organizationId,
    p_action: input.action,
    p_reason: input.reason?.trim() || null,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidateAdminPaths();
  return { ok: true as const, data };
}

export async function adminGrantComplimentarySubscriptionAction(input: {
  organizationId: string;
  expiresAt: string;
  reason: string;
  planCode?: string;
}) {
  await requirePlatformAdmin();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_grant_complimentary_subscription", {
    p_organization_id: input.organizationId,
    p_expires_at: input.expiresAt,
    p_reason: input.reason.trim(),
    p_plan_code: input.planCode || "starter",
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidateAdminPaths();
  return { ok: true as const, data };
}

export async function adminUpdateSubscriptionAction(input: {
  organizationId: string;
  status:
    | "PENDING_ACTIVATION"
    | "ACTIVE"
    | "EXPIRED"
    | "SUSPENDED"
    | "CANCELLED"
    | "TRIAL";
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

  revalidateAdminPaths();
  return { ok: true as const };
}

export async function adminToggleTemplateActiveAction(templateId: string, isActive: boolean) {
  const auth = await requirePlatformAdmin();
  const admin = createSupabaseAdminClient();

  const { error } = await admin
    .from("card_templates")
    .update({ is_active: isActive })
    .eq("id", templateId);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await admin.from("audit_logs").insert({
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

export async function adminReviewPaymentRequestAction(input: unknown) {
  await requirePlatformAdmin();
  const parsed = adminPaymentReviewSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message || "Invalid review payload",
    };
  }

  const supabase = await createSupabaseServerClient();

  if (parsed.data.decision === "APPROVE") {
    const rawInviteToken = generateOpaqueToken(28);
    const inviteDigest = sha256Hex(rawInviteToken);

    const { data, error } = await supabase.rpc("admin_approve_payment_request", {
      p_payment_request_id: parsed.data.paymentRequestId,
      p_invitation_token_digest: inviteDigest,
      p_note: parsed.data.reason || null,
      p_verified_bank_tx_id: parsed.data.verifiedBankTxId || null,
    });

    if (error || !data) {
      const msg = error?.message || "";
      if (msg.includes("DUPLICATE_TRANSACTION_REFERENCE")) {
        return {
          ok: false as const,
          error:
            "Cannot approve: this bank transaction reference has already been verified for another payment.",
        };
      }
      return { ok: false as const, error: msg || "Payment approval failed." };
    }

    const res = data as {
      payment_request_id: string;
      payment_id: string;
      purpose: string;
      application_id?: string | null;
      organization_id?: string | null;
      subscription_id?: string | null;
      invitation_id?: string | null;
      owner_email?: string | null;
      business_name?: string | null;
      period_ends_at?: string | null;
      idempotent_replay?: boolean;
    };

    revalidateAdminPaths();
    const invitationUrl =
      res.purpose === "INITIAL_SUBSCRIPTION" &&
      res.invitation_id &&
      !res.organization_id &&
      !res.idempotent_replay
        ? `${getAppBaseUrl()}/merchant-invite/${rawInviteToken}`
        : null;

    return {
      ok: true as const,
      result: res,
      invitationUrl,
      merchantEmailSent: false,
    };
  }

  if (parsed.data.decision === "REVIEW_LATER") {
    const auth = await requirePlatformAdmin();
    const admin = createSupabaseAdminClient();
    await admin.from("audit_logs").insert({
      actor_user_id: auth.user.id,
      actor_role: "PLATFORM_ADMIN",
      action: "ADMIN_PAYMENT_MARKED_REVIEW_LATER",
      target_type: "payment_request",
      target_id: parsed.data.paymentRequestId,
      metadata: {
        note: parsed.data.reason || null,
      },
    });
    revalidateAdminPaths();
    return { ok: true as const, result: { status: "PENDING_VERIFICATION" }, invitationUrl: null };
  }

  if (parsed.data.decision === "REJECT") {
    const { data, error } = await supabase.rpc("admin_reject_payment_request", {
      p_payment_request_id: parsed.data.paymentRequestId,
      p_reason: parsed.data.reason,
    });

    if (error || !data) {
      return { ok: false as const, error: error?.message || "Payment rejection failed." };
    }

    await enqueueWebhookEvent({
      eventType: "payment.rejected",
      idempotencyKey: `payment.rejected:${parsed.data.paymentRequestId}`,
      payload: {
        payment_request_id: parsed.data.paymentRequestId,
        reason: parsed.data.reason,
      },
    });

    const admin = createSupabaseAdminClient();
    const { data: reqRow } = await admin
      .from("payment_requests")
      .select("application:merchant_applications(email, business_name)")
      .eq("id", parsed.data.paymentRequestId)
      .maybeSingle();
    const appObj = reqRow
      ? Array.isArray(reqRow.application)
        ? reqRow.application[0]
        : reqRow.application
      : null;

    let merchantEmailSent = false;
    if (appObj?.email) {
      const mailRes = await sendMerchantDecisionEmail({
        paymentRequestId: parsed.data.paymentRequestId,
        toEmail: appObj.email,
        businessName: appObj.business_name || "Merchant",
        decision: "REJECTED",
        reason: parsed.data.reason,
      });
      merchantEmailSent = mailRes.delivered;
    }

    revalidateAdminPaths();
    return { ok: true as const, result: data, invitationUrl: null, merchantEmailSent };
  }

  const { data, error } = await supabase.rpc("admin_request_payment_correction", {
    p_payment_request_id: parsed.data.paymentRequestId,
    p_note: parsed.data.reason,
  });

  if (error || !data) {
    return { ok: false as const, error: error?.message || "Could not request correction." };
  }

  revalidateAdminPaths();
  return { ok: true as const, result: data, invitationUrl: null };
}

export async function adminReissueMerchantInvitationAction(applicationId: string) {
  await requirePlatformAdmin();
  if (!z.string().uuid().safeParse(applicationId).success) {
    return { ok: false as const, error: "Invalid application ID" };
  }

  const rawInviteToken = generateOpaqueToken(28);
  const inviteDigest = sha256Hex(rawInviteToken);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_reissue_merchant_invitation", {
    p_application_id: applicationId,
    p_new_token_digest: inviteDigest,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidateAdminPaths();
  return {
    ok: true as const,
    invitationUrl: `${getAppBaseUrl()}/merchant-invite/${rawInviteToken}`,
  };
}

export async function adminReviewLegacyMerchantAction(input: {
  organizationId: string;
  decision: "REQUIRE_PAYMENT_EXPIRE" | "KEEP_LEGACY_TRIAL_UNTIL_END";
  note?: string;
}) {
  await requirePlatformAdmin();
  if (!z.string().uuid().safeParse(input.organizationId).success) {
    return { ok: false as const, error: "Invalid organization ID" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_review_legacy_merchant", {
    p_organization_id: input.organizationId,
    p_decision: input.decision,
    p_note: input.note?.trim() || null,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidateAdminPaths();
  return { ok: true as const };
}

export async function adminUpsertPlanAction(input: unknown) {
  const auth = await requirePlatformAdmin();
  const parsed = adminPlanUpsertSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid plan input" };
  }

  const admin = createSupabaseAdminClient();
  const nextStatus = parsed.data.isActive && parsed.data.isPublic ? "PUBLISHED" : "DRAFT";
  const { error } = await admin.from("plans").upsert(
    {
      code: parsed.data.code.toLowerCase(),
      name: parsed.data.name,
      name_ar: parsed.data.nameAr,
      price_egp: parsed.data.priceEgp,
      currency: "EGP",
      billing_period_months: parsed.data.billingPeriodMonths,
      max_loyalty_programs: parsed.data.maxLoyaltyPrograms,
      max_branches: parsed.data.maxBranches,
      is_active: parsed.data.isActive,
      is_public: parsed.data.isPublic,
      status: nextStatus,
    },
    { onConflict: "code" },
  );

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await admin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_PLAN_UPSERTED",
    target_type: "plan",
    metadata: {
      code: parsed.data.code,
      price_egp: parsed.data.priceEgp,
      max_loyalty_programs: parsed.data.maxLoyaltyPrograms,
      is_active: parsed.data.isActive,
      is_public: parsed.data.isPublic,
      status: nextStatus,
    },
  });

  revalidatePath("/");
  revalidatePath("/apply");
  revalidatePath("/pricing");
  revalidatePath("/merchant/subscription");
  revalidateAdminPaths();
  return { ok: true as const };
}

export async function adminUpdateInstapayConfigAction(input: unknown) {
  const auth = await requirePlatformAdmin();
  const parsed = instapayConfigSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid settings" };
  }

  const { starter_price_egp, ...configValue } = parsed.data;
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("platform_settings").upsert({
    key: "instapay_payment_config",
    value: configValue,
    updated_by: auth.user.id,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  if (typeof starter_price_egp === "number" && Number.isFinite(starter_price_egp)) {
    const { error: planErr } = await admin
      .from("plans")
      .update({ price_egp: starter_price_egp })
      .eq("code", "starter");
    if (planErr) {
      return { ok: false as const, error: planErr.message };
    }
  }

  await admin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_INSTAPAY_SETTINGS_UPDATED",
    target_type: "platform_settings",
    metadata: {
      payment_method: configValue.payment_method,
      transfer_type: configValue.transfer_type,
      recipient_phone: configValue.recipient_phone,
      ipa_enabled: configValue.ipa_enabled,
      recipient_ipa: configValue.recipient_ipa,
      recipient_name: configValue.recipient_name,
      starter_price_egp: starter_price_egp ?? null,
    },
  });

  revalidatePath("/apply");
  revalidatePath("/subscribe");
  revalidatePath("/pricing");
  revalidateAdminPaths();
  return { ok: true as const };
}

export async function adminRunLifecycleSweepAction() {
  await requirePlatformAdmin();
  const res = await runSubscriptionLifecycleSweepSafe();
  revalidateAdminPaths();
  return { ok: true as const, summary: res };
}

export async function adminRetryEmailNotificationAction(paymentRequestId: string) {
  const auth = await requirePlatformAdmin();
  const res = await notifyAutomationPaymentSubmitted({ paymentRequestId });
  const admin = createSupabaseAdminClient();
  await admin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_RETRIED_EMAIL_NOTIFICATION",
    target_type: "payment_request",
    target_id: paymentRequestId,
    metadata: res,
  });
  revalidateAdminPaths();
  return res;
}

export async function adminConfirmEmailTokenAction(input: {
  token: string;
  decision: "APPROVE" | "REJECT";
  verifiedBankTxId?: string;
  reason?: string;
}) {
  await requirePlatformAdmin();
  const rawToken = (input.token || "").trim();
  if (rawToken.length < 16) {
    return { ok: false as const, error: "Invalid action token." };
  }

  const admin = createSupabaseAdminClient();
  const digest = sha256Hex(rawToken);
  const nowIso = new Date().toISOString();

  const { data: consumed, error: consumeErr } = await admin
    .from("payment_approval_tokens")
    .update({ used_at: nowIso })
    .eq("token_digest", digest)
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .select("payment_request_id")
    .maybeSingle();

  if (consumeErr || !consumed) {
    return {
      ok: false as const,
      error: "This email action link has expired or was already used.",
    };
  }

  return adminReviewPaymentRequestAction({
    paymentRequestId: consumed.payment_request_id,
    decision: input.decision,
    verifiedBankTxId: input.verifiedBankTxId || "",
    reason: input.reason || "",
  });
}

export async function adminResendMerchantActivationEmailAction(paymentRequestId: string) {
  const auth = await requirePlatformAdmin();
  const parsedId = z.string().uuid().safeParse(paymentRequestId);
  if (!parsedId.success) {
    return { ok: false as const, error: "Invalid payment request id." };
  }

  const admin = createSupabaseAdminClient();
  const { data: rl } = await admin.rpc("check_and_increment_rate_limit", {
    p_bucket_key: `resend-invite:${parsedId.data}`,
    p_window_seconds: 3600,
    p_max_requests: 5,
  });

  if (rl && (rl as { allowed?: boolean }).allowed === false) {
    return {
      ok: false as const,
      error: "Rate limit exceeded (max 5 activation email resends per hour for this request).",
    };
  }

  const { data: reqRow, error: reqErr } = await admin
    .from("payment_requests")
    .select(
      "id, purpose, status, application_id, application:merchant_applications(business_name, email)",
    )
    .eq("id", parsedId.data)
    .maybeSingle();

  if (reqErr || !reqRow) {
    return { ok: false as const, error: "Payment request not found." };
  }
  if (reqRow.status !== "APPROVED" || reqRow.purpose !== "INITIAL_SUBSCRIPTION") {
    return {
      ok: false as const,
      error: "Activation email resend is only available for approved initial subscriptions.",
    };
  }

  const appObj = Array.isArray(reqRow.application) ? reqRow.application[0] : reqRow.application;
  const toEmail = appObj?.email?.trim() || "";
  const businessName = appObj?.business_name?.trim() || "RECALL Merchant";

  if (!toEmail) {
    return { ok: false as const, error: "Merchant email is missing on the application." };
  }

  const { data: invRow } = await admin
    .from("merchant_invitations")
    .select("id, status")
    .eq("payment_id", parsedId.data)
    .maybeSingle();

  if (!invRow) {
    return { ok: false as const, error: "No merchant invitation record found for this payment." };
  }
  if (invRow.status === "ACCEPTED") {
    return {
      ok: false as const,
      error: "Merchant has already accepted the invitation and created their account.",
    };
  }

  const rawInviteToken = generateOpaqueToken(24);
  const tokenDigest = sha256Hex(rawInviteToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { error: updErr } = await admin
    .from("merchant_invitations")
    .update({
      token_digest: tokenDigest,
      status: "PENDING",
      expires_at: expiresAt,
    })
    .eq("id", invRow.id)
    .neq("status", "ACCEPTED");

  if (updErr) {
    return { ok: false as const, error: updErr.message };
  }

  const invitationUrl = `${getAppBaseUrl()}/merchant-invite/${rawInviteToken}`;
  const emailRes = await sendMerchantDecisionEmail({
    paymentRequestId: parsedId.data,
    toEmail,
    businessName,
    decision: "APPROVED_INVITE",
    invitationUrl,
  });

  await admin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_RESENT_MERCHANT_INVITE_EMAIL",
    target_type: "payment_request",
    target_id: parsedId.data,
    metadata: {
      delivered: emailRes.delivered,
      provider: emailRes.provider,
      message_id: emailRes.messageId || null,
      error: emailRes.error || null,
    },
  });

  revalidateAdminPaths();
  return {
    ok: true as const,
    delivered: emailRes.delivered,
    invitationUrl,
    error: emailRes.error,
  };
}

async function hardDeleteOrganizationByAdmin(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  organizationId: string,
) {
  const { data: orgReqRows } = await admin
    .from("payment_requests")
    .select("id")
    .eq("organization_id", organizationId);
  const reqIds = (orgReqRows || []).map((r) => r.id);

  await admin
    .from("subscriptions")
    .update({ last_confirmed_payment_id: null })
    .eq("organization_id", organizationId);
  await admin.from("subscription_history").delete().eq("organization_id", organizationId);
  if (reqIds.length > 0) {
    const { data: linkedPays } = await admin
      .from("payments")
      .select("id")
      .in("payment_request_id", reqIds);
    const linkedPayIds = (linkedPays || []).map((p) => p.id);
    if (linkedPayIds.length > 0) {
      await admin
        .from("subscriptions")
        .update({ last_confirmed_payment_id: null })
        .in("last_confirmed_payment_id", linkedPayIds);
      await admin.from("subscription_history").delete().in("payment_id", linkedPayIds);
      await admin.from("merchant_invitations").delete().in("payment_id", linkedPayIds);
      await admin.from("payments").delete().in("id", linkedPayIds);
    }
    await admin.from("notification_jobs").delete().in("payment_request_id", reqIds);
    await admin.from("notification_logs").delete().in("payment_request_id", reqIds);
  }
  await admin.from("payments").delete().eq("organization_id", organizationId);
  await admin.from("payment_requests").delete().eq("organization_id", organizationId);
  await admin.from("subscriptions").delete().eq("organization_id", organizationId);
  await admin.from("organization_memberships").delete().eq("organization_id", organizationId);
  await admin.from("digital_cards").delete().eq("organization_id", organizationId);
  await admin.from("loyalty_programs").delete().eq("organization_id", organizationId);

  // loyalty_events / loyalty_ledger / visits have append-only triggers (prevent_mutation).
  // Try hard delete first; if blocked by append-only trigger, soft-delete the organization cleanly.
  const { error: ledgerErr } = await admin
    .from("loyalty_ledger")
    .delete()
    .eq("organization_id", organizationId);

  if (!ledgerErr) {
    await admin.from("rewards").delete().eq("organization_id", organizationId);
    await admin.from("visits").delete().eq("organization_id", organizationId);
    const { error: evErr } = await admin
      .from("loyalty_events")
      .delete()
      .eq("organization_id", organizationId);

    if (!evErr) {
      await admin.from("loyalty_accounts").delete().eq("organization_id", organizationId);
      await admin.from("customers").delete().eq("organization_id", organizationId);
      await admin.from("branches").delete().eq("organization_id", organizationId);
      const { error: orgDelErr } = await admin
        .from("organizations")
        .delete()
        .eq("id", organizationId);
      if (!orgDelErr) return null;
    }
  }

  // Fallback: archive/soft-delete org when append-only loyalty_events exist (all payments & subs are already deleted)
  const { error: softErr } = await admin
    .from("organizations")
    .update({
      deleted_at: new Date().toISOString(),
      status: "SUSPENDED",
      suspension_reason: "Deleted by platform admin",
    })
    .eq("id", organizationId);

  return softErr;
}

export async function adminDeleteOrganizationAction(organizationId: string) {
  const auth = await requirePlatformAdmin();
  const parsed = z.string().uuid().safeParse(organizationId);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid organization ID." };
  }

  const admin = createSupabaseAdminClient();
  const { data: org } = await admin
    .from("organizations")
    .select("id, name, slug")
    .eq("id", parsed.data)
    .maybeSingle();

  if (!org) {
    return { ok: false as const, error: "Organization not found." };
  }

  const delErr = await hardDeleteOrganizationByAdmin(admin, parsed.data);
  if (delErr) {
    return { ok: false as const, error: delErr.message };
  }

  await admin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_DELETED_ORGANIZATION",
    target_type: "organization",
    target_id: parsed.data,
    metadata: { name: org.name, slug: org.slug },
  });

  revalidateAdminPaths();
  revalidatePath("/admin/revenue");
  revalidatePath("/admin/merchants");
  revalidatePath("/admin/organizations");
  return { ok: true as const };
}

export async function adminPurgeE2ETestDataAction() {
  const auth = await requirePlatformAdmin();
  const admin = createSupabaseAdminClient();

  const { data: testOrgs, error } = await admin
    .from("organizations")
    .select("id, slug")
    .is("deleted_at", null)
    .or("slug.ilike.e2e-cafe-%,name.ilike.E2E Cafe %");

  if (error) {
    return { ok: false as const, error: error.message };
  }

  let deletedCount = 0;
  for (const org of testOrgs || []) {
    const err = await hardDeleteOrganizationByAdmin(admin, org.id);
    if (!err) deletedCount += 1;
  }

  // Also clean up orphan E2E auth users if any
  const { data: testProfiles } = await admin
    .from("profiles")
    .select("user_id, email")
    .ilike("email", "e2e.%@example.com");
  for (const p of testProfiles || []) {
    await admin.auth.admin.deleteUser(p.user_id).catch(() => {});
  }

  await admin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_PURGED_E2E_TEST_DATA",
    target_type: "system",
    metadata: { deleted_orgs: deletedCount },
  });

  revalidateAdminPaths();
  revalidatePath("/admin/revenue");
  revalidatePath("/admin/merchants");
  revalidatePath("/admin/organizations");
  return { ok: true as const, deletedCount };
}

export async function adminDeletePaymentRequestAction(paymentRequestId: string) {
  const auth = await requirePlatformAdmin();
  const parsed = z.string().uuid().safeParse(paymentRequestId);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid payment request ID." };
  }

  const admin = createSupabaseAdminClient();
  const { data: linkedPayments } = await admin
    .from("payments")
    .select("id")
    .eq("payment_request_id", parsed.data);
  const linkedPaymentIds = (linkedPayments || []).map((p) => p.id);

  if (linkedPaymentIds.length > 0) {
    await admin
      .from("subscriptions")
      .update({ last_confirmed_payment_id: null })
      .in("last_confirmed_payment_id", linkedPaymentIds);
    await admin.from("subscription_history").delete().in("payment_id", linkedPaymentIds);
    await admin.from("merchant_invitations").delete().in("payment_id", linkedPaymentIds);
    const { error: payDelErr } = await admin
      .from("payments")
      .delete()
      .in("id", linkedPaymentIds);
    if (payDelErr) {
      return { ok: false as const, error: payDelErr.message };
    }
  }

  await admin.from("notification_jobs").delete().eq("payment_request_id", parsed.data);
  await admin.from("notification_logs").delete().eq("payment_request_id", parsed.data);
  const { error } = await admin.from("payment_requests").delete().eq("id", parsed.data);
  if (error) {
    return { ok: false as const, error: error.message };
  }

  await admin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_DELETED_PAYMENT_REQUEST",
    target_type: "payment_request",
    target_id: parsed.data,
    metadata: { deleted_linked_payments: linkedPaymentIds.length },
  });

  revalidateAdminPaths();
  revalidatePath("/admin/payments");
  revalidatePath("/admin/revenue");
  return { ok: true as const };
}

export async function adminDeletePaymentAction(paymentId: string) {
  const auth = await requirePlatformAdmin();
  const parsed = z.string().uuid().safeParse(paymentId);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid payment ID." };
  }

  const admin = createSupabaseAdminClient();
  await admin
    .from("subscriptions")
    .update({ last_confirmed_payment_id: null })
    .eq("last_confirmed_payment_id", parsed.data);
  await admin.from("subscription_history").delete().eq("payment_id", parsed.data);

  const { error } = await admin.from("payments").delete().eq("id", parsed.data);
  if (error) {
    return { ok: false as const, error: error.message };
  }

  await admin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "PLATFORM_ADMIN",
    action: "ADMIN_DELETED_PAYMENT",
    target_type: "payment",
    target_id: parsed.data,
  });

  revalidateAdminPaths();
  revalidatePath("/admin/payments");
  revalidatePath("/admin/revenue");
  return { ok: true as const };
}
