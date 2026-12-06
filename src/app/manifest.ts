import type { MetadataRoute } from "next";
import { BRAND_CONFIG } from "@/config/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_CONFIG.productName,
    short_name: BRAND_CONFIG.shortName,
    description: BRAND_CONFIG.tagline,
    start_url: "/",
    display: "standalone",
    background_color: "#FAFAFA",
    theme_color: "#0F172A",
  };
}
