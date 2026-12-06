import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { JoinEnrollmentClient } from "@/components/public/join-enrollment-client";
import type { CardDesignConfig } from "@/lib/loyalty/types";

export const dynamic = "force-dynamic";

export default async function PublicJoinPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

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

  return (
    <JoinEnrollmentClient
      slug={data.slug}
      enrollmentOpen={Boolean(data.enrollment_open)}
      programStatus={data.program_status}
      organization={data.organization}
      version={data.version as {
        program_name: string;
        offer_title: string;
        reward_title: string;
        reward_description: string;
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
