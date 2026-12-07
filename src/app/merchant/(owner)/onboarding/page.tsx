import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import type { BusinessCategory, CardDesignConfig, LoyaltyOfferConfig } from "@/lib/loyalty/types";

export const dynamic = "force-dynamic";

export default async function MerchantOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  // Strictly requires an already-provisioned merchant OWNER (payment-approved invite completed)
  const [auth, locale, params] = await Promise.all([
    requireMerchantOwner(),
    getRequestLocale(),
    searchParams,
  ]);

  const supabase = await createSupabaseServerClient();
  const [entitlements, { data: programs }] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("loyalty_programs")
      .select("id, status, draft_design_config, draft_offer_config, template:card_templates(slug)")
      .eq("organization_id", auth.membership.organizationId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  if (programs?.some((p) => p.status === "PUBLISHED") || !entitlements.operational) {
    redirect("/merchant");
  }

  const latestDraft = programs?.[0];
  let initialProgram: {
    id: string;
    templateSlug: string | null;
    design: CardDesignConfig;
    offer: LoyaltyOfferConfig;
  } | null = null;

  if (latestDraft) {
    const tplRel = Array.isArray(latestDraft.template)
      ? latestDraft.template[0]
      : latestDraft.template;
    initialProgram = {
      id: latestDraft.id,
      templateSlug: tplRel?.slug ?? null,
      design: latestDraft.draft_design_config as CardDesignConfig,
      offer: latestDraft.draft_offer_config as LoyaltyOfferConfig,
    };
  }

  return (
    <OnboardingWizard
      locale={locale}
      initialOrganization={{
        id: auth.membership.organization.id,
        name: auth.membership.organization.name,
        slug: auth.membership.organization.slug,
        category: auth.membership.organization.category as BusinessCategory,
        logoUrl: auth.membership.organization.logo_url,
      }}
      initialProgram={initialProgram}
      preselectedTemplateSlug={params.template}
    />
  );
}
