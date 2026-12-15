"use client";

import { CalendarClock, MoreHorizontal, Pencil, PiggyBank, Plus, Target, Trash2 } from "lucide-react";
import { useState } from "react";

import { ExplainButton } from "@/components/ai/explain-button";
import { ContributeDialog, GoalDialog } from "@/components/forms/goal-dialogs";
import { IconTile } from "@/components/shared/icon";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Progress, Skeleton } from "@/components/ui/misc";
import { useFinanceMutation, useGoals } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { formatDate, formatMoney, formatPercent, pluralize } from "@/lib/format";
import type { Goal } from "@/lib/types";

export default function GoalsPage() {
  const goals = useGoals();
  const [dialog, setDialog] = useState<{ open: boolean; goal?: Goal }>({ open: false });
  const [contribute, setContribute] = useState<Goal | null>(null);
  const [toDelete, setToDelete] = useState<Goal | null>(null);
  const remove = useFinanceMutation((g: Goal) => api(`goals/${g.id}`, { method: "DELETE" }), { success: "Цель удалена" });

  return (
    <>
      <PageHeader
        title="Финансовые цели"
        description="Копите на конкретные вещи: прогресс, срок и сумма, которую нужно откладывать каждый месяц."
        actions={
          <>
            <ExplainButton metric="goal_progress" label="Оценить прогресс" />
            <Button onClick={() => setDialog({ open: true })}>
              <Plus /> Новая цель
            </Button>
          </>
        }
      />
      {goals.isPending ? (
        <div className="grid grid-cols-1 *:min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-56 rounded-[14px]" />
          ))}
        </div>
      ) : goals.isError ? (
        <Card>
          <ErrorState error={goals.error} onRetry={() => goals.refetch()} />
        </Card>
      ) : goals.data.length === 0 ? (
        <Card>
          <EmptyState icon={Target} title="Целей пока нет" description="Подушка безопасности, отпуск, ноутбук — поставьте цель и пополняйте её." action={<Button onClick={() => setDialog({ open: true })}><Plus /> Создать цель</Button>} />
        </Card>
      ) : (
        <ul className="grid grid-cols-1 *:min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {goals.data.map((g) => {
            const done = g.percent >= 100;
            return (
              <li key={g.id}>
                <Card className="flex h-full flex-col p-5">
                  <div className="flex items-start gap-3">
                    <IconTile name={g.icon} color={g.color} size="lg" />
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-semibold">{g.name}</h2>
                      <p className="text-xs text-muted-foreground">
                        {g.deadline ? `до ${formatDate(g.deadline, true)}` : "Без срока"}
                      </p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Действия: ${g.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setDialog({ open: true, goal: g })}>
                          <Pencil /> Редактировать
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem destructive onSelect={() => setToDelete(g)}>
                          <Trash2 /> Удалить
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <div className="mt-6 flex items-baseline justify-between gap-2">
                    <span className="figure text-2xl">{formatMoney(g.saved_amount, g.currency)}</span>
                    <span className="text-sm font-medium tabular-nums" style={{ color: g.color }}>
                      {formatPercent(g.percent)}
                    </span>
                  </div>
                  <Progress value={g.percent} color={g.color} label={`${g.name}: ${formatPercent(g.percent)}`} className="mt-2 h-2.5" />
                  <p className="mt-2 text-sm text-muted-foreground">из {formatMoney(g.target_amount, g.currency)}</p>
                  <div className="mt-auto pt-5">
                    {done ? (
                      <p className="rounded-lg bg-income/10 px-3 py-2 text-sm text-income">Цель достигнута</p>
                    ) : g.monthly_needed !== null ? (
                      <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
                        <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span>
                          {formatMoney(g.monthly_needed, g.currency)} в месяц
                          {g.months_left ? `, ещё ${g.months_left} ${pluralize(g.months_left, ["месяц", "месяца", "месяцев"])}` : ", срок наступил"}
                        </span>
                      </p>
                    ) : null}
                    <Button variant="outline" className="mt-3 w-full" onClick={() => setContribute(g)}>
                      <PiggyBank /> Пополнить или снять
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <GoalDialog open={dialog.open} onOpenChange={(open) => setDialog((d) => ({ ...d, open }))} goal={dialog.goal} />
      <ContributeDialog key={contribute?.id ?? "closed"} goal={contribute} onOpenChange={(o) => !o && setContribute(null)} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Удалить цель «${toDelete?.name}»?`}
        description="Прогресс накоплений по цели будет потерян. Операции и кошельки не изменятся."
        confirmLabel="Удалить"
        loading={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete, { onSuccess: () => setToDelete(null) })}
      />
    </>
  );
}
