import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  trailingSlash: true,
  images: { unoptimized: true },
  // Motion uses a Node.js runtime; existing pages may still be prerendered.
  distDir: ".next",
};

export default nextConfig;
