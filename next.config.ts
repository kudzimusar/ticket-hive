import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  /* the platform's preview + deployment domains proxy /_next/* assets from
   * this dev server — allow them explicitly (Next >= 15.2 dev-mode guard;
   * without this, preview/deploy surfaces can fail to load client assets,
   * which surfaced as the "problem deploying the code" placeholder on the
   * k1ew79u8pww1-d.space-z.ai deployment, 2026-11-23) */
  allowedDevOrigins: ["*.space-z.ai", "space-z.ai", "localhost", "127.0.0.1"],
};

export default nextConfig;
