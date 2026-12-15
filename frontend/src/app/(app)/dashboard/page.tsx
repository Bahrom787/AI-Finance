"use client";

import { ArrowDownLeft, ArrowUpRight, Plus, Sparkles, Tags, WalletCards } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { ExplainButton } from "@/components/ai/explain-button";
import { CashflowChart } from "@/components/charts/cashflow-chart";
import { CategoryDonut } from "@/components/charts/category-donut";
import { AnomalyList, BudgetList, GoalList, UpcomingList } from "@/components/dashboard/widgets";
import { WalletCard } from "@/components/dashboard/wallet-card";
import { useEffectsLevel } from "@/components/effects/effects-level";
import { ShaderBackdrop } from "@/components/effects/shader-backdrop";
import { useQuickAdd } from "@/components/layout/quick-add";
import { useMonth } from "@/components/shared/month-context";
import { Delta } from "@/components/shared/money";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import {
  useAnomalies,
  useBudgets,
  useByCategory,
  useCalendar,
  useCategories,
  useGoals,
  useMe,
  useMonthly,
  useSummary,
  useWallets,
} from "@/hooks/use-api";
import { formatMoney, formatPercent, monthLabel, percentChange, pluralize } from "@/lib/format";
import { currentMonth, shiftMonth, todayIso } from "@/lib/month";
import type { Currency } from "@/lib/types";

function SavingsRing({ value }: { value: number | null }) {
  const pct = Math.max(0, Math.min(100, value ?? 0));
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 100 100" className="size-28 -rotate-90" aria-hidden>
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--muted)" strokeWidth="9" />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke={value !== null && value < 0 ? "var(--expense)" : "var(--income)"}
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * c} ${c}`}
        className="transition-[stroke-dasharray] duration-700"
      />
    </svg>
  );
}

export default function DashboardPage() {
  const { month } = useMonth();
  const { openNew } = useQuickAdd();
  const effects = useEffectsLevel();
  const me = useMe();
  const currency: Currency = me.data?.base_currency ?? "UZS";
  const summary = useSummary(month);
  const wallets = useWallets();
  const monthly = useMonthly(month, 6);
  const byCategory = useByCategory(month);
  const budgets = useBudgets(month);
  const goals = useGoals();
  const anomalies = useAnomalies(month);
  const categories = useCategories();
  const calendar = useCalendar(month);
  const nextCalendar = useCalendar(shiftMonth(month, 1));
  const categoryMap = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c])), [categories.data]);

  const upcoming = useMemo(() => {
    const today = todayIso();
    const all = [...(calendar.data ?? []), ...(nextCalendar.data ?? [])];
    const relevant = month === currentMonth() ? all.filter((i) => i.status === "overdue" || i.date >= today) : all.filter((i) => i.date.startsWith(month));
    return relevant.slice(0, 5);
  }, [calendar.data, nextCalendar.data, month]);

  const s = summary.data;
  const noWallets = wallets.isSuccess && wallets.data.length === 0;

  if (noWallets) {
    return (
      <Card className="mx-auto mt-6 max-w-xl">
        <EmptyState
          icon={WalletCards}
          title="Начните с первого кошелька"
          description="Кошелёк — это карта, наличные или счёт в UZS, USD, EUR или RUB. После этого можно добавлять операции, бюджеты и цели."
          action={
            <Button asChild>
              <Link href="/wallets">
                <Plus /> Добавить кошелёк
              </Link>
            </Button>
          }
        />
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 *:min-w-0 gap-4 lg:grid-cols-12">
      <h1 className="sr-only">Обзор финансов за {monthLabel(month)}</h1>

      {/* Hero: total balance — the one loud element on the page. */}
      <Card className="girih relative isolate overflow-hidden lg:col-span-8">
        {/* Live brand gradient only on capable devices; text always sits on an opaque veil. */}
        {effects === "full" && <ShaderBackdrop className="-z-10" intensity={0.7} distance={1.8} />}
        <div className="bg-gradient-to-r from-card via-card/95 to-card/60 px-5 py-6 sm:px-7 sm:py-7">
          <p className="text-sm text-muted-foreground">Всего на счетах</p>
          {summary.isPending ? (
            <Skeleton className="mt-3 h-12 w-72" />
          ) : summary.isError ? (
            <ErrorState error={summary.error} onRetry={() => summary.refetch()} className="items-start px-0 py-3 text-left" />
          ) : (
            <p className="figure mt-2 text-[clamp(1.55rem,7.6vw,3.25rem)] leading-none whitespace-nowrap">{formatMoney(s!.total_balance, currency)}</p>
          )}
          <dl className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <dt className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <ArrowDownLeft className="size-3.5 text-income" aria-hidden /> Доходы за месяц
              </dt>
              <dd className="mt-1 text-base font-semibold tabular-nums sm:text-lg">{s ? formatMoney(s.income, currency) : <Skeleton className="h-6 w-28" />}</dd>
              {s && <Delta value={percentChange(s.prev_income, s.income)} />}
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <ArrowUpRight className="size-3.5 text-expense" aria-hidden /> Расходы за месяц
              </dt>
              <dd className="mt-1 text-base font-semibold tabular-nums sm:text-lg">{s ? formatMoney(s.expense, currency) : <Skeleton className="h-6 w-28" />}</dd>
              {s && <Delta value={percentChange(s.prev_expense, s.expense)} inverse />}
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-[13px] text-muted-foreground">Итог месяца</dt>
              <dd className={`mt-1 text-base font-semibold tabular-nums sm:text-lg ${s && s.net < 0 ? "text-expense" : "text-income"}`}>
                {s ? formatMoney(s.net, currency, { signed: true }) : <Skeleton className="h-6 w-28" />}
              </dd>
              <ExplainButton metric="net_cashflow" label="Что это значит" />
            </div>
          </dl>
        </div>
      </Card>

      <Card className="flex flex-col lg:col-span-4">
        <CardHeader>
          <div>
            <CardTitle>Норма сбережений</CardTitle>
            <CardDescription>Доля дохода, которая осталась после расходов</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="flex flex-1 flex-wrap items-center gap-5">
          <div className="relative">
            <SavingsRing value={s?.savings_rate ?? null} />
            <span className="figure absolute inset-0 grid place-items-center text-xl">{s ? formatPercent(s.savings_rate) : "…"}</span>
          </div>
          <div className="grid min-w-[10rem] flex-1 gap-2 text-sm">
            <p className="text-muted-foreground">
              {s?.savings_rate === null || s?.savings_rate === undefined
                ? "В этом месяце ещё нет доходов."
                : s.savings_rate >= 20
                  ? "Хороший запас: откладывается пятая часть дохода или больше."
                  : s.savings_rate >= 0
                    ? "Сбережения есть, но небольшие."
                    : "Расходы превысили доходы."}
            </p>
            <ExplainButton metric="savings_rate" />
          </div>
        </CardContent>
      </Card>

      <section className="lg:col-span-12" aria-labelledby="wallets-title">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="wallets-title" className="text-[15px] font-semibold">
            Кошельки
          </h2>
          <Link href="/wallets" className="text-sm text-primary hover:underline">
            Все кошельки
          </Link>
        </div>
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
          {wallets.isPending
            ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="aspect-[1.62] min-w-[248px] rounded-[20px]" />)
            : wallets.data?.map((w) => <WalletCard key={w.id} wallet={w} baseCurrency={currency} className="snap-start" />)}
        </div>
      </section>

      <Card className="lg:col-span-7">
        <CardHeader>
          <div>
            <CardTitle>Денежный поток</CardTitle>
            <CardDescription>Доходы и расходы за полгода, {currency}</CardDescription>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/analytics">Подробнее</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {monthly.isPending ? <Skeleton className="h-[260px]" /> : monthly.isError ? <ErrorState error={monthly.error} onRetry={() => monthly.refetch()} /> : <CashflowChart data={monthly.data} currency={currency} height={330} />}
        </CardContent>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader>
          <div>
            <CardTitle>Куда уходят деньги</CardTitle>
            <CardDescription>Расходы по категориям за {monthLabel(month).toLowerCase()}</CardDescription>
          </div>
          <ExplainButton metric="category_share" />
        </CardHeader>
        <CardContent>
          {byCategory.isPending ? (
            <ListSkeleton rows={4} />
          ) : byCategory.isError ? (
            <ErrorState error={byCategory.error} onRetry={() => byCategory.refetch()} />
          ) : byCategory.data.length ? (
            <CategoryDonut items={byCategory.data} currency={currency} compact />
          ) : (
            <EmptyState
              icon={Tags}
              title="Расходов в этом месяце нет"
              description="Добавьте первую операцию — и здесь появится структура трат."
              action={
                <Button size="sm" onClick={() => openNew("expense")}>
                  <Plus /> Добавить расход
                </Button>
              }
              className="py-6"
            />
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-4">
        <CardHeader>
          <CardTitle>Бюджеты</CardTitle>
          <Button asChild variant="ghost" size="sm">
            <Link href="/budgets">Все</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {budgets.isPending ? (
            <ListSkeleton rows={3} />
          ) : budgets.data?.length ? (
            <BudgetList budgets={budgets.data} categories={categoryMap} currency={currency} limit={4} />
          ) : (
            <EmptyState icon={Plus} title="Лимиты не заданы" description="Задайте месячный бюджет, чтобы видеть прогноз превышения." action={<Button asChild size="sm" variant="outline"><Link href="/budgets">Задать бюджет</Link></Button>} className="py-6" />
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-4">
        <CardHeader>
          <CardTitle>Ближайшие платежи</CardTitle>
          <Button asChild variant="ghost" size="sm">
            <Link href="/calendar">Календарь</Link>
          </Button>
        </CardHeader>
        <CardContent>{calendar.isPending ? <ListSkeleton rows={3} /> : <UpcomingList items={upcoming} currency={currency} />}</CardContent>
      </Card>

      <Card className="lg:col-span-4">
        <CardHeader>
          <CardTitle>Цели</CardTitle>
          <Button asChild variant="ghost" size="sm">
            <Link href="/goals">Все</Link>
          </Button>
        </CardHeader>
        <CardContent>{goals.isPending ? <ListSkeleton rows={3} /> : <GoalList goals={goals.data ?? []} limit={3} />}</CardContent>
      </Card>

      <Card className="lg:col-span-12">
        <CardHeader>
          <div>
            <CardTitle>Необычные изменения</CardTitle>
            <CardDescription>
              Статистика по вашим данным: сравнение с тремя предыдущими месяцами и темпом трат
              {s && s.uncategorized_count > 0 && `. Без категории: ${s.uncategorized_count} ${pluralize(s.uncategorized_count, ["операция", "операции", "операций"])}`}
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/assistant">
              <Sparkles /> Разобрать с ИИ
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {anomalies.isPending ? <ListSkeleton rows={2} /> : anomalies.isError ? <ErrorState error={anomalies.error} /> : <AnomalyList items={anomalies.data} limit={6} />}
        </CardContent>
      </Card>
    </div>
  );
}
