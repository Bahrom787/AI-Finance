"use client";

import { CalendarDays, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { useMonth } from "@/components/shared/month-context";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, Skeleton } from "@/components/ui/misc";
import { useCalendar, useFinanceMutation, useMe } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { formatDate, formatMoney, monthLabel } from "@/lib/format";
import { todayIso } from "@/lib/month";
import type { CalendarItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const STATUS = {
  posted: { label: "Проведён", variant: "muted" as const },
  overdue: { label: "Не оплачен", variant: "warning" as const },
  upcoming: { label: "Запланирован", variant: "outline" as const },
};

function buildGrid(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const offset = (first.getDay() + 6) % 7; // Monday-first
  const cells: (string | null)[] = Array.from({ length: offset }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

export default function CalendarPage() {
  const { month } = useMonth();
  const me = useMe();
  const currency = me.data?.base_currency ?? "UZS";
  const calendar = useCalendar(month);
  const [selected, setSelected] = useState<string | null>(null);
  const today = todayIso();

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of calendar.data ?? []) map.set(item.date, [...(map.get(item.date) ?? []), item]);
    return map;
  }, [calendar.data]);
  const markPaid = useFinanceMutation((i: CalendarItem) => api(`recurring/${i.rule_id}/post`, { method: "POST", body: { date: i.date } }), {
    success: "Платёж отмечен как оплаченный",
  });

  const items = (calendar.data ?? []).filter((i) => !selected || i.date === selected);
  const outflow = (calendar.data ?? []).filter((i) => i.kind === "expense").reduce((s, i) => s + i.amount_base, 0);
  const inflow = (calendar.data ?? []).filter((i) => i.kind === "income").reduce((s, i) => s + i.amount_base, 0);

  return (
    <>
      <PageHeader
        title="Календарь платежей"
        description={`Регулярные списания и поступления за ${monthLabel(month).toLowerCase()}.`}
        actions={
          <Button asChild variant="outline">
            <Link href="/subscriptions">
              <Plus /> Регулярный платёж
            </Link>
          </Button>
        }
      />
      {calendar.isError ? (
        <Card>
          <ErrorState error={calendar.error} onRetry={() => calendar.refetch()} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 *:min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Card className="p-3 sm:p-5">
            <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground" aria-hidden>
              {WEEKDAYS.map((d) => (
                <div key={d} className="py-1.5">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1" role="grid" aria-label={`Календарь платежей, ${monthLabel(month)}`}>
              {buildGrid(month).map((day, idx) => {
                if (!day) return <div key={`e-${idx}`} />;
                const dayItems = byDay.get(day) ?? [];
                const isSel = selected === day;
                return (
                  <button
                    key={day}
                    role="gridcell"
                    aria-selected={isSel}
                    aria-label={`${formatDate(day)}: ${dayItems.length ? dayItems.map((i) => i.name).join(", ") : "платежей нет"}`}
                    onClick={() => setSelected(isSel ? null : day)}
                    className={cn(
                      "flex min-h-16 flex-col items-stretch gap-1 rounded-lg border border-transparent p-1.5 text-left transition-colors hover:bg-muted sm:min-h-24 sm:p-2",
                      isSel && "border-primary bg-accent",
                      day === today && !isSel && "border-border bg-muted/50",
                    )}
                  >
                    <span className={cn("text-xs tabular-nums", day === today ? "font-semibold text-primary" : "text-muted-foreground")}>{Number(day.slice(8))}</span>
                    {calendar.isPending ? null : (
                      <>
                        <span className="flex flex-wrap gap-1 sm:hidden">
                          {dayItems.map((i) => (
                            <span key={i.rule_id} className={cn("size-1.5 rounded-full", i.kind === "income" ? "bg-income" : i.status === "overdue" ? "bg-warning" : "bg-expense")} />
                          ))}
                        </span>
                        <span className="hidden gap-1 sm:grid">
                          {dayItems.slice(0, 2).map((i) => (
                            <span
                              key={i.rule_id}
                              className={cn(
                                "truncate rounded px-1.5 py-0.5 text-[11px] leading-tight",
                                i.kind === "income" ? "bg-income/12 text-income" : i.status === "overdue" ? "bg-warning/15 text-warning" : "bg-muted text-foreground",
                                i.status === "posted" && "opacity-60",
                              )}
                            >
                              {i.name}
                            </span>
                          ))}
                          {dayItems.length > 2 && <span className="px-1 text-[11px] text-muted-foreground">ещё {dayItems.length - 2}</span>}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>
          <Card className="self-start">
            <CardHeader>
              <CardTitle>{selected ? formatDate(selected) : "Все платежи месяца"}</CardTitle>
              {selected && (
                <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
                  Показать все
                </Button>
              )}
            </CardHeader>
            <CardContent className="grid gap-4">
              {!selected && calendar.isSuccess && (
                <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted p-3 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Списания</dt>
                    <dd className="font-semibold tabular-nums">{formatMoney(outflow, currency)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Поступления</dt>
                    <dd className="font-semibold tabular-nums text-income">{formatMoney(inflow, currency)}</dd>
                  </div>
                </dl>
              )}
              {calendar.isPending ? (
                <Skeleton className="h-40" />
              ) : items.length === 0 ? (
                <EmptyState icon={CalendarDays} title="Платежей нет" description="В этот период регулярных операций не запланировано." className="py-6" />
              ) : (
                <ul className="grid grid-cols-1 *:min-w-0 gap-3">
                  {items.map((i) => (
                    <li key={`${i.rule_id}-${i.date}`} className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{i.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(i.date)}
                          {i.is_subscription && ", подписка"}
                        </p>
                        <Badge variant={STATUS[i.status].variant} className="mt-1">
                          {STATUS[i.status].label}
                        </Badge>
                      </div>
                      <div className="grid justify-items-end gap-1.5">
                        <span className={cn("text-sm font-medium tabular-nums", i.kind === "income" && "text-income")}>
                          {formatMoney(i.kind === "income" ? i.amount : -i.amount, i.currency, { signed: true })}
                        </span>
                        {i.status === "overdue" && (
                          <Button size="sm" variant="outline" className="h-7" loading={markPaid.isPending && markPaid.variables === i} onClick={() => markPaid.mutate(i)}>
                            <Check /> Оплачено
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
