import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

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

export async function getAuthContext(): Promise<AuthContext | null> {
  const { isConfigured } = getSupabasePublicEnv();
  if (!isConfigured) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase
      .from("profiles")
      .select("user_id, email, full_name, preferred_locale, platform_role")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("organization_memberships")
      .select(
        "id, organization_id, role, default_branch_id, status, organization:organizations(id, name, slug, category, logo_url, address, phone_e164, preferred_language, status)",
      )
      .eq("user_id", user.id)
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
      id: user.id,
      email: user.email ?? null,
    },
    profile: {
      user_id: user.id,
      email: profile?.email ?? user.email ?? null,
      full_name: profile?.full_name ?? user.user_metadata?.full_name ?? null,
      preferred_locale: profile?.preferred_locale === "ar" ? "ar" : "en",
      platform_role: profile?.platform_role === "PLATFORM_ADMIN" ? "PLATFORM_ADMIN" : "USER",
    },
    membership: activeMembership,
  };
}

export async function requireAuthenticatedUser(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login");
  }
  return ctx;
}

export async function requireMerchantOwner(): Promise<AuthContext & { membership: ActiveMembership }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.membership) {
    if (ctx.profile.platform_role === "PLATFORM_ADMIN") {
      redirect("/admin");
    }
    redirect("/apply");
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
    redirect("/apply");
  }
  return ctx as AuthContext & { membership: ActiveMembership };
}

export async function requirePlatformAdmin(): Promise<AuthContext> {
  const ctx = await requireAuthenticatedUser();
  if (ctx.profile.platform_role !== "PLATFORM_ADMIN") {
    if (ctx.membership?.role === "OWNER") {
      redirect("/merchant");
    }
    if (ctx.membership?.role === "STAFF") {
      redirect("/merchant/scanner");
    }
    redirect("/");
  }
  return ctx;
}

export function isSubscriptionActiveOrTrial(sub: {
  status: string;
  trial_ends_at?: string | null;
  current_period_ends_at?: string | null;
} | null): boolean {
  if (!sub) return false;
  const now = Date.now();
  if (sub.status === "ACTIVE") {
    if (!sub.current_period_ends_at) return true;
    return new Date(sub.current_period_ends_at).getTime() > now;
  }
  if (sub.status === "TRIAL") {
    if (!sub.trial_ends_at) return false;
    return new Date(sub.trial_ends_at).getTime() > now;
  }
  return false;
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
  currentPeriodEndsAt: string | null;
  trialEndsAt: string | null;
  daysRemaining: number | null;
  organizationSuspended: boolean;
}

export async function getMerchantEntitlements(
  auth: AuthContext & { membership: ActiveMembership },
): Promise<MerchantEntitlements> {
  const supabase = await createSupabaseServerClient();
  const orgId = auth.membership.organizationId;

  const [{ data: sub }, { count: programsCount }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(
        "status, plan_code, trial_ends_at, current_period_ends_at, plan:plans(code, name, name_ar, price_egp, max_loyalty_programs)",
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

  const orgSuspended = auth.membership.organization.status !== "ACTIVE";
  const subOperational = !orgSuspended && isSubscriptionActiveOrTrial(sub ?? null);
  const maxPrograms = planObj?.max_loyalty_programs ?? 1;
  const currentPrograms = programsCount ?? 0;

  const expiryIso =
    sub?.status === "ACTIVE" ? sub.current_period_ends_at : sub?.trial_ends_at ?? null;
  let daysRemaining: number | null = null;
  if (expiryIso) {
    daysRemaining = Math.ceil((new Date(expiryIso).getTime() - Date.now()) / 86400_000);
  }

  return {
    operational: subOperational,
    status: sub?.status ?? "PENDING_ACTIVATION",
    planCode: planObj?.code ?? sub?.plan_code ?? "starter",
    planName: planObj?.name ?? "Starter",
    planNameAr: planObj?.name_ar ?? "الباقة الأساسية (Starter)",
    priceEgp: Number(planObj?.price_egp ?? 300),
    maxLoyaltyPrograms: maxPrograms,
    activeProgramsCount: currentPrograms,
    canCreateProgram: subOperational && currentPrograms < maxPrograms,
    currentPeriodEndsAt: sub?.current_period_ends_at ?? null,
    trialEndsAt: sub?.trial_ends_at ?? null,
    daysRemaining,
    organizationSuspended: orgSuspended,
  };
}
