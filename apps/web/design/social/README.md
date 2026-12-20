# Social artwork

Open `card.html` to edit the wordmark, tagline, SVG flight path and layout. The original generated still life is a text-free WebP layer. It depicts a fictional study journal, without commercial pages or official seals. The type uses the existing locally hosted Manrope and Literata fonts. The Apple icon uses the existing Atlas favicon mark.

From apps/web with workspace dependencies and Playwright Chromium installed, run `node design/social/render.mjs`. It renders Flight, Folio and Ivory to the ignored reports/social folder, then exports Flight as a 1200 × 630 JPEG and the square Apple icon at 180 × 180. Only these two new public assets ship. Keep the generic preview copy in app/layout.tsx aligned with the artwork.

Validate against a local production build using `ATLAS_E2E_BASE_URL=http://127.0.0.1:3690 pnpm exec playwright test --project=smoke` with a separate local API. The proxy allows the two exact asset names while signed-out site visits continue through the sign-in redirect.
