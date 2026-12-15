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
