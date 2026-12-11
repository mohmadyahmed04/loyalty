import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ShieldAlert } from "lucide-react";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import {
  buildCardRealtimeTopic,
  buildSignedQrToken,
  sha256Hex,
} from "@/lib/security/tokens";
import { CustomerCardClient } from "@/components/public/customer-card-client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

const fetchCustomerCardByTokenCached = cache(async (token: string) => {
  const admin = createSupabaseAdminClient();
  const { data } = await admin.rpc("get_customer_card_by_access_digest", {
    p_access_token_digest: sha256Hex(token),
  });
  return data;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  if (!token || token.length < 16 || !getSupabasePublicEnv().isConfigured) {
    return {
      title: "استرجاع بطاقة الولاء | Recall",
      manifest: "/api/public/card-manifest/invalid",
      robots: { index: false, follow: false },
    };
  }

  const data = await fetchCustomerCardByTokenCached(token);

  if (!data || !data.organization) {
    return {
      title: "استرجاع بطاقة الولاء | Recall",
      manifest: "/api/public/card-manifest/invalid",
      robots: { index: false, follow: false },
    };
  }

  const orgName = String(data.organization.name || "Recall Card");
  const progName = String(data.version?.program_name || "Loyalty Card");
  const design = (data.version?.design_config || {}) as { logoUrl?: string | null };
  const logoUrl =
    typeof design.logoUrl === "string" && design.logoUrl.startsWith("/")
      ? design.logoUrl
      : typeof data.organization.logo_url === "string" && data.organization.logo_url.startsWith("/")
        ? data.organization.logo_url
        : "/brand/apple-touch-icon.png";

  return {
    title: `${orgName} — ${progName}`,
    applicationName: orgName,
    manifest: `/api/public/card-manifest/${encodeURIComponent(token)}`,
    appleWebApp: {
      capable: true,
      title: orgName.slice(0, 20),
      statusBarStyle: "default",
    },
    icons: {
      icon: logoUrl,
      apple: logoUrl,
    },
    robots: { index: false, follow: false },
  };
}

function InvalidCardLinkView() {
  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#FAFAFA] px-4 py-12 flex items-center justify-center"
    >
      <Card className="w-full max-w-md p-6 sm:p-8 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">
          رابط البطاقة مش شغال أو تم تجديده
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed">
          ممكن يكون الرابط ناقص، أو تم إلغاء الرابط القديم وإصدار رابط جديد لحماية بطاقتك.
          تقدر تسترجع بطاقتك بالرمز السري (PIN) أو تعرض بطاقاتك المحفوظة، أو تطلب من الكاشير
          في المكان استرجاع الرابط.
        </p>
        <div className="pt-2 space-y-2">
          <Button asChild variant="primary" className="w-full">
            <Link href="/card/recover">استرجاع بطاقتي بالرمز السري</Link>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <Link href="/my-card">عرض بطاقاتي المحفوظة</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}

export default async function CustomerDigitalCardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  if (!token || token.length < 16 || !getSupabasePublicEnv().isConfigured) {
    return <InvalidCardLinkView />;
  }

  const data = await fetchCustomerCardByTokenCached(token);

  if (!data || !data.card) {
    return <InvalidCardLinkView />;
  }

  const qrToken = buildSignedQrToken(data.card.card_code);
  const expectedScanDigest = sha256Hex(qrToken);

  if (expectedScanDigest !== data.card.scan_token_digest) {
    return <InvalidCardLinkView />;
  }

  const qrImageDataUrl = await QRCode.toDataURL(qrToken, {
    width: 440,
    margin: 2,
    color: { dark: "#0F172A", light: "#FFFFFF" },
  });

  const realtimeTopic = buildCardRealtimeTopic(String(data.card.id));

  return (
    <CustomerCardClient
      initialCardData={data}
      qrImageDataUrl={qrImageDataUrl}
      accessToken={token}
      realtimeTopic={realtimeTopic}
    />
  );
}
