import { requireMerchantOwner } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { NewCardClient } from "@/components/dashboard/new-card-client";
import type { BusinessCategory } from "@/lib/loyalty/types";

export const dynamic = "force-dynamic";

export default async function DashboardNewCardPage() {
  const [auth, locale] = await Promise.all([requireMerchantOwner(), getRequestLocale()]);

  return (
    <NewCardClient
      locale={locale}
      defaultCategory={auth.membership.organization.category as BusinessCategory}
    />
  );
}
