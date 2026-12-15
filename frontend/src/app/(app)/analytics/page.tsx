"use client";

import { useState } from "react";

import { ExplainButton } from "@/components/ai/explain-button";
import { CashflowChart } from "@/components/charts/cashflow-chart";
import { CategoryDonut } from "@/components/charts/category-donut";
import { CompareChart } from "@/components/charts/compare-chart";
import { DailyChart } from "@/components/charts/daily-chart";
import { AnomalyList } from "@/components/dashboard/widgets";
import { useMonth } from "@/components/shared/month-context";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/misc";
import { useAnomalies, useBudgets, useByCategory, useCompare, useDaily, useMe, useMonthly } from "@/hooks/use-api";
import { formatMoney, formatPercent, monthLabel } from "@/lib/format";
import { shiftMonth } from "@/lib/month";
import { ChartPie } from "lucide-react";
import { cn } from "@/lib/utils";

export default function AnalyticsPage() {
  const { month } = useMonth();
  const me = useMe();
  const currency = me.data?.base_currency ?? "UZS";
  const [range, setRange] = useState(12);
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [compareWith, setCompareWith] = useState(1);
  const monthly = useMonthly(month, range);
  const byCategory = useByCategory(month, kind);
  const daily = useDaily(month);
  const budgets = useBudgets(month);
  const anomalies = useAnomalies(month);
  const monthA = shiftMonth(month, -compareWith);
  const compare = useCompare(monthA, month);

  const overall = budgets.data?.find((b) => !b.category_id);
  const series = monthly.data ?? [];
  const avgExpense = series.length ? series.reduce((s, m) => s + m.expense, 0) / series.length : 0;
  const avgIncome = series.length ? series.reduce((s, m) => s + m.income, 0) / series.length : 0;

  return (
    <>
      <PageHeader title="Аналитика" description={`Все суммы в ${currency} по вашим курсам валют.`} />
      <div className="grid grid-cols-1 *:min-w-0 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-12">
          <CardHeader className="flex-col sm:flex-row">
            <div>
              <CardTitle>Доходы и расходы по месяцам</CardTitle>
              <CardDescription>
                В среднем за период: доходы {formatMoney(avgIncome, currency)}, расходы {formatMoney(avgExpense, currency)} в месяц
              </CardDescription>
            </div>
            <Tabs value={String(range)} onValueChange={(v) => setRange(Number(v))}>
              <TabsList>
                <TabsTrigger value="6">6 мес</TabsTrigger>
                <TabsTrigger value="12">12 мес</TabsTrigger>
                <TabsTrigger value="24">24 мес</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent>{monthly.isPending ? <Skeleton className="h-[300px]" /> : monthly.isError ? <ErrorState error={monthly.error} onRetry={() => monthly.refetch()} /> : <CashflowChart data={series} currency={currency} height={300} />}</CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="flex-col sm:flex-row">
            <div>
              <CardTitle>Сравнение месяцев</CardTitle>
              <CardDescription>Где расходы выросли или снизились сильнее всего</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <ExplainButton metric="month_change" />
              <NativeSelect aria-label="С каким месяцем сравнить" className="h-9 w-auto" value={compareWith} onChange={(e) => setCompareWith(Number(e.target.value))}>
                {[1, 2, 3, 6, 12].map((n) => (
                  <option key={n} value={n}>
                    с {monthLabel(shiftMonth(month, -n)).toLowerCase()}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </CardHeader>
          <CardContent>
            {compare.isPending ? (
              <Skeleton className="h-[300px]" />
            ) : compare.isError ? (
              <ErrorState error={compare.error} onRetry={() => compare.refetch()} />
            ) : compare.data.rows.length === 0 ? (
              <EmptyState icon={ChartPie} title="Нет расходов для сравнения" description="В обоих месяцах нет операций." />
            ) : (
              <>
                <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <p className="text-muted-foreground">{monthLabel(compare.data.month_a)}</p>
                    <p className="font-semibold tabular-nums">{formatMoney(compare.data.total_a, currency)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">{monthLabel(compare.data.month_b)}</p>
                    <p className="font-semibold tabular-nums">{formatMoney(compare.data.total_b, currency)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Разница</p>
                    <p className={cn("font-semibold tabular-nums", compare.data.total_b > compare.data.total_a ? "text-expense" : "text-income")}>
                      {formatMoney(compare.data.total_b - compare.data.total_a, currency, { signed: true })}
                    </p>
                  </div>
                </div>
                <CompareChart data={compare.data} currency={currency} />
                <table className="mt-4 w-full text-sm">
                  <caption className="sr-only">Изменение по категориям</caption>
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-2 font-medium">Категория</th>
                      <th className="py-2 text-right font-medium">Изменение</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compare.data.rows.slice(0, 6).map((r) => (
                      <tr key={r.category_id ?? "none"} className="border-b last:border-0">
                        <td className="py-2">{r.name}</td>
                        <td className={cn("py-2 text-right tabular-nums", r.diff > 0 ? "text-expense" : "text-income")}>
                          {formatMoney(r.diff, currency, { signed: true })}
                          {r.diff_percent !== null && <span className="ml-2 text-xs text-muted-foreground">{r.diff_percent > 0 ? "+" : ""}{formatPercent(r.diff_percent)}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Структура за {monthLabel(month).toLowerCase()}</CardTitle>
              <CardDescription>Наведите на сегмент, чтобы увидеть сумму</CardDescription>
            </div>
            <Tabs value={kind} onValueChange={(v) => setKind(v as "expense" | "income")}>
              <TabsList className="h-9">
                <TabsTrigger value="expense" className="h-7">Расходы</TabsTrigger>
                <TabsTrigger value="income" className="h-7">Доходы</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent>
            {byCategory.isPending ? (
              <Skeleton className="h-64" />
            ) : byCategory.data?.length ? (
              <CategoryDonut items={byCategory.data} currency={currency} compact />
            ) : (
              <EmptyState icon={ChartPie} title="Нет данных" description="За этот месяц операций такого типа нет." />
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Расходы внутри месяца</CardTitle>
              <CardDescription>Нарастающий итог по дням{overall ? " и общий лимит" : ""}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>{daily.isPending ? <Skeleton className="h-[260px]" /> : daily.data ? <DailyChart data={daily.data} currency={currency} budget={overall?.amount} height={260} /> : null}</CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Необычные изменения</CardTitle>
              <CardDescription>Статистика без ИИ: отклонения от среднего за 3 месяца</CardDescription>
            </div>
          </CardHeader>
          <CardContent>{anomalies.isPending ? <Skeleton className="h-40" /> : anomalies.data ? <AnomalyList items={anomalies.data} /> : null}</CardContent>
        </Card>
      </div>
    </>
  );
}
