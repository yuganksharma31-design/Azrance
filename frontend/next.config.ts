import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "azrance.netlify.app" },
      { protocol: "https", hostname: "azrance.com" },
      { protocol: "https", hostname: "cdn.shopify.com" },
      { protocol: "https", hostname: "**.onrender.com" },
      { protocol: "http", hostname: "localhost" },
    ],
  },
};

export default nextConfig;
