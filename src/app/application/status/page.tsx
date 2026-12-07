import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/layout/site-header";
import { Card } from "@/components/ui/card";
import { getAuthContext } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function ApplicationStatusAliasPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; applicationId?: string; k?: string }>;
}) {
  const params = await searchParams;
  const appId = params.applicationId || params.id;
  if (appId) {
    const kParam = params.k ? `?k=${encodeURIComponent(params.k)}` : "";
    redirect(`/apply/${encodeURIComponent(appId)}${kParam}`);
  }

  const [locale, auth] = await Promise.all([getRequestLocale(), getAuthContext()]);
  const isAr = locale === "ar";

  return (
    <div className="min-h-screen bg-[#f8f9fb]">
      <SiteHeader locale={locale} auth={auth} />
      <main className="mx-auto max-w-xl px-4 py-16">
        <Card className="p-6 space-y-4 text-center">
          <h1 className="text-xl font-bold text-slate-900">
            {isAr ? "متابعة حالة طلب الاشتراك" : "Subscription Application Status"}
          </h1>
          <p className="text-sm text-slate-600">
            {isAr
              ? "افتح رابط التقديم الخاص بك لمتابعة حالة مراجعة الدفع أو رفع إيصال جديد."
              : "Open your dedicated application URL (with your private access key) to check payment review status."}
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/subscribe"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {isAr ? "تقديم طلب جديد" : "New Application"}
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}
