import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/providers";
import "./globals.css";

// The text font of every screen, asked for in the first lines of the page and not only once the stylesheet has been read.
// Accents of other languages and the stand-in until it arrives are in font-faces.css.
const text = localFont({
  src: "./fonts/manrope-latin.woff2",
  weight: "400 800",
  display: "swap",
  variable: "--font-text",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

// Every page depends on the visitor (session, redirect target) and on this build's hashed files, so
// no page HTML may be kept by a shared cache. A prerendered page would be sent with a one-year
// s-maxage, which the public front door honours. Hashed files under /_next/static stay immutable.
export const dynamic = "force-dynamic";

// Shared links always describe the site, even when a learner shares a private route.
const site = "https://ieltsatlas.vercel.app/";
// The address a preview gives must answer by itself: the home page redirects here, and a crawler sent back to it goes in a circle.
const entry = new URL("login", site).toString();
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
  alternates: { canonical: entry },
  icons: {
    icon: { url: "/icon.svg", type: "image/svg+xml", sizes: "any" },
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
  openGraph: {
    type: "website",
    siteName: "IELTS Atlas",
    title,
    description,
    url: entry,
    images: [{ ...image, type: "image/jpeg", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", title, description, images: [image] },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0c1d18" },
    { media: "(prefers-color-scheme: dark)", color: "#060e0b" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Applies the saved theme and reading size before first paint, so there is no flash.
const boot = `try{var t=localStorage.getItem("atlas-theme")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);var r=localStorage.getItem("atlas-reading-size");if(r)document.documentElement.style.setProperty("--reading-size",r)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={text.variable} suppressHydrationWarning>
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
