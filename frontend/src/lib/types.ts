// Mirrors backend/app/schemas. Money values arrive as JSON numbers.

export const CURRENCIES = ["UZS", "USD", "EUR", "RUB"] as const;
export type Currency = (typeof CURRENCIES)[number];
export type Kind = "income" | "expense";
export type WalletType = "cash" | "card" | "bank" | "savings";
export type Frequency = "daily" | "weekly" | "monthly" | "yearly";

export interface User {
  id: string;
  email: string;
  name: string;
  base_currency: Currency;
  is_demo: boolean;
  created_at: string;
}

export interface Wallet {
  id: string;
  name: string;
  type: WalletType;
  currency: Currency;
  initial_balance: number;
  color: string;
  archived: boolean;
  balance: number;
  balance_base: number;
  transactions_count: number;
}

export interface Category {
  id: string;
  name: string;
  kind: Kind;
  icon: string;
  color: string;
}

export interface Transaction {
  id: string;
  wallet_id: string;
  category_id: string | null;
  recurring_id: string | null;
  kind: Kind;
  amount: number;
  currency: Currency;
  amount_base: number;
  /** amount_base uses a rate that is not known for this date. */
  rate_approximate?: boolean;
  date: string;
  description: string;
  note: string;
  source: "manual" | "csv" | "recurring" | "demo";
  ai_categorized: boolean;
  /** Both legs of a transfer between own wallets share it; such legs are not income or expense. */
  transfer_id?: string | null;
  created_at: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface Rate {
  currency: Exclude<Currency, "UZS">;
  rate_to_uzs: number;
  updated_at: string | null;
  /** Carried over from the old format or a starting value: not entered by the user for this date. */
  approximate?: boolean;
}

export interface Budget {
  id: string;
  month: string;
  category_id: string | null;
  amount: number;
  spent: number;
  remaining: number;
  percent: number;
  projected: number;
  status: "ok" | "warning" | "over";
}

export interface Goal {
  id: string;
  name: string;
  target_amount: number;
  saved_amount: number;
  currency: Currency;
  deadline: string | null;
  icon: string;
  color: string;
  percent: number;
  monthly_needed: number | null;
  months_left: number | null;
}

export interface RecurringRule {
  id: string;
  name: string;
  wallet_id: string;
  category_id: string | null;
  kind: Kind;
  amount: number;
  currency: Currency;
  frequency: Frequency;
  interval_count: number;
  start_date: string;
  end_date: string | null;
  last_posted_date: string | null;
  next_date: string | null;
  auto_post: boolean;
  is_subscription: boolean;
  active: boolean;
  monthly_cost_base: number;
}

export interface CalendarItem {
  date: string;
  rule_id: string;
  name: string;
  kind: Kind;
  amount: number;
  currency: Currency;
  amount_base: number;
  is_subscription: boolean;
  status: "posted" | "upcoming" | "overdue";
}

export interface Summary {
  month: string;
  base_currency: Currency;
  income: number;
  expense: number;
  net: number;
  savings_rate: number | null;
  total_balance: number;
  prev_income: number;
  prev_expense: number;
  transactions_count: number;
  uncategorized_count: number;
  /** Transactions converted with a rate that is not known for their date. */
  approximate_count?: number;
}

export interface CategoryTotal {
  category_id: string | null;
  name: string;
  color: string;
  icon: string;
  total: number;
  share: number;
  count: number;
}

export interface MonthTotals {
  month: string;
  income: number;
  expense: number;
  net: number;
}

export interface DailyPoint {
  date: string;
  income: number;
  expense: number;
  cumulative_expense: number;
}

export interface Comparison {
  month_a: string;
  month_b: string;
  total_a: number;
  total_b: number;
  rows: {
    category_id: string | null;
    name: string;
    color: string;
    a: number;
    b: number;
    diff: number;
    diff_percent: number | null;
  }[];
}

export interface Anomaly {
  type: "category_spike" | "new_category" | "budget_pace" | "large_transaction" | "income_drop";
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
  category_id: string | null;
  /** Merchant text for "large transaction" findings — shown in the UI only. */
  description?: string | null;
}

export interface CsvMapping {
  date: string;
  description?: string | null;
  amount?: string | null;
  debit?: string | null;
  credit?: string | null;
  invert_sign: boolean;
}

export interface CsvPreview {
  headers: string[];
  delimiter: string;
  total_rows: number;
  mapping: CsvMapping | null;
  rows: {
    line: number;
    date: string | null;
    description: string;
    amount: number | null;
    kind: Kind | null;
    error: string | null;
  }[];
}

export interface CsvImportResult {
  imported: number;
  duplicates: number;
  errors: number;
  auto_categorized: number;
  transaction_ids: string[];
}

export interface AIStatus {
  enabled: boolean;
  model: string | null;
}

export type AIReportKind = "monthly_report" | "spending_analysis" | "anomalies" | "explain" | "budget_plan";

export interface AIReport {
  id: string;
  kind: AIReportKind;
  title: string;
  period: string | null;
  content: string;
  model: string;
  created_at: string;
}

export interface AICategorizeResult {
  processed: number;
  applied: number;
  skipped: number;
  model: string;
}
