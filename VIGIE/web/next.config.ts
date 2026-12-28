import type { NextConfig } from "next";
import { REDIRECTIONS } from "./src/config/themes";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Image Docker : NEXT_OUTPUT=standalone (voir web/Dockerfile)
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    optimizePackageImports: ["framer-motion", "@react-three/drei", "echarts"],
  },
  // Anciennes adresses (/explorer/…, /predire/…) → pages de thème : voir src/config/themes.ts
  async redirects() {
    return REDIRECTIONS;
  },
  async headers() {
    return [
      {
        // Les JSON générés par pipelines/ changent rarement : cache court, revalidation en arrière-plan
        source: "/data/:chemin*",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" }],
      },
      {
        source: "/fonts/:chemin*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
