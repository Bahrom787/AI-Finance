"use client";

import { ArrowLeftRight, ChevronLeft, ChevronRight, Plus, Search, SlidersHorizontal, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { useAICategorize } from "@/components/ai/ai-hooks";
import { useQuickAdd } from "@/components/layout/quick-add";
import { IconTile } from "@/components/shared/icon";
import { useMonth } from "@/components/shared/month-context";
import { Amount } from "@/components/shared/money";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Badge } from "@/components/ui/misc";
import { Tooltip } from "@/components/ui/menu";
import { useAIStatus, useCategories, useFinanceMutation, useMe, useTransactions, useWallets } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { formatDate, formatMoney, monthLabel, pluralize } from "@/lib/format";
import { monthRange } from "@/lib/month";
import type { Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
const SOURCE_LABEL: Record<Transaction["source"], string> = { manual: "Вручную", csv: "Импорт", recurring: "Регулярный", demo: "Демо" };

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function TransactionsPage() {
  const { month } = useMonth();
  const { openNew, openEdit } = useQuickAdd();
  const me = useMe();
  const currency = me.data?.base_currency ?? "UZS";
  const wallets = useWallets(true);
  const categories = useCategories();
  const ai = useAIStatus();
  const categorize = useAICategorize();

  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [walletId, setWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [period, setPeriod] = useState<"month" | "all">("month");
  const [sort, setSort] = useState("date_desc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false); // mobile only
  const q = useDebounced(search.trim());

  const range = period === "month" ? monthRange(month) : null;
  const params = {
    q: q || undefined,
    kind: kind || undefined,
    wallet_id: walletId || undefined,
    category_id: categoryId && categoryId !== "__none" ? categoryId : undefined,
    uncategorized: categoryId === "__none" || undefined,
    date_from: range?.from,
    date_to: range?.to,
    sort,
    page,
    page_size: PAGE_SIZE,
  };
  const tx = useTransactions(params);

  // Any filter change resets pagination and selection (state adjusted during render, no effect).
  const filterKey = JSON.stringify({ q, kind, walletId, categoryId, period, sort, month });
  const [appliedKey, setAppliedKey] = useState(filterKey);
  if (appliedKey !== filterKey) {
    setAppliedKey(filterKey);
    setPage(1);
    setSelected(new Set());
  }

  const walletMap = useMemo(() => new Map((wallets.data ?? []).map((w) => [w.id, w])), [wallets.data]);
  const categoryMap = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c])), [categories.data]);
  const items = tx.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((tx.data?.total ?? 0) / PAGE_SIZE));
  const filtersActive = Boolean(q || kind || walletId || categoryId);

  const bulkDelete = useFinanceMutation((ids: string[]) => api<{ deleted: number }>("transactions/bulk-delete", { method: "POST", body: { ids } }), {
    success: (r) => `Удалено ${r.deleted} ${pluralize(r.deleted, ["операция", "операции", "операций"])}`,
  });
  const bulkCategory = useFinanceMutation(
    (vars: { ids: string[]; category_id: string }) => api<{ updated: number }>("transactions/bulk-category", { method: "POST", body: vars }),
    { success: (r) => `Категория назначена: ${r.updated}` },
  );

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allOnPage = items.length > 0 && items.every((t) => selected.has(t.id));

  return (
    <>
      <PageHeader
        title="Операции"
        description={period === "month" ? `Доходы и расходы за ${monthLabel(month).toLowerCase()}` : "Вся история операций"}
        actions={
          <>
            {ai.data?.enabled && (
              <Button variant="outline" onClick={() => categorize.mutate(undefined)} loading={categorize.isPending}>
                <Sparkles /> Распределить без категории
              </Button>
            )}
            <Button onClick={() => openNew("expense")}>
              <Plus /> Добавить
            </Button>
          </>
        }
      />

      <Card>
        <div className="grid grid-cols-1 gap-2 border-b p-3 *:min-w-0 sm:grid-cols-2 sm:p-4 lg:grid-cols-[minmax(200px,1.6fr)_repeat(5,minmax(0,1fr))]">
          <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Поиск по описанию</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по описанию" className="pl-9" maxLength={100} />
            </label>
            <Button
              variant="outline"
              size="icon"
              className="relative shrink-0 sm:hidden"
              aria-expanded={filtersOpen}
              aria-controls="tx-filters"
              aria-label="Фильтры"
              onClick={() => setFiltersOpen((o) => !o)}
            >
              <SlidersHorizontal />
              {filtersActive && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary" aria-hidden />}
            </Button>
          </div>
          <div id="tx-filters" className={cn("contents", !filtersOpen && "max-sm:hidden")}>
          <NativeSelect aria-label="Период" value={period} onChange={(e) => setPeriod(e.target.value as "month" | "all")}>
            <option value="month">{monthLabel(month)}</option>
            <option value="all">За всё время</option>
          </NativeSelect>
          <NativeSelect aria-label="Тип" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">Доходы и расходы</option>
            <option value="expense">Только расходы</option>
            <option value="income">Только доходы</option>
          </NativeSelect>
          <NativeSelect aria-label="Кошелёк" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
            <option value="">Все кошельки</option>
            {wallets.data?.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label="Категория" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Все категории</option>
            <option value="__none">Без категории</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.kind === "income" ? "доход" : "расход"})
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label="Сортировка" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="date_desc">Сначала новые</option>
            <option value="date_asc">Сначала старые</option>
            <option value="amount_desc">Сначала крупные</option>
            <option value="amount_asc">Сначала мелкие</option>
          </NativeSelect>
          </div>
        </div>

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-accent/50 px-4 py-2.5 text-sm" role="region" aria-label="Действия с выбранными">
            <span className="font-medium">Выбрано: {selected.size}</span>
            <NativeSelect
              aria-label="Назначить категорию"
              className="h-8 w-auto text-[13px]"
              value=""
              onChange={(e) => e.target.value && bulkCategory.mutate({ ids: [...selected], category_id: e.target.value }, { onSuccess: () => setSelected(new Set()) })}
            >
              <option value="">Назначить категорию…</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.kind === "income" ? "доход" : "расход"})
                </option>
              ))}
            </NativeSelect>
            {ai.data?.enabled && (
              <Button size="sm" variant="outline" loading={categorize.isPending} onClick={() => categorize.mutate([...selected], { onSuccess: () => setSelected(new Set()) })}>
                <Sparkles /> ИИ-категоризация
              </Button>
            )}
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirmBulk(true)}>
              <Trash2 /> Удалить
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>
              <X /> Снять выбор
            </Button>
          </div>
        )}

        {tx.isPending ? (
          <ListSkeleton rows={8} />
        ) : tx.isError ? (
          <ErrorState error={tx.error} onRetry={() => tx.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={ArrowLeftRight}
            title={filtersActive ? "Ничего не найдено" : "Операций пока нет"}
            description={filtersActive ? "Попробуйте изменить фильтры или период." : "Добавьте операцию вручную или импортируйте банковскую выписку."}
            action={
              filtersActive ? (
                <Button variant="outline" size="sm" onClick={() => { setSearch(""); setKind(""); setWalletId(""); setCategoryId(""); }}>
                  Сбросить фильтры
                </Button>
              ) : (
                <Button size="sm" onClick={() => openNew("expense")}>
                  <Plus /> Добавить операцию
                </Button>
              )
            }
          />
        ) : (
          <div className={cn("overflow-x-auto transition-opacity", tx.isFetching && "opacity-60")}>
            <table className="w-full text-sm">
              <caption className="sr-only">Список операций</caption>
              <thead className="hidden border-b text-left text-xs text-muted-foreground md:table-header-group">
                <tr>
                  <th className="w-10 py-2.5 pl-4">
                    <input
                      type="checkbox"
                      aria-label="Выбрать все на странице"
                      className="size-4 accent-[var(--primary)]"
                      checked={allOnPage}
                      onChange={() => setSelected(allOnPage ? new Set() : new Set(items.map((t) => t.id)))}
                    />
                  </th>
                  <th className="py-2.5 font-medium">Описание</th>
                  <th className="py-2.5 font-medium">Категория</th>
                  <th className="hidden py-2.5 font-medium lg:table-cell">Кошелёк</th>
                  <th className="py-2.5 font-medium">Дата</th>
                  <th className="py-2.5 pr-5 text-right font-medium">Сумма</th>
                </tr>
              </thead>
              <tbody>
                {items.map((t) => {
                  const cat = t.category_id ? categoryMap.get(t.category_id) : undefined;
                  const wallet = walletMap.get(t.wallet_id);
                  return (
                    <tr
                      key={t.id}
                      className={cn("group cursor-pointer border-b last:border-0 hover:bg-muted/60", selected.has(t.id) && "bg-accent/40")}
                      onClick={() => openEdit(t)}
                    >
                      <td className="w-8 py-3 pl-3 align-middle sm:w-10 sm:pl-4" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Выбрать ${t.description || "операцию"}`} className="size-4 accent-[var(--primary)]" checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-3">
                          <span className="hidden sm:contents">
                            <IconTile name={cat?.icon ?? "circle-help"} color={cat?.color ?? "#94a3b8"} size="sm" />
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              className="line-clamp-2 text-left font-medium break-words outline-none focus-visible:underline sm:line-clamp-1 sm:max-w-[22rem]"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEdit(t);
                              }}
                            >
                              {t.description || "Без описания"}
                            </button>
                            <p className="text-xs text-muted-foreground md:hidden">
                              {t.transfer_id ? "Перевод" : (cat?.name ?? "Без категории")}, {formatDate(t.date)}
                            </p>
                            {t.source !== "manual" && <span className="hidden text-xs text-muted-foreground md:inline">{SOURCE_LABEL[t.source]}</span>}
                          </div>
                        </div>
                      </td>
                      <td className="hidden py-3 pr-3 md:table-cell">
                        {cat ? (
                          <span className="inline-flex items-center gap-1.5">
                            {cat.name}
                            {t.ai_categorized && (
                              <Tooltip content="Категорию определил ИИ — можно изменить вручную">
                                <span>
                                  <Badge variant="default">
                                    <Sparkles /> ИИ
                                  </Badge>
                                </span>
                              </Tooltip>
                            )}
                          </span>
                        ) : t.transfer_id ? (
                          <Badge variant="default">Перевод</Badge>
                        ) : (
                          <Badge variant="warning">Без категории</Badge>
                        )}
                      </td>
                      <td className="hidden py-3 pr-3 text-muted-foreground lg:table-cell">{wallet?.name ?? "—"}</td>
                      <td className="hidden py-3 pr-3 whitespace-nowrap text-muted-foreground md:table-cell">{formatDate(t.date, period === "all")}</td>
                      <td className="py-3 pr-4 text-right sm:pr-5">
                        <Amount value={t.amount} currency={t.currency} kind={t.kind} />
                        {t.currency !== currency && (
                          <p className="text-xs text-muted-foreground">
                            ≈ {formatMoney(t.amount_base, currency)}
                            {t.rate_approximate && <span className="block">курс приблизительный</span>}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <nav className="flex items-center justify-between gap-3 border-t px-4 py-3 text-sm" aria-label="Страницы">
              <span className="text-muted-foreground">
                {tx.data!.total} {pluralize(tx.data!.total, ["операция", "операции", "операций"])}
              </span>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Предыдущая страница">
                  <ChevronLeft />
                </Button>
                <span className="min-w-16 text-center tabular-nums">
                  {page} из {totalPages}
                </span>
                <Button variant="outline" size="icon-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Следующая страница">
                  <ChevronRight />
                </Button>
              </div>
            </nav>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirmBulk}
        onOpenChange={setConfirmBulk}
        title={`Удалить ${selected.size} ${pluralize(selected.size, ["операцию", "операции", "операций"])}?`}
        description="Балансы кошельков и аналитика пересчитаются. Это действие нельзя отменить."
        confirmLabel="Удалить"
        loading={bulkDelete.isPending}
        onConfirm={() =>
          bulkDelete.mutate([...selected], {
            onSuccess: () => {
              setSelected(new Set());
              setConfirmBulk(false);
            },
          })
        }
      />
    </>
  );
}
