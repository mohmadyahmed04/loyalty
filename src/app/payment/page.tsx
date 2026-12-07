import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/layout/site-header";
import { Card } from "@/components/ui/card";
import { getAuthContext } from "@/lib/auth/session";
import { getRequestLocale } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function PaymentAliasPage({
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
            {isAr ? "تقديم إثبات الدفع عبر InstaPay" : "Submit InstaPay Payment"}
          </h1>
          <p className="text-sm text-slate-600">
            {isAr
              ? "ابدأ بتسجيل طلب المتجر أولاً للحصول على رابط الدفع الخاص بك، أو استخدم رابط الطلب المرسل إليك."
              : "Start by submitting a merchant application to generate your dedicated payment page, or open your existing application link."}
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/subscribe"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {isAr ? "اشترك الآن" : "Subscribe Now"}
            </Link>
            <Link
              href="/pricing"
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-zinc-50"
            >
              {isAr ? "الأسعار" : "Pricing"}
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}
