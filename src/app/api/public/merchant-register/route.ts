import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizePhoneNumber } from "@/lib/security/phone";
import { sha256Hex } from "@/lib/security/tokens";
import { slugifyText } from "@/lib/utils";

import { BUSINESS_CATEGORIES } from "@/lib/loyalty/types";

const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  businessName: z.string().trim().min(2, "Business name is required").max(120),
  category: z.enum(BUSINESS_CATEGORIES).default("retail_store"),
  planCode: z.string().trim().min(2).max(40).optional(),
  email: z.string().trim().email("Valid email address is required").max(160),
  phone: z.string().trim().min(7, "Phone number is required").max(32),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  confirmPassword: z.string().min(8).max(128).optional(),
  acceptTerms: z.literal(true, {
    message: "You must accept the terms and privacy policy",
  }),
  preferredLocale: z.enum(["ar", "en"]).default("ar"),
}).refine((data) => !data.confirmPassword || data.password === data.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

export async function POST(request: Request) {
  try {
    const hdrs = await headers();
    const ip =
      hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      hdrs.get("x-real-ip") ||
      "unknown";
    const ipHash = sha256Hex(ip);

    const admin = createSupabaseAdminClient();
    const { data: rl } = await admin.rpc("check_and_increment_rate_limit", {
      p_bucket_key: `merchant-register:${ipHash}`,
      p_window_seconds: 1800,
      p_max_requests: 10,
    });

    if (rl && (rl as { allowed?: boolean }).allowed === false) {
      return NextResponse.json(
        { ok: false, error: "Too many registration attempts. Please try again later." },
        { status: 429 },
      );
    }

    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message || "Invalid registration details.",
        },
        { status: 400 },
      );
    }

    const normalizedPhone = normalizePhoneNumber(parsed.data.phone);
    if (!normalizedPhone.valid || !normalizedPhone.e164) {
      return NextResponse.json(
        { ok: false, error: "Please enter a valid mobile phone number." },
        { status: 400 },
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();

    // Never link or overwrite an existing account (prevents unverified email takeover)
    const { data: createdAuth, error: createUserErr } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: {
        full_name: parsed.data.fullName,
        preferred_locale: parsed.data.preferredLocale,
      },
    });

    if (createUserErr || !createdAuth?.user) {
      const msg = (createUserErr?.message || "").toLowerCase();
      if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
        return NextResponse.json(
          {
            ok: false,
            error:
              parsed.data.preferredLocale === "ar"
                ? "يوجد حساب مسجل بهذا البريد الإلكتروني بالفعل. يرجى تسجيل الدخول."
                : "An account with this email already exists. Please sign in instead.",
          },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { ok: false, error: createUserErr?.message || "Could not create merchant account." },
        { status: 400 },
      );
    }

    const userId = createdAuth.user.id;
    const nowIso = new Date().toISOString();

    await admin.from("profiles").upsert(
      {
        user_id: userId,
        email: normalizedEmail,
        full_name: parsed.data.fullName,
        phone_e164: normalizedPhone.e164,
        terms_accepted_at: nowIso,
        preferred_locale: parsed.data.preferredLocale,
        platform_role: "USER",
      },
      { onConflict: "user_id" },
    );

    const baseSlug = slugifyText(parsed.data.businessName) || "shop";
    let candidateSlug = baseSlug;
    for (let i = 0; i < 8; i++) {
      const { data: exists } = await admin
        .from("organizations")
        .select("id")
        .eq("slug", candidateSlug)
        .maybeSingle();
      if (!exists) break;
      candidateSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const requestedPlanCode = parsed.data.planCode?.toLowerCase() || "starter";
    const { data: selectedPlan } = await admin
      .from("plans")
      .select("id, code")
      .eq("code", requestedPlanCode)
      .eq("is_active", true)
      .eq("is_public", true)
      .maybeSingle();

    const { data: fallbackStarterPlan } = selectedPlan
      ? { data: selectedPlan }
      : await admin.from("plans").select("id, code").eq("code", "starter").maybeSingle();

    const { data: orgRow, error: orgErr } = await admin
      .from("organizations")
      .insert({
        name: parsed.data.businessName,
        slug: candidateSlug,
        category: parsed.data.category,
        phone_e164: normalizedPhone.e164,
        preferred_language: parsed.data.preferredLocale,
        migration_review_status: "NOT_REQUIRED",
      })
      .select("id, slug")
      .single();

    if (orgErr || !orgRow) {
      await admin.auth.admin.deleteUser(userId).catch(() => {});
      return NextResponse.json(
        { ok: false, error: orgErr?.message || "Failed to initialize merchant workspace." },
        { status: 500 },
      );
    }

    const { data: branchRow, error: branchErr } = await admin
      .from("branches")
      .insert({
        organization_id: orgRow.id,
        name: "Main Branch",
        phone_e164: normalizedPhone.e164,
        is_default: true,
      })
      .select("id")
      .single();

    const { error: memErr } = await admin.from("organization_memberships").insert({
      organization_id: orgRow.id,
      user_id: userId,
      role: "OWNER",
      default_branch_id: branchRow?.id ?? null,
      status: "ACTIVE",
    });

    const { error: subErr } = await admin.from("subscriptions").insert({
      organization_id: orgRow.id,
      plan_id: fallbackStarterPlan?.id ?? null,
      plan_code: fallbackStarterPlan?.code ?? "starter",
      status: "UNPAID",
      starts_at: null,
      current_period_starts_at: null,
      current_period_ends_at: null,
      is_complimentary: false,
    });

    if (branchErr || memErr || subErr) {
      await admin.from("organizations").delete().eq("id", orgRow.id);
      await admin.auth.admin.deleteUser(userId).catch(() => {});
      return NextResponse.json(
        {
          ok: false,
          error:
            memErr?.message ||
            subErr?.message ||
            branchErr?.message ||
            "Failed to finish merchant provisioning. Please retry.",
        },
        { status: 500 },
      );
    }

    await admin.from("audit_logs").insert({
      organization_id: orgRow.id,
      actor_user_id: userId,
      actor_role: "OWNER",
      action: "MERCHANT_REGISTERED_UNPAID",
      target_type: "organization",
      target_id: orgRow.id,
      metadata: {
        slug: orgRow.slug,
        initial_subscription_status: "UNPAID",
      },
    });

    return NextResponse.json({
      ok: true,
      organizationId: orgRow.id,
      slug: orgRow.slug,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unexpected registration error." },
      { status: 500 },
    );
  }
}
