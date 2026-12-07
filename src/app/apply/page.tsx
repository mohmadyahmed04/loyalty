import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAuthContext } from "@/lib/auth/session";
import { getDictionary } from "@/lib/i18n/server";
import { BRAND_CONFIG } from "@/config/brand";
import { SiteHeader } from "@/components/layout/site-header";
import {
  MerchantApplyClient,
  type PublicPlanOption,
} from "@/components/public/merchant-apply-client";

export const dynamic = "force-dynamic";

export default async function ApplyPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const [{ locale }, auth, params] = await Promise.all([
    getDictionary(),
    getAuthContext(),
    searchParams,
  ]);

  let plans: PublicPlanOption[] = [];
  try {
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("plans")
      .select(
        "id, code, name, name_ar, price_egp, currency, billing_period_months, max_loyalty_programs, features, features_ar",
      )
      .eq("is_active", true)
      .eq("is_public", true)
      .order("sort_order", { ascending: true });
    if (data && data.length > 0) {
      plans = data.map((p) => ({
        ...p,
        price_egp: Number(p.price_egp),
        features: Array.isArray(p.features) ? (p.features as string[]) : [],
        features_ar: Array.isArray(p.features_ar) ? (p.features_ar as string[]) : [],
      }));
    }
  } catch {
    // Fallback strictly to display defaults if DB unavailable at build time
  }

  if (plans.length === 0) {
    plans = BRAND_CONFIG.plans.map((p) => ({
      id: p.code,
      code: p.code,
      name: p.name,
      name_ar: p.nameAr,
      price_egp: p.priceEgp,
      currency: "EGP",
      billing_period_months: p.billingPeriodMonths,
      max_loyalty_programs: p.maxLoyaltyPrograms,
      features: [...p.features],
      features_ar: [...p.featuresAr],
    }));
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]">
      <SiteHeader locale={locale} auth={auth} />
      <main className="flex-1">
        <MerchantApplyClient
          locale={locale}
          plans={plans}
          initialPlanCode={params.plan}
        />
      </main>
    </div>
  );
}
