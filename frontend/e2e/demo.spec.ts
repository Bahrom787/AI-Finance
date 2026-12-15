import { expect, test } from "@playwright/test";

import { startDemo, trackConsoleErrors } from "./helpers";

const PAGES: [string, RegExp][] = [
  ["/dashboard", /Всего на счетах/],
  ["/transactions", /Операции/],
  ["/wallets", /Кошельки/],
  ["/budgets", /Бюджеты/],
  ["/goals", /Финансовые цели/],
  ["/calendar", /Календарь платежей/],
  ["/subscriptions", /Подписки и регулярные операции/],
  ["/analytics", /Аналитика/],
  ["/assistant", /ИИ-аналитик/],
  ["/reports", /Отчёты и экспорт/],
  ["/import", /Импорт банковской выписки/],
  ["/categories", /Категории/],
  ["/settings", /Настройки/],
];

test("demo account: every screen renders without console errors", async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await startDemo(page);
  await expect(page.locator("article").filter({ hasText: "Visa USD" }).first()).toBeVisible();
  for (const [path, heading] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).or(page.getByText(heading)).first()).toBeVisible();
    await expect(page.getByText(/Не удалось загрузить данные/)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("command menu navigates and AI shows a clear not-configured state", async ({ page }) => {
  await startDemo(page);
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Куда перейти или что сделать?").fill("ИИ");
  await page.getByRole("option", { name: /ИИ-аналитик/ }).click();
  await page.waitForURL("**/assistant");
  // In CI OPENROUTER_API_KEY is not set: the UI must say so instead of faking an answer.
  const status = await page.request.get("/api/ai/status");
  if (!(await status.json()).enabled) {
    await expect(page.getByText("ИИ-функции не подключены")).toBeVisible();
  }
});

test("calendar lets you mark a manual subscription as paid", async ({ page }) => {
  await startDemo(page);
  await page.goto("/calendar");
  const paid = page.getByRole("button", { name: "Оплачено" }).first();
  if (await paid.count()) {
    await paid.click();
    await expect(page.getByText("Платёж отмечен как оплаченный")).toBeVisible();
  }
});
