import type { MetadataRoute } from "next";

// Apps that fetch a page only to show a preview of a link someone shared. Without a session every page leads
// them to the sign-in page, so all they can read is the generic description of the site.
const PREVIEW = [
  "facebookexternalhit", // Facebook, Messenger, Instagram
  "Facebot",
  "Twitterbot",
  "LinkedInBot",
  "Slackbot",
  "Slackbot-LinkExpanding",
  "Discordbot",
  "TelegramBot",
  "WhatsApp",
  "SkypeUriPreview", // Teams
];

// Every other bot: the public entry redirect, sign-in metadata and branding only. Pages remain noindex.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: PREVIEW, allow: "/", disallow: "/api/" },
      {
        userAgent: "*",
        allow: ["/$", "/login$", "/login?", "/og-image.jpg$", "/apple-touch-icon.png$", "/icon.svg", "/favicon.ico$"],
        disallow: "/",
      },
    ],
  };
}
