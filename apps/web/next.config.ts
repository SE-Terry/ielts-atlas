import type { NextConfig } from "next";

// The browser only ever talks to this origin. Requests under /api are forwarded
// to the loopback NestJS backend, so cookies, Range requests and streaming
// responses stay same-origin over localhost and the tailnet alike.
const api = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3100";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@atlas/contracts"],
  async rewrites() {
    return [
      { source: "/api/v1/:path*", destination: `${api}/api/v1/:path*` },
      { source: "/api/auth/:path*", destination: `${api}/api/auth/:path*` },
      { source: "/favicon.ico", destination: "/icon.svg" },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Public over Tailscale Funnel: HTTPS only, and a policy that allows nothing but this origin.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // Next.js streams its payload with inline scripts; the theme boot script is inline too.
              `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "media-src 'self'",
              "font-src 'self'",
              "connect-src 'self'",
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
