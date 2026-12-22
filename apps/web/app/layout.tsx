import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";

// Every page depends on the visitor (session, redirect target) and on this build's hashed files, so
// no page HTML may be kept by a shared cache. A prerendered page would be sent with a one-year
// s-maxage, which the public front door honours. Hashed files under /_next/static stay immutable.
export const dynamic = "force-dynamic";

// Shared links always describe the site, even when a learner shares a private route.
const site = "https://ieltsatlas.vercel.app/";
const title = "IELTS Atlas — Your Passport to IELTS Success";
const description =
  "A personal IELTS learning space for structured study, four-skill practice, AI-powered feedback and continuous progress.";
const image = {
  url: new URL("og-image.jpg", site),
  alt: "IELTS Atlas — Your passport to IELTS success. A green study passport with a gold globe and open book.",
};

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: title, template: "%s · IELTS Atlas" },
  description,
  alternates: { canonical: site },
  icons: {
    icon: { url: new URL("icon.svg", site), type: "image/svg+xml", sizes: "any" },
    apple: { url: new URL("apple-touch-icon.png", site), sizes: "180x180", type: "image/png" },
  },
  openGraph: {
    type: "website",
    siteName: "IELTS Atlas",
    title,
    description,
    url: site,
    images: [{ ...image, type: "image/jpeg", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", title, description, images: [image] },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#143c37" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1715" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Applies the saved theme and reading size before first paint, so there is no flash.
const boot = `try{var t=localStorage.getItem("atlas-theme")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);var r=localStorage.getItem("atlas-reading-size");if(r)document.documentElement.style.setProperty("--reading-size",r)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static theme bootstrap */}
        <script dangerouslySetInnerHTML={{ __html: boot }} />
      </head>
      <body className="bg-paper text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
