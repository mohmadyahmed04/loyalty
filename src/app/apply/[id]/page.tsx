import Link from "next/link";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getDictionary } from "@/lib/i18n/server";
import { getAuthContext } from "@/lib/auth/session";
import { sha256Hex, unsealCookiePayload } from "@/lib/security/tokens";
import { getApplicationCookieName } from "@/app/api/public/merchant-applications/route";
import { SiteHeader } from "@/components/layout/site-header";
import {
  ApplicationPaymentClient,
  type ApplicationStatusBundle,
} from "@/components/public/application-payment-client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function ApplicationStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ k?: string }>;
}) {
  const [{ id }, { k }, { locale }, auth, cookieStore] = await Promise.all([
    params,
    searchParams,
    getDictionary(),
    getAuthContext(),
    cookies(),
  ]);
  const isAr = locale === "ar";

  const sealed = cookieStore.get(getApplicationCookieName(id))?.value;
  const cookieData = sealed
    ? unsealCookiePayload<{ aid?: string; tok?: string }>(sealed)
    : null;

  const rawToken =
    cookieData?.aid === id && cookieData.tok ? cookieData.tok : k?.trim() || "";

  let bundle: ApplicationStatusBundle | null = null;

  if (rawToken) {
    try {
      const admin = createSupabaseAdminClient();
      const { data: appData } = await admin.rpc(
        "get_merchant_application_by_access_digest",
        {
          p_application_id: id,
          p_access_token_digest: sha256Hex(rawToken),
        },
      );
      bundle = (appData as ApplicationStatusBundle | null) ?? null;
    } catch {
      bundle = null;
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA]">
      <SiteHeader locale={locale} auth={auth} />
      <main className="flex-1">
        {!bundle ? (
          <div className="mx-auto max-w-lg px-4 py-16">
            <Card className="p-6 text-center space-y-4">
              <h1 className="text-lg font-bold text-slate-900">
                {isAr ? "تعذر فتح صفحة متابعة الطلب" : "Application Access Restricted"}
              </h1>
              <p className="text-xs text-slate-600">
                {isAr
                  ? "لا تملك صلاحية عرض هذا الطلب من هذا المتصفح، أو أن الرابط غير مكتمل."
                  : "This application tracking link requires your browser session or original tracking token."}
              </p>
              <Button asChild variant="primary">
                <Link href="/apply">{isAr ? "تقديم طلب جديد" : "Apply as Merchant"}</Link>
              </Button>
            </Card>
          </div>
        ) : (
          <ApplicationPaymentClient
            locale={locale}
            bundle={bundle}
            accessKey={rawToken}
          />
        )}
      </main>
    </div>
  );
}
