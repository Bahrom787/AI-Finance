"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMonth } from "@/components/shared/month-context";

import { isAINotConfigured, useAIReport } from "./ai-hooks";
import { AINotConfigured, AIThinking } from "./ai-states";
import { Markdown } from "./markdown";

export type Metric = "savings_rate" | "net_cashflow" | "budget_usage" | "category_share" | "month_change" | "goal_progress";

/** "Explain in plain words" — asks the AI to explain a metric using the user's own numbers. */
export function ExplainButton({ metric, label = "Объяснить" }: { metric: Metric; label?: string }) {
  const { month } = useMonth();
  const [open, setOpen] = useState(false);
  const report = useAIReport();
  const ask = () => {
    setOpen(true);
    report.mutate({ task: "explain", body: { metric, month } });
  };
  return (
    <>
      <Button variant="ghost" size="sm" className="h-7 px-2 text-primary" onClick={ask}>
        <Sparkles /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{report.data?.title ?? "Объяснение от ИИ"}</DialogTitle>
            <DialogDescription>На основе ваших данных за выбранный месяц.</DialogDescription>
          </DialogHeader>
          {report.isPending && <AIThinking />}
          {report.isError &&
            (isAINotConfigured(report.error) ? (
              <AINotConfigured />
            ) : (
              <div className="grid gap-3">
                <p className="text-sm text-destructive">{report.error.message}</p>
                <Button variant="outline" onClick={ask}>
                  Повторить
                </Button>
              </div>
            ))}
          {report.data && <Markdown>{report.data.content}</Markdown>}
        </DialogContent>
      </Dialog>
    </>
  );
}
