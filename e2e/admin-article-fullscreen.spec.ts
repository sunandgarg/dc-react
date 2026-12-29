import { expect, test, type Locator } from "@playwright/test";

async function expectViewportFit(panel: Locator) {
  const largestGap = await panel.evaluate(async element => {
    let gap = 0;
    for (let frame = 0; frame < 12; frame++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const { top, right, bottom, left } = element.getBoundingClientRect();
      gap = Math.max(gap, Math.abs(top), Math.abs(left), Math.abs(innerWidth - right), Math.abs(innerHeight - bottom));
    }
    return gap;
  });
  expect(largestGap).toBeLessThanOrEqual(1);
}

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  test.skip(!["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname), "Uses local article editor fixtures");
  await page.addInitScript(origin => {
    if (location.origin === origin) localStorage.setItem("dc-auth-session", JSON.stringify({
      user: { id: "fullscreen-test-editor" }, access_token: "local-test", refresh_token: "local-test",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    }));
  }, origin);
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/v1/") || url.pathname.startsWith("/auth/")) {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, HEAD, OPTIONS", "access-control-expose-headers": "content-range", "content-range": "*/0" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname === "/v1/functions/article-translation-queue") {
        return route.fulfill({ headers, json: { engine_status: "not_connected", slots: [] } });
      }
      return route.fulfill({ headers, json: url.pathname === "/v1/rest/user_roles" ? [{ role: "admin" }] : [] });
    }
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto("/admin/articles");
});

test("full-screen article form stays edge to edge while typing, scrolling and resizing", async ({ page }) => {
  await page.getByRole("button", { name: "Add Article", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add Article", exact: true });
  const form = dialog.getByRole("region", { name: "Article form" });
  const title = dialog.getByRole("textbox", { name: "Title *", exact: true });
  const heading = dialog.getByRole("heading", { name: "Add Article" });
  const save = dialog.getByRole("button", { name: "Save Draft", exact: true });
  const compact = await dialog.boundingBox();
  await dialog.getByRole("button", { name: "Open full screen", exact: true }).click();
  await expectViewportFit(dialog);
  const fieldMargins = await form.evaluate(element => {
    const formBounds = element.getBoundingClientRect();
    const fields = element.firstElementChild!.getBoundingClientRect();
    return Math.max(fields.left - formBounds.left, formBounds.right - fields.right);
  });
  expect(fieldMargins).toBeLessThan(40);
  await title.fill("Viewport test");
  await Promise.all([title.pressSequentially(" draft", { delay: 15 }), expectViewportFit(dialog)]);
  await expect(title).toBeFocused();
  const headerBox = await heading.boundingBox();
  const saveBox = await save.boundingBox();
  const formBox = await form.boundingBox();
  const pageScroll = await page.evaluate(() => window.scrollY);
  await page.mouse.move(formBox!.x + 8, formBox!.y + 30);
  await page.mouse.wheel(0, 420);
  await expect.poll(() => form.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expectViewportFit(dialog);
  expect(await heading.boundingBox()).toEqual(headerBox);
  expect(await save.boundingBox()).toEqual(saveBox);
  expect(await dialog.evaluate(el => el.scrollTop)).toBe(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
  await page.setViewportSize({ width: 390, height: 744 });
  await expectViewportFit(dialog);
  await page.setViewportSize({ width: 1440, height: 800 });
  await dialog.getByRole("button", { name: "Exit full screen", exact: true }).click();
  expect(await dialog.boundingBox()).toEqual(compact);
  await expect(title).toHaveValue("Viewport test draft");
});

test("nested writing canvases fill the viewport and return to the same draft", async ({ page }) => {
  await page.getByRole("button", { name: "Add Article", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add Article", exact: true });
  for (const label of ["Description *", "Article Content"]) {
    if (label === "Article Content") {
      await page.setViewportSize({ width: 390, height: 744 });
      await dialog.getByRole("button", { name: "Open full screen", exact: true }).click();
    }
    const canvas = dialog.getByText(label, { exact: true }).locator("..");
    await canvas.getByTitle("Fullscreen", { exact: true }).click();
    await expectViewportFit(canvas);
    const text = canvas.locator('[contenteditable="true"]');
    const bounds = (await canvas.boundingBox())!;
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height - 50);
    await expect(text).toBeFocused();
    await page.keyboard.type("An unsaved paragraph");
    await canvas.getByTitle("Preview as it appears on the site").press("Enter");
    const returnToWriting = canvas.getByTitle("Back to editor");
    await expect(returnToWriting).toBeFocused();
    await returnToWriting.press("Enter");
    await expectViewportFit(canvas);
    await text.press("Escape");
    await expect(canvas.getByTitle("Fullscreen", { exact: true })).toBeVisible();
    await expect(text).toHaveText("An unsaved paragraph");
  }
});

test("returning from a long full-screen article keeps the edited paragraph in view", async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem("admin.articles.editing.v2.dekhocampus", JSON.stringify({
      id: "local-editor-test", title: "Writing area test", slug: "writing-area-test", status: "Draft",
      content: Array.from({ length: 140 }, (_, i) => `<p>Paragraph ${i + 1} of the test article.</p>`).join(""),
      faqs: [], entity_links: [],
    }));
  });
  await page.reload();
  const dialog = page.getByRole("dialog", { name: "Edit Article", exact: true });
  const form = dialog.getByRole("region", { name: "Article form" });
  const canvas = dialog.getByText("Article Content", { exact: true }).locator("..");
  await canvas.getByTitle("Fullscreen", { exact: true }).click();
  const text = canvas.locator('[contenteditable="true"]');
  const paragraph = text.locator("p").nth(69);
  await paragraph.click();
  await page.keyboard.type("Edited here");
  await expect(paragraph).toContainText("Edited here");
  await page.keyboard.press("Escape");
  await expect(text).toBeFocused();
  const bounds = (await form.boundingBox())!;
  await expect.poll(async () => {
    const p = (await paragraph.boundingBox())!;
    return p.y >= bounds.y - 1 && p.y + p.height <= bounds.y + bounds.height + 1;
  }).toBe(true);
  await page.keyboard.type(" again");
  await expect(paragraph).toContainText("Edited here again");
});
