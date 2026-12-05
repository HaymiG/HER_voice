import type { NextConfig } from "next";

// Survivor safety: no caching of pages, no referrer leaks, no embedding in other sites.
const securityHeaders = [
  { key: "Cache-Control", value: "no-store" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/((?!_next/static|_next/image|images/).*)", headers: securityHeaders }];
  },
};

export default nextConfig;
