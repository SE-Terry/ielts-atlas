import { expect, test } from "@playwright/test";
test("previously saved question while bookmarks load slowly",async ({page})=>{
  await page.goto("/writing");
  const row=page.locator("main li").first();
  const save=row.getByRole("button",{name:/Save this question|Remove this question/});
  await expect(save).toBeEnabled();
  if(await save.getAttribute("aria-pressed")!=="true") await save.click();
  await expect(save).toBeEnabled();
  await expect(save).toHaveAttribute("aria-pressed","true");
  await page.route("**/api/v1/bookmarks?*",async route=>{
    await new Promise(resolve=>setTimeout(resolve,1300));
    await route.continue();
  });
  await page.reload();
  if(await save.getAttribute("aria-pressed")==="true") await save.click();
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed","true");
});
