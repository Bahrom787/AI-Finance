"use client";

import { AlertTriangle, CalendarClock, CircleCheck, Info, Octagon, Target } from "lucide-react";
import Link from "next/link";

import { IconTile } from "@/components/shared/icon";
import { EmptyState } from "@/components/shared/states";
import { Badge, Progress } from "@/components/ui/misc";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import type { Anomaly, Budget, CalendarItem, Category, Currency, Goal } from "@/lib/types";
import { cn } from "@/lib/utils";

export const BUDGET_TONE: Record<Budget["status"], string> = {
  ok: "bg-income",
  warning: "bg-warning",
  over: "bg-expense",
};

export function BudgetList({ budgets, categories, currency, limit }: { budgets: Budget[]; categories: Map<string, Category>; currency: Currency; limit?: number }) {
  return (
    <ul className="grid grid-cols-1 *:min-w-0 gap-4">
      {budgets.slice(0, limit).map((b) => {
        const cat = b.category_id ? categories.get(b.category_id) : null;
        return (
          <li key={b.id} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate font-medium">{cat?.name ?? "Общий бюджет"}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {formatMoney(b.spent, currency, { compact: true })} из {formatMoney(b.amount, currency, { compact: true })}
              </span>
            </div>
            <Progress value={b.percent} label={`${cat?.name ?? "Общий бюджет"}: ${formatPercent(b.percent)}`} indicatorClassName={BUDGET_TONE[b.status]} />
            {b.status !== "ok" && (
              <p className={cn("text-xs", b.status === "over" ? "text-expense" : "text-warning")}>
                {b.status === "over"
                  ? `Превышен на ${formatMoney(-b.remaining, currency)}`
                  : `Прогноз к концу месяца: ${formatMoney(b.projected, currency)}`}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const STATUS_LABEL: Record<CalendarItem["status"], { label: string; variant: "muted" | "warning" | "outline" }> = {
  posted: { label: "Проведён", variant: "muted" },
  overdue: { label: "Не оплачен", variant: "warning" },
  upcoming: { label: "Скоро", variant: "outline" },
};

export function UpcomingList({ items, currency }: { items: CalendarItem[]; currency: Currency }) {
  if (!items.length)
    return <EmptyState icon={CalendarClock} title="Ближайших платежей нет" description="Добавьте подписку или регулярный платёж, и он появится здесь." className="py-6" />;
  return (
    <ul className="grid grid-cols-1 *:min-w-0 gap-1">
      {items.map((i) => (
        <li key={`${i.rule_id}-${i.date}`} className="flex items-center gap-3 rounded-lg py-1.5">
          <div className="grid w-10 shrink-0 text-center leading-tight">
            <span className="figure text-[15px]">{Number(i.date.slice(8))}</span>
            <span className="text-[11px] text-muted-foreground">{formatDate(i.date).split(" ")[1].slice(0, 3)}</span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{i.name}</p>
            <Badge variant={STATUS_LABEL[i.status].variant} className="mt-0.5">
              {STATUS_LABEL[i.status].label}
            </Badge>
          </div>
          <span className={cn("text-sm font-medium tabular-nums", i.kind === "income" && "text-income")}>
            {formatMoney(i.kind === "income" ? i.amount : -i.amount, i.currency, { signed: true })}
          </span>
        </li>
      ))}
      <li className="sr-only">Суммы показаны в валюте кошелька; итоги — в {currency}.</li>
    </ul>
  );
}

export function GoalList({ goals, limit }: { goals: Goal[]; limit?: number }) {
  if (!goals.length)
    return (
      <EmptyState
        icon={Target}
        title="Целей пока нет"
        description="Поставьте цель — отпуск, подушка безопасности — и отслеживайте прогресс."
        action={
          <Link href="/goals" className="text-sm font-medium text-primary hover:underline">
            Создать цель
          </Link>
        }
        className="py-6"
      />
    );
  return (
    <ul className="grid grid-cols-1 *:min-w-0 gap-4">
      {goals.slice(0, limit).map((g) => (
        <li key={g.id} className="flex items-center gap-3">
          <IconTile name={g.icon} color={g.color} />
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-1.5">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate font-medium">{g.name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{formatPercent(g.percent)}</span>
            </div>
            <Progress value={g.percent} label={`${g.name}: ${formatPercent(g.percent)}`} color={g.color} />
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatMoney(g.saved_amount, g.currency)} из {formatMoney(g.target_amount, g.currency)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

const SEVERITY = {
  critical: { icon: Octagon, className: "text-expense bg-expense/10", label: "Важно" },
  warning: { icon: AlertTriangle, className: "text-warning bg-warning/12", label: "Внимание" },
  info: { icon: Info, className: "text-primary bg-accent", label: "К сведению" },
} as const;

export function AnomalyList({ items, limit }: { items: Anomaly[]; limit?: number }) {
  if (!items.length)
    return (
      <div className="flex items-center gap-3 rounded-xl bg-income/8 p-4 text-sm">
        <CircleCheck className="size-5 shrink-0 text-income" aria-hidden />
        Заметных отклонений нет: расходы в пределах обычного уровня и бюджетов.
      </div>
    );
  return (
    <ul className="grid grid-cols-1 *:min-w-0 gap-2.5">
      {items.slice(0, limit).map((a, i) => {
        const s = SEVERITY[a.severity];
        return (
          <li key={`${a.type}-${i}`} className="flex gap-3">
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", s.className)}>
              <s.icon className="size-4" aria-hidden />
              <span className="sr-only">{s.label}</span>
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{a.title}</p>
              <p className="text-[13px] text-muted-foreground">
                {a.description ? `${a.description}: ` : ""}
                {a.detail}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
