import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["react-map-gl", "maplibre-gl"],
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    "/*": ["./data/processed/**/*"],
  },
};

export default nextConfig;
