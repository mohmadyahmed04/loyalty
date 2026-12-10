import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { extractRulesFingerprint, loyaltyOfferConfigSchema } from "@/lib/loyalty/schemas";
import { recordVerifiedActivationEvent } from "@/lib/activation/server";
import { CardStudio } from "@/components/studio/card-studio";
import type { CardDesignConfig, LoyaltyOfferConfig, ProgramStatus } from "@/lib/loyalty/types";

export const dynamic = "force-dynamic";

export default async function MerchantCardEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, auth, locale] = await Promise.all([
    params,
    requireMerchantOwner(),
    getRequestLocale(),
  ]);

  const supabase = await createSupabaseServerClient();
  const { data: program } = await supabase
    .from("loyalty_programs")
    .select(
      "id, status, public_slug, active_version_id, draft_design_config, draft_offer_config, template:card_templates(slug)",
    )
    .eq("id", id)
    .eq("organization_id", auth.membership.organizationId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!program) {
    notFound();
  }

  // Record verified CARD_PREVIEW_COMPLETED milestone when owner opens Card Studio
  await recordVerifiedActivationEvent(auth.membership.organizationId, "CARD_PREVIEW_COMPLETED", {
    programId: program.id,
  });

  let activeRulesFingerprint: string | null = null;
  let activeRulesHash: string | null = null;
  if (program.active_version_id) {
    const { data: activeVer } = await supabase
      .from("program_versions")
      .select("offer_config, rules_hash")
      .eq("id", program.active_version_id)
      .eq("organization_id", auth.membership.organizationId)
      .maybeSingle();
    if (activeVer) {
      activeRulesHash = activeVer.rules_hash;
      const parsed = loyaltyOfferConfigSchema.safeParse(activeVer.offer_config);
      if (parsed.success) {
        activeRulesFingerprint = extractRulesFingerprint(parsed.data);
      }
    }
  }

  const tplRel = Array.isArray(program.template) ? program.template[0] : program.template;

  return (
    <CardStudio
      locale={locale}
      programId={program.id}
      organization={{
        id: auth.membership.organization.id,
        name: auth.membership.organization.name,
        slug: auth.membership.organization.slug,
        logoUrl: auth.membership.organization.logo_url,
      }}
      templateSlug={tplRel?.slug ?? null}
      initialStatus={program.status as ProgramStatus}
      initialPublicSlug={program.public_slug}
      activeVersionRulesHash={activeRulesHash}
      activeVersionRulesFingerprint={activeRulesFingerprint}
      initialDesign={program.draft_design_config as CardDesignConfig}
      initialOffer={program.draft_offer_config as LoyaltyOfferConfig}
    />
  );
}
