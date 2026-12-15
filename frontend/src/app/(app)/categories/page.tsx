"use client";

import { Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { useState } from "react";

import { CategoryDialog } from "@/components/forms/category-dialog";
import { IconTile } from "@/components/shared/icon";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useCategories, useFinanceMutation } from "@/hooks/use-api";
import { api } from "@/lib/api";
import type { Category, Kind } from "@/lib/types";

export default function CategoriesPage() {
  const categories = useCategories();
  const [dialog, setDialog] = useState<{ open: boolean; category?: Category; kind: Kind }>({ open: false, kind: "expense" });
  const [toDelete, setToDelete] = useState<Category | null>(null);
  const remove = useFinanceMutation((c: Category) => api(`categories/${c.id}`, { method: "DELETE" }), { success: "Категория удалена" });

  const groups: { kind: Kind; title: string }[] = [
    { kind: "expense", title: "Расходы" },
    { kind: "income", title: "Доходы" },
  ];

  return (
    <>
      <PageHeader title="Категории" description="Свои названия, иконки и цвета. Удалённая категория не удаляет операции — они станут «Без категории»." />
      {categories.isPending ? (
        <Card>
          <ListSkeleton rows={6} />
        </Card>
      ) : categories.isError ? (
        <Card>
          <ErrorState error={categories.error} onRetry={() => categories.refetch()} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 *:min-w-0 items-start gap-4 lg:grid-cols-2">
          {groups.map((g) => {
            const items = categories.data.filter((c) => c.kind === g.kind);
            return (
              <Card key={g.kind}>
                <CardHeader className="pb-2">
                  <CardTitle>
                    {g.title} <span className="font-normal text-muted-foreground">{items.length}</span>
                  </CardTitle>
                  <Button size="sm" variant="outline" onClick={() => setDialog({ open: true, kind: g.kind })}>
                    <Plus /> Добавить
                  </Button>
                </CardHeader>
                {items.length === 0 ? (
                  <EmptyState icon={Tags} title="Категорий нет" description="Добавьте первую категорию." />
                ) : (
                  <ul className="px-3 pb-3">
                    {items.map((c) => (
                      <li key={c.id} className="group flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/60">
                        <IconTile name={c.icon} color={c.color} />
                        <span className="flex-1 text-sm font-medium">{c.name}</span>
                        <Button variant="ghost" size="icon-sm" aria-label={`Изменить ${c.name}`} onClick={() => setDialog({ open: true, category: c, kind: c.kind })}>
                          <Pencil />
                        </Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Удалить ${c.name}`} className="text-muted-foreground hover:text-destructive" onClick={() => setToDelete(c)}>
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}
      <CategoryDialog open={dialog.open} onOpenChange={(open) => setDialog((d) => ({ ...d, open }))} category={dialog.category} defaultKind={dialog.kind} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Удалить категорию «${toDelete?.name}»?`}
        description="Операции останутся, но будут без категории. Бюджеты по этой категории удалятся."
        confirmLabel="Удалить"
        loading={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete, { onSuccess: () => setToDelete(null) })}
      />
    </>
  );
}
