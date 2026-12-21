import type { MetadataRoute } from "next";
import { site } from "@/config/site";
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/_kitchen-sink" }, sitemap: site.url + "/sitemap.xml" };
}
