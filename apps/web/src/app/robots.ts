import type { MetadataRoute } from "next";

import { SITUS } from "@/halaman/situs";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/kit"] },
    sitemap: `${SITUS}/sitemap.xml`,
  };
}
