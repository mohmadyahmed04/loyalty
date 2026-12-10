import { requirePlatformAdmin } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";
import { getCustomerSuccessCommandCenterData } from "@/lib/retention/cs-server";
import { CustomerSuccessClient } from "@/components/admin/customer-success-client";

export const dynamic = "force-dynamic";

export default async function AdminCustomerSuccessPage() {
  const [auth, locale] = await Promise.all([requirePlatformAdmin(), getRequestLocale()]);
  const data = await getCustomerSuccessCommandCenterData(auth.user.id);

  return (
    <CustomerSuccessClient
      locale={locale}
      evaluatedAt={data.evaluatedAt}
      overview={data.overview}
      capacity={data.capacity}
      profiles={data.profiles}
      actionQueue={data.actionQueue}
      interactions={data.interactions}
    />
  );
}
