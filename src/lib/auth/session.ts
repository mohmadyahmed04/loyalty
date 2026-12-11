import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import {
  isSubscriptionActiveOrTrial,
  resolvePlanFeatureFlags,
  type PlanFeatureMap,
} from "@/lib/auth/entitlement-utils";

export { isSubscriptionActiveOrTrial };

export type MembershipRole = "OWNER" | "STAFF";
export type PlatformRole = "USER" | "PLATFORM_ADMIN";

export interface ActiveMembership {
  id: string;
  organizationId: string;
  role: MembershipRole;
  defaultBranchId: string | null;
  status: string;
  organization: {
    id: string;
    name: string;
    slug: string;
    category: string;
    logo_url: string | null;
    address: string | null;
    phone_e164: string | null;
    preferred_language: "en" | "ar";
    status: "ACTIVE" | "SUSPENDED";
  };
}

export interface AuthContext {
  user: {
    id: string;
    email: string | null;
  };
  profile: {
    user_id: string;
    email: string | null;
    full_name: string | null;
    preferred_locale: "en" | "ar";
    platform_role: PlatformRole;
  };
  membership: ActiveMembership | null;
}

export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const { isConfigured } = getSupabasePublicEnv();
  if (!isConfigured) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  let userId: string | null = null;
  let userEmail: string | null = null;
  let userFullNameMeta: string | null = null;

  try {
    const claimsResult = await supabase.auth.getClaims();
    const claims = claimsResult.data?.claims as
      | { sub?: string; email?: string; user_metadata?: { full_name?: string } }
      | undefined;
    if (!claimsResult.error && claims?.sub) {
      userId = claims.sub;
      userEmail = typeof claims.email === "string" ? claims.email : null;
      userFullNameMeta =
        typeof claims.user_metadata?.full_name === "string" ? claims.user_metadata.full_name : null;
    }
  } catch {
    // Fall back to getUser() below
  }

  if (!userId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return null;
    }
    userId = user.id;
    userEmail = user.email ?? null;
    userFullNameMeta =
      typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null;
  }

  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase
      .from("profiles")
      .select("user_id, email, full_name, preferred_locale, platform_role")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("organization_memberships")
      .select(
        "id, organization_id, role, default_branch_id, status, organization:organizations(id, name, slug, category, logo_url, address, phone_e164, preferred_language, status)",
      )
      .eq("user_id", userId)
      .eq("status", "ACTIVE")
      .order("created_at", { ascending: true }),
  ]);

  const rawMembership = memberships?.[0] as
    | (Omit<ActiveMembership, "organization"> & {
        organization_id: string;
        default_branch_id: string | null;
        organization: ActiveMembership["organization"] | ActiveMembership["organization"][];
      })
    | undefined;

  let activeMembership: ActiveMembership | null = null;
  if (rawMembership) {
    const org = Array.isArray(rawMembership.organization)
      ? rawMembership.organization[0]
      : rawMembership.organization;
    if (org) {
      activeMembership = {
        id: rawMembership.id,
        organizationId: rawMembership.organization_id,
        role: rawMembership.role,
        defaultBranchId: rawMembership.default_branch_id,
        status: rawMembership.status,
        organization: org,
      };
    }
  }

  return {
    user: {
      id: userId,
      email: userEmail,
    },
    profile: {
      user_id: userId,
      email: profile?.email ?? userEmail ?? null,
      full_name: profile?.full_name ?? userFullNameMeta ?? null,
      preferred_locale: profile?.preferred_locale === "ar" ? "ar" : "en",
      platform_role: profile?.platform_role === "PLATFORM_ADMIN" ? "PLATFORM_ADMIN" : "USER",
    },
    membership: activeMembership,
  };
});

export async function requireAuthenticatedUser(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login");
  }
  return ctx;
}

export async function requireMerchantOwner(): Promise<AuthContext & { membership: ActiveMembership }> {
  const ctx = await requireAuthenticatedUser();
  if (ctx.profile.platform_role === "PLATFORM_ADMIN") {
    redirect("/admin");
  }
  if (!ctx.membership) {
    redirect("/merchant/onboarding");
  }
  if (ctx.membership.role !== "OWNER") {
    redirect("/merchant/scanner");
  }
  return ctx as AuthContext & { membership: ActiveMembership };
}

export async function requireStaffOrOwner(): Promise<AuthContext & { membership: ActiveMembership }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.membership) {
    if (ctx.profile.platform_role === "PLATFORM_ADMIN") {
      redirect("/admin");
    }
    redirect("/merchant/onboarding");
  }
  return ctx as AuthContext & { membership: ActiveMembership };
}

export async function requirePlatformAdmin(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/admin/login");
  }
  if (ctx.profile.platform_role !== "PLATFORM_ADMIN") {
    if (ctx.membership?.role === "OWNER") {
      redirect("/merchant");
    }
    if (ctx.membership?.role === "STAFF") {
      redirect("/merchant/scanner");
    }
    redirect("/admin/login");
  }
  return ctx;
}

export interface MerchantEntitlements {
  operational: boolean;
  status: string;
  planCode: string;
  planName: string;
  planNameAr: string;
  priceEgp: number;
  maxLoyaltyPrograms: number;
  activeProgramsCount: number;
  canCreateProgram: boolean;
  canPublishProgram: boolean;
  currentPeriodEndsAt: string | null;
  trialEndsAt: string | null;
  daysRemaining: number | null;
  organizationSuspended: boolean;
  features: PlanFeatureMap;
}

const fetchMerchantEntitlementsCached = cache(
  async (orgId: string, orgStatus: "ACTIVE" | "SUSPENDED"): Promise<MerchantEntitlements> => {
    const supabase = await createSupabaseServerClient();

    const [{ data: sub }, { count: programsCount }] = await Promise.all([
      supabase
        .from("subscriptions")
        .select(
          "status, plan_code, trial_ends_at, current_period_ends_at, plan:plans!subscriptions_plan_id_fkey(code, name, name_ar, price_egp, max_loyalty_programs, feature_flags)",
        )
        .eq("organization_id", orgId)
        .maybeSingle(),
      supabase
        .from("loyalty_programs")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .is("deleted_at", null)
        .neq("status", "ARCHIVED"),
    ]);

    const rawPlan = sub?.plan;
    const planObj = rawPlan ? (Array.isArray(rawPlan) ? rawPlan[0] : rawPlan) : null;

    const orgSuspended = orgStatus !== "ACTIVE";
    const subOperational = !orgSuspended && isSubscriptionActiveOrTrial(sub ?? null);
    const maxPrograms = planObj?.max_loyalty_programs ?? 1;
    const currentPrograms = programsCount ?? 0;

    const expiryIso =
      sub?.status === "ACTIVE" ? sub.current_period_ends_at : sub?.trial_ends_at ?? null;
    let daysRemaining: number | null = null;
    if (expiryIso) {
      daysRemaining = Math.ceil((new Date(expiryIso).getTime() - Date.now()) / 86400_000);
    }

    const planCode = planObj?.code ?? sub?.plan_code ?? "starter";
    const features = resolvePlanFeatureFlags({
      operational: subOperational,
      planCode,
      rawFeatureFlags:
        planObj && "feature_flags" in planObj
          ? (planObj.feature_flags as Record<string, unknown> | null)
          : null,
    });

    return {
      operational: subOperational,
      status: sub?.status ?? "UNPAID",
      planCode,
      planName: planObj?.name ?? "Starter",
      planNameAr: planObj?.name_ar ?? "الباقة الأساسية (Starter)",
      priceEgp: Number(planObj?.price_egp ?? 300),
      maxLoyaltyPrograms: maxPrograms,
      activeProgramsCount: currentPrograms,
      canCreateProgram: !orgSuspended && currentPrograms < maxPrograms,
      canPublishProgram: subOperational,
      currentPeriodEndsAt: sub?.current_period_ends_at ?? null,
      trialEndsAt: sub?.trial_ends_at ?? null,
      daysRemaining,
      organizationSuspended: orgSuspended,
      features,
    };
  },
);

export async function getMerchantEntitlements(
  auth: AuthContext & { membership: ActiveMembership },
): Promise<MerchantEntitlements> {
  return fetchMerchantEntitlementsCached(
    auth.membership.organizationId,
    auth.membership.organization.status,
  );
}
