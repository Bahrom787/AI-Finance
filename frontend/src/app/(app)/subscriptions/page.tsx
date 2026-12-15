"use client";

import { MoreHorizontal, Pause, Pencil, Play, Plus, Repeat, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { describeFrequency, RecurringDialog } from "@/components/forms/recurring-dialog";
import { IconTile } from "@/components/shared/icon";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/menu";
import { Badge } from "@/components/ui/misc";
import { useCategories, useFinanceMutation, useMe, useRecurring, useWallets } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import type { RecurringRule } from "@/lib/types";
import { cn } from "@/lib/utils";

function RuleList({ rules, onEdit, onDelete }: { rules: RecurringRule[]; onEdit: (r: RecurringRule) => void; onDelete: (r: RecurringRule) => void }) {
  const me = useMe();
  const currency = me.data?.base_currency ?? "UZS";
  const categories = useCategories();
  const wallets = useWallets(true);
  const catMap = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c])), [categories.data]);
  const walletMap = useMemo(() => new Map((wallets.data ?? []).map((w) => [w.id, w])), [wallets.data]);
  const toggle = useFinanceMutation((r: RecurringRule) => api(`recurring/${r.id}`, { method: "PATCH", body: { active: !r.active } }), { success: "Статус обновлён" });

  return (
    <ul className="divide-y">
      {rules.map((r) => {
        const cat = r.category_id ? catMap.get(r.category_id) : undefined;
        return (
          <li key={r.id} className={cn("flex items-center gap-3 px-5 py-3.5", !r.active && "opacity-55")}>
            <IconTile name={cat?.icon ?? (r.is_subscription ? "repeat" : "circle")} color={cat?.color ?? "#64748b"} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                <span className="truncate">{r.name}</span>
                {!r.active && <Badge variant="muted">На паузе</Badge>}
                {!r.auto_post && r.active && <Badge variant="outline">Вручную</Badge>}
              </p>
              <p className="text-[13px] text-muted-foreground">
                {describeFrequency(r)}, {walletMap.get(r.wallet_id)?.name ?? "кошелёк"}
                {r.next_date && r.active ? `. Следующий: ${formatDate(r.next_date)}` : ""}
              </p>
            </div>
            <div className="text-right">
              <p className={cn("font-medium tabular-nums", r.kind === "income" && "text-income")}>{formatMoney(r.kind === "income" ? r.amount : -r.amount, r.currency, { signed: true })}</p>
              <p className="text-xs text-muted-foreground">≈ {formatMoney(r.monthly_cost_base, currency)} в месяц</p>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Действия: ${r.name}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onEdit(r)}>
                  <Pencil /> Редактировать
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => toggle.mutate(r)}>
                  {r.active ? <Pause /> : <Play />} {r.active ? "Приостановить" : "Возобновить"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={() => onDelete(r)}>
                  <Trash2 /> Удалить
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ul>
  );
}

export default function SubscriptionsPage() {
  const me = useMe();
  const currency = me.data?.base_currency ?? "UZS";
  const rules = useRecurring();
  const [tab, setTab] = useState("subs");
  const [dialog, setDialog] = useState<{ open: boolean; rule?: RecurringRule }>({ open: false });
  const [toDelete, setToDelete] = useState<RecurringRule | null>(null);
  const remove = useFinanceMutation((r: RecurringRule) => api(`recurring/${r.id}`, { method: "DELETE" }), { success: "Удалено" });

  const subs = (rules.data ?? []).filter((r) => r.is_subscription);
  const other = (rules.data ?? []).filter((r) => !r.is_subscription);
  const activeSubs = subs.filter((r) => r.active && r.kind === "expense");
  const monthly = activeSubs.reduce((s, r) => s + r.monthly_cost_base, 0);

  return (
    <>
      <PageHeader
        title="Подписки и регулярные операции"
        description="Зарплата, аренда, связь и сервисы по подписке. Проведённые платежи появляются в операциях автоматически."
        actions={
          <Button onClick={() => setDialog({ open: true })}>
            <Plus /> {tab === "subs" ? "Подписка" : "Регулярная операция"}
          </Button>
        }
      />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">Подписки в месяц</p>
          <p className="figure mt-2 text-2xl">{formatMoney(monthly, currency)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">В год</p>
          <p className="figure mt-2 text-2xl">{formatMoney(monthly * 12, currency)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">Активных подписок</p>
          <p className="figure mt-2 text-2xl">{activeSubs.length}</p>
        </Card>
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="subs">Подписки ({subs.length})</TabsTrigger>
          <TabsTrigger value="other">Другие регулярные ({other.length})</TabsTrigger>
        </TabsList>
        {(["subs", "other"] as const).map((key) => {
          const list = key === "subs" ? subs : other;
          return (
            <TabsContent key={key} value={key}>
              <Card>
                {rules.isPending ? (
                  <ListSkeleton rows={4} />
                ) : rules.isError ? (
                  <ErrorState error={rules.error} onRetry={() => rules.refetch()} />
                ) : list.length === 0 ? (
                  <CardContent>
                    <EmptyState
                      icon={Repeat}
                      title={key === "subs" ? "Подписок нет" : "Регулярных операций нет"}
                      description={key === "subs" ? "Добавьте Netflix, Spotify, облако — и увидите, сколько они стоят в год." : "Зарплата, аренда, коммунальные платежи — всё, что повторяется."}
                      action={<Button size="sm" onClick={() => setDialog({ open: true })}><Plus /> Добавить</Button>}
                    />
                  </CardContent>
                ) : (
                  <RuleList rules={list} onEdit={(r) => setDialog({ open: true, rule: r })} onDelete={setToDelete} />
                )}
              </Card>
            </TabsContent>
          );
        })}
      </Tabs>
      <RecurringDialog open={dialog.open} onOpenChange={(open) => setDialog((d) => ({ ...d, open }))} rule={dialog.rule} subscription={dialog.rule ? dialog.rule.is_subscription : tab === "subs"} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Удалить «${toDelete?.name}»?`}
        description="Будущие платежи перестанут появляться. Уже проведённые операции останутся в истории."
        confirmLabel="Удалить"
        loading={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete, { onSuccess: () => setToDelete(null) })}
      />
    </>
  );
}
