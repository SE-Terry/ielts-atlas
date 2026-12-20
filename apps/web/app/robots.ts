import type { MetadataRoute } from "next";

// Permit the public entry redirect, sign-in metadata and branding only. Pages remain noindex.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/login$", "/login?", "/og-image.jpg$", "/apple-touch-icon.png$", "/icon.svg", "/favicon.ico$"],
      disallow: "/",
    },
  };
}
