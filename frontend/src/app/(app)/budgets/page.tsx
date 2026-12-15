"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChartPie, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";

import { ExplainButton } from "@/components/ai/explain-button";
import { DailyChart } from "@/components/charts/daily-chart";
import { BUDGET_TONE } from "@/components/dashboard/widgets";
import { IconTile } from "@/components/shared/icon";
import { useMonth } from "@/components/shared/month-context";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Progress, Skeleton } from "@/components/ui/misc";
import { useBudgets, useCategories, useDaily, useFinanceMutation, useMe } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { formatMoney, formatPercent, monthLabel } from "@/lib/format";
import { shiftMonth } from "@/lib/month";
import { budgetSchema, parseAmount, type BudgetForm } from "@/lib/schemas";
import type { Budget } from "@/lib/types";
import { cn } from "@/lib/utils";

function BudgetDialog({ open, onOpenChange, budget, month, taken }: { open: boolean; onOpenChange: (o: boolean) => void; budget?: Budget; month: string; taken: Set<string> }) {
  const categories = useCategories();
  const me = useMe();
  const form = useForm<BudgetForm>({ resolver: zodResolver(budgetSchema), defaultValues: { category_id: "", amount: "" } });
  useEffect(() => {
    if (open) form.reset({ category_id: budget?.category_id ?? "", amount: budget ? String(budget.amount) : "" });
  }, [open, budget, form]);
  const save = useFinanceMutation(
    (v: BudgetForm) => api("budgets", { method: "PUT", body: { month, category_id: v.category_id || null, amount: parseAmount(v.amount) } }),
    { success: "Бюджет сохранён" },
  );
  const options = (categories.data ?? []).filter((c) => c.kind === "expense" && (!taken.has(c.id) || c.id === budget?.category_id));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{budget ? "Изменить лимит" : "Новый лимит"}</DialogTitle>
          <DialogDescription>
            {monthLabel(month)}, в {me.data?.base_currency ?? "UZS"}. Операции в других валютах пересчитываются по вашим курсам.
          </DialogDescription>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v, { onSuccess: () => onOpenChange(false) }))}>
          <Field label="На что" htmlFor="b-cat">
            <NativeSelect id="b-cat" disabled={!!budget} {...form.register("category_id")}>
              {(!taken.has("__overall") || (budget && !budget.category_id)) && <option value="">Все расходы (общий бюджет)</option>}
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Лимит на месяц" htmlFor="b-amount" error={form.formState.errors.amount?.message}>
            <Input id="b-amount" inputMode="decimal" className="figure text-lg" aria-invalid={!!form.formState.errors.amount} {...form.register("amount")} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button type="submit" loading={save.isPending}>
              Сохранить
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function BudgetsPage() {
  const { month } = useMonth();
  const me = useMe();
  const currency = me.data?.base_currency ?? "UZS";
  const budgets = useBudgets(month);
  const categories = useCategories();
  const daily = useDaily(month);
  const [dialog, setDialog] = useState<{ open: boolean; budget?: Budget }>({ open: false });
  const categoryMap = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c])), [categories.data]);

  const remove = useFinanceMutation((b: Budget) => api(`budgets/${b.id}`, { method: "DELETE" }), { success: "Лимит удалён" });
  const copy = useFinanceMutation(
    () => api<{ copied: number }>("budgets/copy", { method: "POST", body: { from_month: shiftMonth(month, -1), to_month: month } }),
    { success: (r) => (r.copied ? `Скопировано лимитов: ${r.copied}` : "Все лимиты уже есть в этом месяце") },
  );

  const overall = budgets.data?.find((b) => !b.category_id);
  const perCategory = budgets.data?.filter((b) => b.category_id) ?? [];
  const taken = new Set(budgets.data?.map((b) => b.category_id ?? "__overall"));

  return (
    <>
      <PageHeader
        title="Бюджеты"
        description={`Месячные лимиты на ${monthLabel(month).toLowerCase()} с прогнозом по текущему темпу трат.`}
        actions={
          <>
            <Button variant="outline" onClick={() => copy.mutate(undefined)} loading={copy.isPending}>
              <Copy /> Из прошлого месяца
            </Button>
            <Button onClick={() => setDialog({ open: true })}>
              <Plus /> Лимит
            </Button>
          </>
        }
      />
      {budgets.isError ? (
        <Card>
          <ErrorState error={budgets.error} onRetry={() => budgets.refetch()} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 *:min-w-0 gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Общий бюджет</CardTitle>
                <CardDescription>Все расходы за месяц</CardDescription>
              </div>
              <ExplainButton metric="budget_usage" />
            </CardHeader>
            <CardContent>
              {budgets.isPending ? (
                <Skeleton className="h-28" />
              ) : overall ? (
                <div className="grid gap-3">
                  <p className="figure text-3xl">{formatMoney(overall.spent, currency)}</p>
                  <p className="text-sm text-muted-foreground">из {formatMoney(overall.amount, currency)}</p>
                  <Progress value={overall.percent} label={`Общий бюджет: ${formatPercent(overall.percent)}`} indicatorClassName={BUDGET_TONE[overall.status]} className="h-3" />
                  <div className="flex flex-wrap justify-between gap-2 text-sm">
                    <span className={cn(overall.remaining < 0 ? "text-expense" : "text-muted-foreground")}>
                      {overall.remaining >= 0 ? `Осталось ${formatMoney(overall.remaining, currency)}` : `Превышен на ${formatMoney(-overall.remaining, currency)}`}
                    </span>
                    <span className="text-muted-foreground">Прогноз: {formatMoney(overall.projected, currency)}</span>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" variant="outline" onClick={() => setDialog({ open: true, budget: overall })}>
                      <Pencil /> Изменить
                    </Button>
                    <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => remove.mutate(overall)}>
                      <Trash2 /> Убрать
                    </Button>
                  </div>
                </div>
              ) : (
                <EmptyState icon={ChartPie} title="Общий лимит не задан" description="Ограничьте все расходы месяца одной суммой." action={<Button size="sm" onClick={() => setDialog({ open: true })}>Задать</Button>} className="py-4" />
              )}
            </CardContent>
          </Card>
          <Card className="lg:col-span-7">
            <CardHeader>
              <div>
                <CardTitle>Темп расходов</CardTitle>
                <CardDescription>Накопленные траты по дням против общего лимита</CardDescription>
              </div>
            </CardHeader>
            <CardContent>{daily.isPending ? <Skeleton className="h-[240px]" /> : daily.data ? <DailyChart data={daily.data} currency={currency} budget={overall?.amount} /> : null}</CardContent>
          </Card>
          <Card className="lg:col-span-12">
            <CardHeader>
              <CardTitle>По категориям</CardTitle>
            </CardHeader>
            {budgets.isPending ? (
              <ListSkeleton rows={4} />
            ) : perCategory.length === 0 ? (
              <EmptyState
                icon={ChartPie}
                title="Лимитов по категориям нет"
                description="Например, продукты — 3 млн сум, кафе — 1 млн. Прогноз покажет риск превышения заранее."
                action={<Button size="sm" onClick={() => setDialog({ open: true })}>Добавить лимит</Button>}
              />
            ) : (
              <ul className="grid grid-cols-1 *:min-w-0 gap-x-8 gap-y-1 px-5 pb-5 md:grid-cols-2">
                {perCategory.map((b) => {
                  const cat = categoryMap.get(b.category_id!);
                  return (
                    <li key={b.id} className="flex items-center gap-3 rounded-lg py-3">
                      <IconTile name={cat?.icon ?? "circle"} color={cat?.color ?? "#94a3b8"} />
                      <div className="grid min-w-0 flex-1 grid-cols-1 gap-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="truncate font-medium">{cat?.name ?? "Категория"}</span>
                          <span className="shrink-0 tabular-nums text-muted-foreground">
                            {formatMoney(b.spent, currency, { compact: true })} / {formatMoney(b.amount, currency, { compact: true })}
                          </span>
                        </div>
                        <Progress value={b.percent} label={`${cat?.name}: ${formatPercent(b.percent)}`} indicatorClassName={BUDGET_TONE[b.status]} />
                        <p className={cn("text-xs", b.status === "over" ? "text-expense" : b.status === "warning" ? "text-warning" : "text-muted-foreground")}>
                          {b.status === "over" ? `Превышен на ${formatMoney(-b.remaining, currency)}` : `${formatPercent(b.percent)} использовано, прогноз ${formatMoney(b.projected, currency)}`}
                        </p>
                      </div>
                      <Button variant="ghost" size="icon-sm" aria-label={`Изменить лимит ${cat?.name}`} onClick={() => setDialog({ open: true, budget: b })}>
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Удалить лимит ${cat?.name}`} className="text-muted-foreground hover:text-destructive" onClick={() => remove.mutate(b)}>
                        <Trash2 />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
      <BudgetDialog open={dialog.open} onOpenChange={(open) => setDialog((d) => ({ ...d, open }))} budget={dialog.budget} month={month} taken={taken} />
    </>
  );
}
