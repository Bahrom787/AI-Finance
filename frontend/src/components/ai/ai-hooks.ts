"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, ApiError, errorMessage } from "@/lib/api";
import type { AICategorizeResult, AIReport } from "@/lib/types";

export type AITask = "monthly-report" | "spending-analysis" | "anomalies" | "explain" | "budget-plan";

export function isAINotConfigured(error: unknown): boolean {
  return error instanceof ApiError && error.code === "ai_not_configured";
}

/** Generates (and stores server-side) an AI text report. Errors are surfaced, never faked. */
export function useAIReport() {
  const qc = useQueryClient();
  return useMutation<AIReport, Error, { task: AITask; body: Record<string, unknown> }>({
    mutationFn: ({ task, body }) => api<AIReport>(`ai/${task}`, { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai", "reports"] }),
    onError: (error) => {
      if (!isAINotConfigured(error)) toast.error("ИИ не смог сформировать ответ", { description: errorMessage(error) });
    },
  });
}

export function useAICategorize() {
  const qc = useQueryClient();
  return useMutation<AICategorizeResult, Error, string[] | undefined>({
    mutationFn: (ids) => api<AICategorizeResult>("ai/categorize", { method: "POST", body: { transaction_ids: ids ?? null } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" });
      if (r.processed === 0) toast.info("Нет операций без категории");
      else toast.success(`ИИ распределил ${r.applied} из ${r.processed}`, { description: r.skipped ? `${r.skipped} оставлены без категории — ИИ не уверен.` : undefined });
    },
    onError: (error) => {
      toast.error(isAINotConfigured(error) ? "ИИ не подключён" : "Категоризация не удалась", { description: errorMessage(error) });
    },
  });
}
