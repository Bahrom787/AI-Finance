import { expect, test } from "@playwright/test";

import { startDemo } from "./helpers";

const WIDTHS = [320, 375, 768, 1024, 1440, 1920, 2560];
const PATHS = ["/dashboard", "/transactions", "/budgets", "/calendar", "/analytics", "/settings"];

test("no horizontal overflow at required breakpoints", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await startDemo(page);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of PATHS) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} at ${width}px overflows by ${overflow}px`).toBeLessThanOrEqual(1);
    }
  }
});

test("login page fits small screens", async ({ page }) => {
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/login");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page.getByRole("button", { name: "Войти" })).toBeVisible();
  }
});
