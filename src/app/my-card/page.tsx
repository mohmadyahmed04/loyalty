import type { Metadata } from "next";
import { getRequestLocale } from "@/lib/i18n/server";
import { MyCardLauncherClient } from "@/components/public/my-card-launcher-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "بطاقاتي | My Loyalty Cards",
  robots: { index: false, follow: false },
};

export default async function MyCardPage() {
  const locale = await getRequestLocale();
  return <MyCardLauncherClient locale={locale} />;
}
