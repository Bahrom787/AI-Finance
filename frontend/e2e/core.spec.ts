import { expect, test } from "@playwright/test";

import { createWallet, registerUser, trackConsoleErrors } from "./helpers";

test("unauthenticated visitors are redirected to login", async ({ page }) => {
  await page.goto("/transactions");
  await expect(page).toHaveURL(/\/login\?next=%2Ftransactions/);
});

test("register → wallet → add expense → validation → logout", async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await registerUser(page);
  await createWallet(page, "Uzcard E2E");

  // Validation: empty amount is rejected client-side.
  await page.getByRole("button", { name: "Добавить операцию" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Добавить" }).click();
  await expect(dialog.getByText(/Сумма: обязательное поле/)).toBeVisible();

  await dialog.getByLabel("Сумма").fill("150 000");
  await dialog.getByLabel("Категория").selectOption({ label: "Продукты" });
  await dialog.getByLabel("Описание").fill("Korzinka E2E");
  await dialog.getByRole("button", { name: "Добавить" }).click();
  await expect(page.getByText("Операция добавлена")).toBeVisible();

  await page.goto("/transactions");
  await expect(page.getByRole("button", { name: "Korzinka E2E" })).toBeVisible();
  await page.goto("/wallets");
  await expect(page.getByRole("article", { name: /Uzcard E2E: 850\s000 сум/ })).toBeVisible();

  await page.getByRole("button", { name: "Меню профиля" }).click();
  await page.getByRole("menuitem", { name: "Выйти" }).click();
  await page.waitForURL("**/login");
  expect(errors).toEqual([]);
});

test("CSV import is idempotent", async ({ page }) => {
  await registerUser(page);
  await createWallet(page, "Импорт");
  await page.goto("/import");
  await page.locator('input[type="file"]').setInputFiles("e2e/fixtures/statement.csv");
  await expect(page.getByText(/Строк в файле: 5/)).toBeVisible();
  await page.getByLabel("В какой кошелёк").selectOption({ label: "Импорт · UZS" });
  await page.getByRole("button", { name: "Импортировать" }).click();
  await expect(page.getByText("Добавлено 4")).toBeVisible();
  await page.getByRole("button", { name: "Импортировать" }).click();
  await expect(page.getByText("Дубликатов 4")).toBeVisible();
});

test("transfer between own wallets changes both balances and is not an expense", async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await registerUser(page);
  await createWallet(page, "Карта");
  await createWallet(page, "Наличные");
  await page.getByRole("button", { name: "Перевод" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Откуда", { exact: true }).selectOption({ label: "Карта · UZS" });
  await dialog.getByLabel("Куда", { exact: true }).selectOption({ label: "Наличные · UZS" });
  await dialog.getByLabel(/^Сумма/).fill("250 000");
  await dialog.getByRole("button", { name: "Добавить перевод" }).click();
  await expect(page.getByText("Перевод добавлен")).toBeVisible();
  await expect(page.getByText(/750\s000/).first()).toBeVisible();
  await expect(page.getByText(/1\s250\s000/).first()).toBeVisible();

  await page.goto("/transactions");
  await expect(page.getByText("Перевод", { exact: true }).first()).toBeVisible();
  // Neither income nor expense of the month.
  const month = new Date().toISOString().slice(0, 7);
  const summary = await (await page.request.get(`/api/analytics/summary?month=${month}`)).json();
  expect([summary.income, summary.expense]).toEqual([0, 0]);
  expect(errors).toEqual([]);
});
