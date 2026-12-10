import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { sha256Hex } from "@/lib/security/tokens";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const fallbackManifest = {
    id: "/card/recover",
    name: "Recall Loyalty Card",
    short_name: "My Card",
    start_url: "/card/recover",
    scope: "/card/",
    display: "standalone",
    background_color: "#F8F9FB",
    theme_color: "#123E5C",
    icons: [
      { src: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      { src: "/brand/recall-logo.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
    ],
  };

  if (!token || token.length < 16 || !getSupabasePublicEnv().isConfigured) {
    return NextResponse.json(fallbackManifest, {
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "no-store, private",
      },
    });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data } = await admin.rpc("get_customer_card_by_access_digest", {
      p_access_token_digest: sha256Hex(token),
    });

    if (!data || !data.card || !data.organization) {
      return NextResponse.json(fallbackManifest, {
        headers: {
          "Content-Type": "application/manifest+json; charset=utf-8",
          "Cache-Control": "no-store, private",
        },
      });
    }

    const orgName = String(data.organization.name || "Recall Card").trim();
    const progName = String(data.version?.program_name || "Loyalty Card").trim();
    const design = (data.version?.design_config || {}) as {
      backgroundColor?: string;
      accentColor?: string;
      logoUrl?: string | null;
    };
    const logoUrl =
      typeof design.logoUrl === "string" && design.logoUrl.startsWith("/")
        ? design.logoUrl
        : typeof data.organization.logo_url === "string" && data.organization.logo_url.startsWith("/")
          ? data.organization.logo_url
          : null;

    const encodedToken = encodeURIComponent(token);
    const cardPath = `/card/${encodedToken}`;

    const icons: Array<{ src: string; sizes: string; type: string; purpose?: string }> = [];
    if (logoUrl) {
      icons.push({ src: logoUrl, sizes: "512x512", type: "image/png", purpose: "any" });
    }
    icons.push(
      { src: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      { src: "/brand/recall-logo.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
    );

    const manifest = {
      id: `/card/org/${data.organization.id}`,
      name: `${orgName} — ${progName}`,
      short_name: orgName.slice(0, 14),
      description: `${orgName} Digital Loyalty Card`,
      start_url: cardPath,
      scope: cardPath,
      display: "standalone",
      background_color: design.backgroundColor || "#F8F9FB",
      theme_color: design.accentColor || "#123E5C",
      icons,
    };

    return NextResponse.json(manifest, {
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "no-store, private",
      },
    });
  } catch {
    return NextResponse.json(fallbackManifest, {
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "no-store, private",
      },
    });
  }
}
