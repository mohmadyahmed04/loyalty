import type { MetadataRoute } from "next";
import { getAppBaseUrl } from "@/lib/supabase/env";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getAppBaseUrl().replace(/\/+$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/demo", "/pricing", "/templates", "/privacy", "/terms"],
        disallow: [
          "/merchant/",
          "/admin/",
          "/card/",
          "/join/",
          "/apply/",
          "/merchant-invite/",
          "/api/",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
