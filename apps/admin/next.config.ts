import type { NextConfig } from "next";

// Private admin portal (Phase 6D). Never deployed to Vercel: the Vercel project builds apps/edge only.
// The browser talks to this origin; /api/admin is forwarded to the loopback admin API.
const api = process.env.ADMIN_API_INTERNAL_URL ?? "http://127.0.0.1:3663";

const config: NextConfig = {
  devIndicators: false,
  // Upload chunks are 16 MB; Next buffers request bodies whenever proxy.ts exists (default cap 10 MB).
  // Publishing a revision copies the whole question bank: about half a minute, and Next gives up after 30 s by default.
  experimental: { proxyClientMaxBodySize: "32mb", proxyTimeout: 180_000 },
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    return [{ source: "/api/admin/:path*", destination: `${api}/api/admin/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "media-src 'self'",
              "font-src 'self'",
              "connect-src 'self'",
              "frame-src 'self'",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default config;
