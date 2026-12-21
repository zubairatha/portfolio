import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  trailingSlash: true,
  images: { unoptimized: true },
  // Let Node / the Cloudflare adapter resolve the driver for its runtime.
  serverExternalPackages: ["postgres"],
  // Motion uses a Node.js runtime; existing pages may still be prerendered.
  distDir: process.env.MOTION_VERIFY === "1" ? ".next-motion-verify" : ".next",
  async redirects() {
    return [{ source: "/experience/", destination: "/work/", permanent: true }];
  },
  async headers() {
    return [{ source: "/motion/:path*", headers: [
      { key: "Cache-Control", value: "private, no-store, max-age=0" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Frame-Options", value: "DENY" },
    ] }];
  },
};

export default nextConfig;
