import { expect, test } from "@playwright/test";

// Optional second pass on a synthetic stack with the two scripted reviewer results.
test("existing reports are shared by practice, workbook and reader", async ({ page, baseURL }) => {
  test.skip(!process.env.LINK_CASES);
  expect(baseURL).toBe("http://127.0.0.1:3010");
  const call = async (path: string, method = "GET", data?: object) => {
    const res = await page.request.fetch("/api/v1/" + path, {
      method,
      data,
      headers: { origin: String(baseURL) },
    });
    expect(res.status(), path).toBe(200);
    return res.json();
  };
  const cases = JSON.parse(process.env.LINK_CASES || "[]");
  expect(cases).toHaveLength(2);
  const books = await call("textbooks");
  const book = books.find((b: { id: string }) => b.id === "mindset-1");
  const asset = book.resources.find((r: { pages: number[] }) => r.pages.includes(17)).id;
  const s = await call("learn/enroll", "POST", { course: "foundation", version: 1 });
  for (const ref of cases) {
    const activity = ref.skill === "writing" ? "library-email" : "library-talk";
    const { links } = await call("learn/sessions/" + s.id, "PUT", {
      activity,
      current: activity,
      practiceId: ref.practiceId,
    });
    expect(links).toContainEqual({ ...ref, activity, status: "completed" });
    const href = 'a[href="/assessments/' + ref.assessmentId + '"]';
    await page.goto("/workbook/" + s.id);
    await expect(page.locator(href)).toBeVisible();
    const data = { asset, page: 17, practiceId: ref.practiceId };
    const path = "textbooks/mindset-1/practices";
    const attached = await call(path, "PUT", data);
    expect(attached).toContainEqual({ ...ref, status: "completed" });
    expect(await call(path, "PUT", data)).toEqual(attached);
    await page.goto("/textbooks/mindset-1/reader");
    await page.getByLabel("Go to page").selectOption("17");
    await expect(page.locator(href)).toBeVisible();
    await page.locator(href).click();
    await expect(page).toHaveURL(new RegExp(ref.assessmentId + "$"));
  }
});
