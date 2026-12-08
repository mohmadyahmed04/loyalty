import type { MetadataRoute } from "next";
import { getAppBaseUrl } from "@/lib/supabase/env";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getAppBaseUrl().replace(/\/+$/, "");
  const routes = ["", "/demo", "/pricing", "/templates", "/privacy", "/terms"];
  return routes.map((route) => ({
    url: `${baseUrl}${route || "/"}`,
    changeFrequency: "weekly",
    priority: route === "" ? 1.0 : 0.7,
  }));
}
