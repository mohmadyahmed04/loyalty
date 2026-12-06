import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import type { BusinessCategory, CardDesignConfig, LoyaltyOfferConfig } from "@/lib/loyalty/types";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  const [auth, locale, params] = await Promise.all([
    requireAuthenticatedUser(),
    getRequestLocale(),
    searchParams,
  ]);

  if (auth.membership?.role === "STAFF") {
    redirect("/scanner");
  }

  let initialOrganization: {
    id: string;
    name: string;
    slug: string;
    category: BusinessCategory;
    logoUrl: string | null;
  } | null = null;

  let initialProgram: {
    id: string;
    templateSlug: string | null;
    design: CardDesignConfig;
    offer: LoyaltyOfferConfig;
  } | null = null;

  if (auth.membership) {
    initialOrganization = {
      id: auth.membership.organization.id,
      name: auth.membership.organization.name,
      slug: auth.membership.organization.slug,
      category: auth.membership.organization.category as BusinessCategory,
      logoUrl: auth.membership.organization.logo_url,
    };

    const supabase = await createSupabaseServerClient();
    const { data: programs } = await supabase
      .from("loyalty_programs")
      .select("id, status, draft_design_config, draft_offer_config, template:card_templates(slug)")
      .eq("organization_id", auth.membership.organizationId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(5);

    // If merchant already has a published card, redirect straight to dashboard
    if (programs?.some((p) => p.status === "PUBLISHED")) {
      redirect("/dashboard");
    }

    const latestDraft = programs?.[0];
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
  }

  return (
    <OnboardingWizard
      locale={locale}
      initialOrganization={initialOrganization}
      initialProgram={initialProgram}
      preselectedTemplateSlug={params.template}
    />
  );
}
