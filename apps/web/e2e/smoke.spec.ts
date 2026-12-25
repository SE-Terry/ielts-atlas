import { expect, test } from "@playwright/test";

// Read-only checks, safe against the live deployment: never signs in, never writes.
test.use({ storageState: { cookies: [], origins: [] } });

test("signed-out visitors land on sign-in", async ({ page }) => {
  await page.goto("/history");
  await expect(page).toHaveURL(/\/login\?next=%2Fhistory/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("learner and asset routes refuse requests without a session", async ({ request }) => {
  for (const path of ["/api/v1/me", "/api/v1/practice", "/api/v1/bookmarks", "/api/v1/vocabulary/reviews/due", "/api/v1/progress/skills", "/api/v1/assets/x/content"])
    expect((await request.get(path)).status(), path).toBe(401);
});

test("sign-in from a foreign origin is refused", async ({ request }) => {
  const res = await request.post("/api/auth/sign-in/email", {
    headers: { Origin: "https://attacker.example" },
    data: { email: "nobody@atlas.invalid", password: "not-a-real-password" },
  });
  expect(res.status()).toBe(403);
});

test("security headers and crawler policy are served", async ({ request }) => {
  const res = await request.get("/login");
  const h = res.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  const policy = await (await request.get("/robots.txt")).text();
  expect(policy).toMatch(/User-Agent: facebookexternalhit\n(?:User-Agent: .+\n)+Allow: \/\nDisallow: \/api\/\n/);
  expect(policy).toMatch(/User-Agent: \*\n(?:Allow: .+\n)+Disallow: \/\n/);
});

test("no page is kept by a shared cache; hashed files are", async ({ request }) => {
  for (const path of ["/login", "/login?next=%2Fhistory", "/", "/learning", "/no-such-page"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    const cache = res.headers()["cache-control"] ?? "";
    expect(cache, path).not.toMatch(/s-maxage|immutable|max-age=[1-9]/);
    if (res.status() === 200) expect(cache, path).toMatch(/no-store/);
  }
  const html = await (await request.get("/login")).text();
  const files = [...new Set(html.match(/\/_next\/static\/[^"\\ ]+\.(?:js|css)/g))];
  expect(files.length).toBeGreaterThan(2);
  for (const file of files) {
    const res = await request.get(file);
    expect(res.status(), file).toBe(200);
    expect(res.headers()["cache-control"], file).toContain("immutable");
  }
});

test("shared links expose only generic server-rendered branding without a session", async ({ browser, baseURL }) => {
  const site = "https://ieltsatlas.vercel.app";
  const title = "IELTS Atlas — Your Passport to IELTS Success";
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, userAgent: "Twitterbot/1.0" });
  try {
    const page = await context.newPage();
    for (const path of ["/", "/assessments/private-canary"]) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      expect(new URL(page.url()).pathname).toBe("/login");
      await expect(page).toHaveTitle(title);
      const head = page.locator("head");
      await expect(head.locator('link[rel="canonical"]')).toHaveAttribute("href", `${site}/login`);
      await expect(head.locator('link[rel="icon"]')).toHaveAttribute("href", "/icon.svg") // its own address: the policy allows no other;
      await expect(head.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      const description = await head.locator('meta[name="description"]').getAttribute("content");
      expect(description).toContain("four-skill practice");
      for (const [key, value] of Object.entries({
        "og:type": "website",
        "og:site_name": "IELTS Atlas",
        "og:url": `${site}/login`,
        "og:title": title,
        "og:description": description,
        "og:image": `${site}/og-image.jpg`,
        "og:image:width": "1200",
        "og:image:height": "630",
        "og:image:type": "image/jpeg",
        "twitter:title": title,
        "twitter:description": description,
        "twitter:card": "summary_large_image",
        "twitter:image": `${site}/og-image.jpg`,
      })) {
        const attribute = key.startsWith("og:") ? "property" : "name";
        await expect(head.locator(`meta[${attribute}="${key}"]`)).toHaveAttribute("content", value ?? "");
      }
      await expect(head.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", /IELTS Atlas/);
      expect(await head.innerHTML()).not.toMatch(/private-canary|\.ts\.net|127\.0\.0\.1/);
    }
    // The address the preview gives answers by itself; a redirect here would send the crawler in a circle.
    expect((await context.request.get("/login", { maxRedirects: 0 })).status()).toBe(200);
    const image = await context.request.get("/og-image.jpg", { maxRedirects: 0 });
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/jpeg");
    await page.goto("/og-image.jpg");
    expect(await page.locator("img").evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1200, 630]);
    expect((await context.request.get("/apple-touch-icon.png", { maxRedirects: 0 })).status()).toBe(200);
    expect((await context.request.get("/og-image.jpg/private", { maxRedirects: 0 })).status()).toBe(307);
    expect((await context.request.get("/api/v1/textbooks")).status()).toBe(401);
  } finally {
    await context.close();
  }
});
