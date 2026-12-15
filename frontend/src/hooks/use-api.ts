"use client";

import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, errorMessage } from "@/lib/api";
import type {
  AIReport,
  AIStatus,
  Anomaly,
  Budget,
  CalendarItem,
  Category,
  CategoryTotal,
  Comparison,
  DailyPoint,
  Goal,
  MonthTotals,
  Page,
  Rate,
  RecurringRule,
  Summary,
  Transaction,
  User,
  Wallet,
} from "@/lib/types";

type Opts<T> = Omit<UseQueryOptions<T>, "queryKey" | "queryFn">;

export const keys = {
  me: ["me"] as const,
  wallets: ["wallets"] as const,
  categories: ["categories"] as const,
  transactions: (params: Record<string, unknown>) => ["transactions", params] as const,
  summary: (month: string) => ["analytics", "summary", month] as const,
};

function useGet<T>(key: readonly unknown[], path: string, query?: Record<string, string | number | boolean | undefined | null>, opts?: Opts<T>) {
  return useQuery<T>({ queryKey: key, queryFn: ({ signal }) => api<T>(path, { query, signal }), ...opts });
}

export const useMe = (opts?: Opts<User>) => useGet<User>(keys.me, "auth/me", undefined, { retry: false, ...opts });
export const useWallets = (includeArchived = false) =>
  useGet<Wallet[]>([...keys.wallets, includeArchived], "wallets", { include_archived: includeArchived });
export const useCategories = () => useGet<Category[]>(keys.categories, "categories", undefined, { staleTime: 60_000 });
export const useTransactions = (params: Record<string, string | number | boolean | undefined | null>) =>
  useGet<Page<Transaction>>(keys.transactions(params), "transactions", params, { placeholderData: (prev) => prev });
export const useSummary = (month: string) => useGet<Summary>(keys.summary(month), "analytics/summary", { month });
export const useByCategory = (month: string, kind: "income" | "expense" = "expense") =>
  useGet<CategoryTotal[]>(["analytics", "by-category", month, kind], "analytics/by-category", { month, kind });
export const useMonthly = (end: string, months = 6) =>
  useGet<MonthTotals[]>(["analytics", "monthly", end, months], "analytics/monthly", { end, months });
export const useDaily = (month: string) => useGet<DailyPoint[]>(["analytics", "daily", month], "analytics/daily", { month });
export const useCompare = (a: string, b: string) =>
  useGet<Comparison>(["analytics", "compare", a, b], "analytics/compare", { a, b });
export const useAnomalies = (month: string) =>
  useGet<Anomaly[]>(["analytics", "anomalies", month], "analytics/anomalies", { month });
export const useBudgets = (month: string) => useGet<Budget[]>(["budgets", month], "budgets", { month });
export const useGoals = () => useGet<Goal[]>(["goals"], "goals");
export const useRecurring = () => useGet<RecurringRule[]>(["recurring"], "recurring");
export const useCalendar = (month: string) => useGet<CalendarItem[]>(["calendar", month], "calendar", { month });
export const useRates = () => useGet<Rate[]>(["rates"], "rates");
export const useAIStatus = () => useGet<AIStatus>(["ai", "status"], "ai/status", undefined, { staleTime: 5 * 60_000 });
export const useAIReports = (kind?: string) =>
  useGet<AIReport[]>(["ai", "reports", kind ?? "all"], "ai/reports", { kind });

/**
 * Mutation that refreshes all financial data afterwards and reports the result as a toast.
 * Finance data is interconnected (a transaction changes balances, budgets, analytics…),
 * so a broad invalidation is simpler and safer than tracking every dependency.
 */
export function useFinanceMutation<TVars, TResult = unknown>(
  fn: (vars: TVars) => Promise<TResult>,
  messages: { success?: string | ((result: TResult) => string); error?: string } = {},
) {
  const qc = useQueryClient();
  return useMutation<TResult, Error, TVars>({
    mutationFn: fn,
    onSuccess: async (result) => {
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[1] !== "status" });
      const text = typeof messages.success === "function" ? messages.success(result) : messages.success;
      if (text) toast.success(text);
    },
    onError: (error) => {
      toast.error(messages.error ?? "Не удалось выполнить действие", { description: errorMessage(error) });
    },
  });
}
