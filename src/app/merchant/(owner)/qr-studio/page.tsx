import Link from "next/link";
import { Plus, QrCode } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMerchantEntitlements, requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { getAppBaseUrl } from "@/lib/supabase/env";
import type { BusinessCategory, CardDesignConfig, LoyaltyOfferConfig, ProgramStatus } from "@/lib/loyalty/types";
import { SmartQrStudio } from "@/components/studio/smart-qr-studio";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function MerchantQrStudioPage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);
  const isAr = locale === "ar";
  const supabase = await createSupabaseServerClient();

  const [entitlements, { data: programs }] = await Promise.all([
    getMerchantEntitlements(auth),
    supabase
      .from("loyalty_programs")
      .select("id, name, status, public_slug, draft_design_config, draft_offer_config")
      .eq("organization_id", auth.membership.organizationId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(1),
  ]);

  const program = programs?.[0];

  if (!program) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#123E5C]/10 text-[#123E5C]">
          <QrCode className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-[#142431]">
          {isAr ? "أنشئ برنامج الولاء أولاً" : "Create Your Loyalty Program First"}
        </h1>
        <p className="text-xs text-[#8196A5]">
          {isAr
            ? "بمجرد إنشاء مسودة برنامج الولاء، سيجهز Smart QR Studio تصميمات مخصصة بهوية محلك فوراً."
            : "Once you create your loyalty program, Smart QR Studio will automatically generate branded posters for your shop."}
        </p>
        <Button asChild variant="primary">
          <Link href="/merchant/cards/new">
            <Plus className="h-4 w-4" />
            <span>{isAr ? "إنشاء برنامج الولاء" : "Create Loyalty Program"}</span>
          </Link>
        </Button>
      </Card>
    );
  }

  return (
    <SmartQrStudio
      locale={locale}
      appBaseUrl={getAppBaseUrl()}
      organization={{
        id: auth.membership.organization.id,
        name: auth.membership.organization.name,
        category: auth.membership.organization.category as BusinessCategory,
        logoUrl: auth.membership.organization.logo_url,
      }}
      program={{
        id: program.id,
        name: program.name,
        status: program.status as ProgramStatus,
        publicSlug: program.public_slug,
        design: program.draft_design_config as CardDesignConfig,
        offer: program.draft_offer_config as LoyaltyOfferConfig,
      }}
      subscriptionOperational={entitlements.operational}
    />
  );
}
