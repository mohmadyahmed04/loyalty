import type { MetadataRoute } from "next";
import { BRAND_CONFIG } from "@/config/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_CONFIG.productName,
    short_name: BRAND_CONFIG.shortName,
    description: BRAND_CONFIG.descriptionAr,
    start_url: "/",
    display: "standalone",
    background_color: "#F8F9FB",
    theme_color: "#123E5C",
    icons: [
      {
        src: "/brand/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
      {
        src: "/brand/recall-logo.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
