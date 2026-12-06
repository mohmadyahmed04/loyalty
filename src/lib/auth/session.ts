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
    redirect("/onboarding");
  }
  if (ctx.membership.role !== "OWNER") {
    redirect("/scanner");
  }
  return ctx as AuthContext & { membership: ActiveMembership };
}

export async function requireStaffOrOwner(): Promise<AuthContext & { membership: ActiveMembership }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.membership) {
    redirect("/onboarding");
  }
  return ctx as AuthContext & { membership: ActiveMembership };
}

export async function requirePlatformAdmin(): Promise<AuthContext> {
  const ctx = await requireAuthenticatedUser();
  if (ctx.profile.platform_role !== "PLATFORM_ADMIN") {
    redirect("/dashboard");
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
