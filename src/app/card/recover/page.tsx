import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { getRequestLocale } from "@/lib/i18n/server";
import { CardRecoveryClient } from "@/components/public/card-recovery-client";

export const dynamic = "force-dynamic";

export default async function CardRecoverPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const [params, locale] = await Promise.all([searchParams, getRequestLocale()]);
  const initialSlug = (params.slug || "").trim();

  let programs: Array<{ slug: string; name: string; businessName: string }> = [];
  if (getSupabasePublicEnv().isConfigured) {
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("loyalty_programs")
      .select("public_slug, name, organization:organizations(name)")
      .eq("status", "PUBLISHED")
      .order("created_at", { ascending: false })
      .limit(50);

    programs = (data || []).map((p) => {
      const org = Array.isArray(p.organization) ? p.organization[0] : p.organization;
      return {
        slug: p.public_slug,
        name: p.name,
        businessName: org?.name || p.public_slug,
      };
    });
  }

  return (
    <div className="min-h-screen bg-[#f8f9fb] px-4 py-12" dir={locale === "ar" ? "rtl" : "ltr"}>
      <div className="mx-auto max-w-md">
        <CardRecoveryClient locale={locale} initialSlug={initialSlug} programs={programs} />
      </div>
    </div>
  );
}
