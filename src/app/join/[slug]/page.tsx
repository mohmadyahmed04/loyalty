import { notFound, redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { getAuthorizedCardPathForProgram } from "@/lib/security/customer-session";
import { JoinEnrollmentClient } from "@/components/public/join-enrollment-client";
import type { CardDesignConfig } from "@/lib/loyalty/types";

export const dynamic = "force-dynamic";

export default async function PublicJoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);

  if (!getSupabasePublicEnv().isConfigured) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin.rpc("get_public_join_program", {
    p_slug: slug,
  });

  if (!data || !data.version || !data.organization) {
    notFound();
  }

  // Returning customer with an active verified browser session goes straight to their permanent card
  if (data.program_id) {
    const existingCardPath = await getAuthorizedCardPathForProgram(String(data.program_id));
    if (existingCardPath) {
      redirect(existingCardPath);
    }
  }

  return (
    <JoinEnrollmentClient
      slug={data.slug}
      enrollmentOpen={Boolean(data.enrollment_open)}
      programStatus={data.program_status}
      initialMode={query.mode === "recover" ? "recover" : "enroll"}
      organization={data.organization as {
        name: string;
        category?: string;
        logo_url: string | null;
        address: string | null;
        phone_e164: string | null;
        preferred_language: "en" | "ar";
      }}
      version={data.version as {
        program_name: string;
        offer_title: string;
        reward_title: string;
        reward_description: string;
        program_type?: "VISITS" | "POINTS";
        points_earning_mode?: "PER_PURCHASE" | "FIXED_PER_VISIT";
        points_per_unit?: number;
        egp_per_point?: number;
        required_stamps: number;
        stamps_per_visit: number;
        minimum_purchase_amount: number | null;
        terms_and_conditions: string;
        welcome_stamp: boolean;
        design_config: CardDesignConfig;
      }}
    />
  );
}
