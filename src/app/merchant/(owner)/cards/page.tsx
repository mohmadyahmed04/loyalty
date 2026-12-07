import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { getAppBaseUrl } from "@/lib/supabase/env";
import { MyCardsClient } from "@/components/dashboard/my-cards-client";
import type { CardDesignConfig, LoyaltyOfferConfig, ProgramStatus } from "@/lib/loyalty/types";

export const dynamic = "force-dynamic";

export default async function MerchantCardsPage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const supabase = await createSupabaseServerClient();

  const [entitlements, { data: programs }] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("loyalty_programs")
      .select("id, name, status, public_slug, draft_design_config, draft_offer_config, updated_at")
      .eq("organization_id", auth.membership.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
  ]);

  return (
    <MyCardsClient
      locale={locale}
      appBaseUrl={getAppBaseUrl()}
      canCreateProgram={entitlements.canCreateProgram}
      maxLoyaltyPrograms={entitlements.maxLoyaltyPrograms}
      activeProgramsCount={entitlements.activeProgramsCount}
      subscriptionOperational={entitlements.operational}
      programs={
        (programs || []) as Array<{
          id: string;
          name: string;
          status: ProgramStatus;
          public_slug: string | null;
          draft_design_config: CardDesignConfig;
          draft_offer_config: LoyaltyOfferConfig;
          updated_at: string;
        }>
      }
    />
  );
}
