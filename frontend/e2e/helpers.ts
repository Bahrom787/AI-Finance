import { expect, type Page } from "@playwright/test";

/** Collect real errors; WebGL driver performance notes are not failures. */
export function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/GL Driver|WebGL|favicon/i.test(m.text())) errors.push(m.text());
  });
  return errors;
}

export async function startDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: /Открыть демо/ }).click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByText(/Демо-режим/)).toBeVisible();
}

export async function registerUser(page: Page) {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Имя").fill("E2E Тестер");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill("Secret123");
  await page.getByLabel("Повторите пароль").fill("Secret123");
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await page.waitForURL("**/wallets");
  return email;
}

export async function createWallet(page: Page, name: string, currency = "UZS") {
  await page.goto("/wallets");
  await page.getByRole("button", { name: /Новый кошелёк/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Название").fill(name);
  await dialog.getByLabel("Валюта").selectOption(currency);
  await dialog.getByLabel("Начальный остаток").fill("1 000 000");
  await dialog.getByRole("button", { name: "Создать" }).click();
  await expect(page.getByText("Кошелёк создан")).toBeVisible();
}
