/**
 * Client-side form validation (mirrors server rules; the server re-validates everything).
 * Numeric fields are kept as strings in forms and parsed with `parseAmount`.
 */
import { z } from "zod";

import { CURRENCIES } from "./types";

/** Accepts "1 250 000", "1250,50", "1,250.50"; returns NaN for garbage. */
export function parseAmount(raw: string): number {
  let value = raw.replace(/[\s ]/g, "");
  if (value.includes(",") && value.includes(".")) {
    value = value.lastIndexOf(",") > value.lastIndexOf(".") ? value.replace(/\./g, "").replace(",", ".") : value.replace(/,/g, "");
  } else {
    value = value.replace(",", ".");
  }
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) return Number.NaN;
  return Number(value);
}

const amount = (label = "Сумма") =>
  z
    .string()
    .trim()
    .min(1, `${label}: обязательное поле`)
    .refine((v) => !Number.isNaN(parseAmount(v)), `${label}: введите число, до 2 знаков после запятой`)
    .refine((v) => parseAmount(v) > 0, `${label} должна быть больше нуля`)
    .refine((v) => parseAmount(v) < 1e14, `${label} слишком большая`);

const optionalAmount = z
  .string()
  .trim()
  .refine((v) => v === "" || !Number.isNaN(parseAmount(v)), "Введите число")
  .refine((v) => v === "" || parseAmount(v) >= 0, "Сумма не может быть отрицательной");

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Укажите дату");
const currency = z.enum(CURRENCIES);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Цвет в формате #RRGGBB");

export const loginSchema = z.object({
  email: z.email("Введите корректный e-mail"),
  password: z.string().min(1, "Введите пароль"),
});

export const passwordRule = z
  .string()
  .min(8, "Минимум 8 символов")
  .max(128, "Максимум 128 символов")
  .refine((v) => /\d/.test(v) && /\p{L}/u.test(v), "Пароль должен содержать буквы и цифры");

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, "Как к вам обращаться?").max(80, "Не длиннее 80 символов"),
    email: z.email("Введите корректный e-mail"),
    password: passwordRule,
    confirm: z.string(),
    base_currency: currency,
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "Пароли не совпадают" });

export const transactionSchema = z.object({
  kind: z.enum(["income", "expense"]),
  amount: amount(),
  wallet_id: z.string().min(1, "Выберите кошелёк"),
  category_id: z.string(),
  date: isoDate,
  description: z.string().trim().max(200, "Не длиннее 200 символов"),
  note: z.string().max(1000, "Не длиннее 1000 символов"),
});

export const walletSchema = z.object({
  name: z.string().trim().min(1, "Введите название").max(60, "Не длиннее 60 символов"),
  type: z.enum(["cash", "card", "bank", "savings"]),
  currency,
  initial_balance: z
    .string()
    .trim()
    .refine((v) => v === "" || !Number.isNaN(parseAmount(v)), "Введите число"),
  color,
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Введите название").max(50, "Не длиннее 50 символов"),
  kind: z.enum(["income", "expense"]),
  icon: z.string().min(1),
  color,
});

export const goalSchema = z.object({
  name: z.string().trim().min(1, "Введите название").max(80, "Не длиннее 80 символов"),
  target_amount: amount("Цель"),
  saved_amount: optionalAmount,
  currency,
  deadline: z.string().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Некорректная дата"),
  icon: z.string().min(1),
  color,
});

export const recurringSchema = z
  .object({
    name: z.string().trim().min(1, "Введите название").max(80, "Не длиннее 80 символов"),
    kind: z.enum(["income", "expense"]),
    amount: amount(),
    wallet_id: z.string().min(1, "Выберите кошелёк"),
    category_id: z.string(),
    frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
    interval_count: z.string().regex(/^(1[0-2]|[1-9])$/, "От 1 до 12"),
    start_date: isoDate,
    end_date: z.string(),
    auto_post: z.boolean(),
    is_subscription: z.boolean(),
  })
  .refine((d) => !d.end_date || d.end_date >= d.start_date, { path: ["end_date"], message: "Окончание раньше начала" });

export const budgetSchema = z.object({
  category_id: z.string(),
  amount: amount("Лимит"),
});

export const rateSchema = z.object({
  rate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(parseAmount(v)) && parseAmount(v) > 0, "Курс должен быть положительным числом"),
});

export type TransactionForm = z.infer<typeof transactionSchema>;
export type WalletForm = z.infer<typeof walletSchema>;
export type CategoryForm = z.infer<typeof categorySchema>;
export type GoalForm = z.infer<typeof goalSchema>;
export type RecurringForm = z.infer<typeof recurringSchema>;
export type BudgetForm = z.infer<typeof budgetSchema>;
