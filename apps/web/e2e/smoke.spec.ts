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
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /");
});
