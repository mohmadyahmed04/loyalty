import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { buildSignedQrToken, sha256Hex } from "@/lib/security/tokens";
import { CustomerCardClient } from "@/components/public/customer-card-client";

export const dynamic = "force-dynamic";

export default async function CustomerDigitalCardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  if (!token || token.length < 16 || !getSupabasePublicEnv().isConfigured) {
    notFound();
  }

  const accessTokenDigest = sha256Hex(token);
  const admin = createSupabaseAdminClient();
  const { data } = await admin.rpc("get_customer_card_by_access_digest", {
    p_access_token_digest: accessTokenDigest,
  });

  if (!data || !data.card) {
    notFound();
  }

  const qrToken = buildSignedQrToken(data.card.card_code);
  const expectedScanDigest = sha256Hex(qrToken);

  if (expectedScanDigest !== data.card.scan_token_digest) {
    notFound();
  }

  const qrImageDataUrl = await QRCode.toDataURL(qrToken, {
    width: 440,
    margin: 2,
    color: { dark: "#0F172A", light: "#FFFFFF" },
  });

  return <CustomerCardClient cardData={data} qrImageDataUrl={qrImageDataUrl} />;
}
