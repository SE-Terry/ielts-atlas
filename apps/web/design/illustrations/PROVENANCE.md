# Illustration provenance

Every shipping raster in `public/illustrations/` is listed here. All are original work made for IELTS
Atlas in this repository: no stock art, no AI image generation, no publisher artwork, no traced images.

| Shipping file | Source | How it was made | Used on |
|---|---|---|---|
| `public/illustrations/passport-desk.webp` | `design/illustrations/passport-desk.svg` | Hand-written SVG, drawn flat and projected onto an isometric plane with `matrix(1 -0.45 1 0.45)`, rendered at 2× (1280×960) with headless Chromium through `@playwright/test` 1.66.0, then encoded to WebP quality 82 with ffmpeg 8.0.1 | Sign-in panel, Progress empty state |
| `public/illustrations/book-stack.webp` | `design/illustrations/book-stack.svg` | Same pipeline | Textbook shelf empty state (presentational component) |

Rebuild after editing an SVG (from `apps/web`):

```sh
cp design/illustrations/render.mjs .render.mjs
sed -i 's#new URL(`./${name}#new URL(`./design/illustrations/${name}#g' .render.mjs
node .render.mjs passport-desk book-stack && rm .render.mjs
for n in passport-desk book-stack; do
  ffmpeg -y -i design/illustrations/$n.png -c:v libwebp -quality 82 public/illustrations/$n.webp
  rm design/illustrations/$n.png
done
```

Decorative only: each is placed with `alt=""` and never carries information that is not also in text.
The illustrations show no real person, document number, brand or official IELTS mark.
