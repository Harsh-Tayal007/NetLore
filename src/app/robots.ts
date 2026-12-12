import type { MetadataRoute } from "next";
import { canonicalUrl } from "../modules/directory/pages";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/account", "/library", "/mutuals", "/api/auth", "/api/extension"],
    },
    sitemap: canonicalUrl("/sitemap.xml").href,
  };
}
