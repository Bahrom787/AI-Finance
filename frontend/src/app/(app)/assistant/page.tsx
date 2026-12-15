"use client";

import { Calculator, ChartPie, FileText, Lightbulb, Radar, Sparkles, Tags, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { isAINotConfigured, useAICategorize, useAIReport, type AITask } from "@/components/ai/ai-hooks";
import { AIDisclaimer, AINotConfigured, AIThinking } from "@/components/ai/ai-states";
import type { Metric } from "@/components/ai/explain-button";
import { Markdown } from "@/components/ai/markdown";
import { useMonth } from "@/components/shared/month-context";
import { EmptyState, PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Badge, Skeleton } from "@/components/ui/misc";
import { useAIReports, useAIStatus, useFinanceMutation, useSummary } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { formatDate, monthLabel, pluralize } from "@/lib/format";
import { parseAmount } from "@/lib/schemas";
import type { AIReport } from "@/lib/types";
import { cn } from "@/lib/utils";

const TASKS: { id: AITask; title: string; description: string; icon: typeof Sparkles }[] = [
  { id: "spending-analysis", title: "Анализ структуры расходов", description: "Основные статьи, изменения к прошлому месяцу и идеи для экономии", icon: ChartPie },
  { id: "anomalies", title: "Необычные изменения", description: "Объяснение найденных отклонений бюджета простым языком", icon: Radar },
  { id: "monthly-report", title: "Ежемесячный отчёт", description: "Итоги, бюджеты, цели и план на следующий месяц", icon: FileText },
  { id: "explain", title: "Объяснить показатель", description: "Что означает метрика и как читать ваше значение", icon: Lightbulb },
  { id: "budget-plan", title: "Помощь в планировании бюджета", description: "Предложение лимитов на следующий месяц", icon: Calculator },
];

const METRICS: { value: Metric; label: string }[] = [
  { value: "savings_rate", label: "Норма сбережений" },
  { value: "net_cashflow", label: "Чистый денежный поток" },
  { value: "budget_usage", label: "Использование бюджета" },
  { value: "category_share", label: "Структура расходов" },
  { value: "month_change", label: "Изменение к прошлому месяцу" },
  { value: "goal_progress", label: "Прогресс по целям" },
];

const KIND_LABEL: Record<AIReport["kind"], string> = {
  monthly_report: "Отчёт",
  spending_analysis: "Анализ",
  anomalies: "Отклонения",
  explain: "Объяснение",
  budget_plan: "План",
};

export default function AssistantPage() {
  const { month } = useMonth();
  const status = useAIStatus();
  const summary = useSummary(month);
  const history = useAIReports();
  const report = useAIReport();
  const categorize = useAICategorize();
  const [task, setTask] = useState<AITask>("spending-analysis");
  const [metric, setMetric] = useState<Metric>("savings_rate");
  const [income, setIncome] = useState("");
  const [priorities, setPriorities] = useState("");
  const [incomeError, setIncomeError] = useState<string | null>(null);
  const [shown, setShown] = useState<AIReport | null>(null);
  const removeReport = useFinanceMutation((id: string) => api(`ai/reports/${id}`, { method: "DELETE" }), { success: "Удалено" });

  useEffect(() => {
    if (report.data) setShown(report.data);
  }, [report.data]);

  const run = () => {
    let body: Record<string, unknown> = { month };
    if (task === "explain") body = { month, metric };
    if (task === "budget-plan") {
      const value = income.trim() ? parseAmount(income) : null;
      if (value !== null && (Number.isNaN(value) || value <= 0)) return setIncomeError("Введите сумму больше нуля или оставьте поле пустым");
      setIncomeError(null);
      body = { month, monthly_income: value, priorities: priorities.trim() };
    }
    setShown(null);
    report.mutate({ task, body });
  };

  const disabled = status.data && !status.data.enabled;
  const uncategorized = summary.data?.uncategorized_count ?? 0;

  return (
    <>
      <PageHeader
        title="ИИ-аналитик"
        description={`Работает с вашими реальными данными за ${monthLabel(month).toLowerCase()}. В ИИ передаются только агрегаты: суммы по категориям, бюджеты и цели.`}
        actions={status.data?.enabled ? <Badge variant="outline">Модель: {status.data.model}</Badge> : null}
      />
      {disabled && (
        <div className="mb-4">
          <AINotConfigured />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="grid content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Что сделать</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2">
              <div role="radiogroup" aria-label="Задача для ИИ" className="grid gap-1.5">
                {TASKS.map((t) => (
                  <button
                    key={t.id}
                    role="radio"
                    aria-checked={task === t.id}
                    onClick={() => setTask(t.id)}
                    className={cn("flex gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-muted/60", task === t.id && "border-primary bg-accent/60")}
                  >
                    <t.icon className={cn("mt-0.5 size-4 shrink-0", task === t.id ? "text-primary" : "text-muted-foreground")} aria-hidden />
                    <span>
                      <span className="block text-sm font-medium">{t.title}</span>
                      <span className="block text-xs text-muted-foreground">{t.description}</span>
                    </span>
                  </button>
                ))}
              </div>
              {task === "explain" && (
                <Field label="Показатель" htmlFor="ai-metric" className="mt-2">
                  <NativeSelect id="ai-metric" value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
                    {METRICS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              )}
              {task === "budget-plan" && (
                <div className="mt-2 grid gap-3">
                  <Field label="Ожидаемый доход в месяц (необязательно)" htmlFor="ai-income" error={incomeError ?? undefined}>
                    <Input id="ai-income" inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} aria-invalid={!!incomeError} />
                  </Field>
                  <Field label="Приоритеты (необязательно)" htmlFor="ai-priorities" hint="Например: накопить на отпуск, сократить кафе">
                    <Textarea id="ai-priorities" rows={2} maxLength={500} value={priorities} onChange={(e) => setPriorities(e.target.value)} />
                  </Field>
                </div>
              )}
              <Button className="mt-2" onClick={run} loading={report.isPending} disabled={disabled}>
                <Sparkles /> Сформировать
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Автокатегоризация</CardTitle>
                <CardDescription>
                  {uncategorized
                    ? `${uncategorized} ${pluralize(uncategorized, ["операция", "операции", "операций"])} без категории в этом месяце`
                    : "Все операции месяца распределены"}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-2">
              <p className="text-xs text-muted-foreground">ИИ видит описание и сумму операций без категории. Неуверенные ответы не применяются; проверка категорий выполняется на сервере.</p>
              <Button variant="outline" onClick={() => categorize.mutate(undefined)} loading={categorize.isPending} disabled={disabled}>
                <Tags /> Распределить по категориям
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-4">
          <Card className={cn("min-h-80", report.isPending && "border-beam")} aria-busy={report.isPending}>
            <CardHeader>
              <div>
                <CardTitle>{shown?.title ?? "Результат"}</CardTitle>
                {shown && (
                  <CardDescription>
                    {formatDate(shown.created_at.slice(0, 10))}, модель {shown.model}
                  </CardDescription>
                )}
              </div>
              {shown && (
                <Button variant="ghost" size="sm" onClick={() => window.print()} className="no-print">
                  Печать
                </Button>
              )}
            </CardHeader>
            <CardContent className="grid gap-4">
              {report.isPending ? (
                <AIThinking />
              ) : report.isError && !shown ? (
                isAINotConfigured(report.error) ? <AINotConfigured /> : <p role="alert" className="text-sm text-destructive">{report.error.message}</p>
              ) : shown ? (
                <>
                  <Markdown>{shown.content}</Markdown>
                  <AIDisclaimer />
                </>
              ) : (
                <EmptyState icon={Sparkles} title="Выберите задачу слева" description="Ответ появится здесь и сохранится в истории, чтобы к нему можно было вернуться." />
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>История</CardTitle>
            </CardHeader>
            {history.isPending ? (
              <CardContent>
                <Skeleton className="h-24" />
              </CardContent>
            ) : history.data?.length ? (
              <ul className="divide-y">
                {history.data.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                    <Badge variant="muted">{KIND_LABEL[r.kind]}</Badge>
                    <button className="min-w-0 flex-1 truncate text-left text-sm hover:text-primary" onClick={() => setShown(r)}>
                      {r.title}
                    </button>
                    <span className="hidden text-xs text-muted-foreground sm:inline">{formatDate(r.created_at.slice(0, 10))}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Удалить «${r.title}»`} onClick={() => removeReport.mutate(r.id, { onSuccess: () => shown?.id === r.id && setShown(null) })}>
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <CardContent>
                <p className="text-sm text-muted-foreground">Сохранённых ответов пока нет.</p>
              </CardContent>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
