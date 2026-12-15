"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { IconTile } from "@/components/shared/icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useFinanceMutation } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { categorySchema, type CategoryForm } from "@/lib/schemas";
import type { Category, Kind } from "@/lib/types";

import { KindToggle } from "./kind-toggle";
import { ColorPicker, IconPicker } from "./pickers";

export function CategoryDialog({ open, onOpenChange, category, defaultKind = "expense" }: { open: boolean; onOpenChange: (o: boolean) => void; category?: Category; defaultKind?: Kind }) {
  const form = useForm<CategoryForm>({ resolver: zodResolver(categorySchema), defaultValues: { name: "", kind: defaultKind, icon: "circle", color: "#2346a8" } });
  const { register, handleSubmit, reset, formState } = form;
  useEffect(() => {
    if (open) reset(category ? { name: category.name, kind: category.kind, icon: category.icon, color: category.color } : { name: "", kind: defaultKind, icon: "shopping-cart", color: "#2346a8" });
  }, [open, category, defaultKind, reset]);

  const save = useFinanceMutation(
    (v: CategoryForm) =>
      category
        ? api(`categories/${category.id}`, { method: "PATCH", body: { name: v.name, icon: v.icon, color: v.color } })
        : api("categories", { method: "POST", body: v }),
    { success: category ? "Категория сохранена" : "Категория создана" },
  );
  const icon = useWatch({ control: form.control, name: "icon" });
  const color = useWatch({ control: form.control, name: "color" });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? "Редактировать категорию" : "Новая категория"}</DialogTitle>
          <DialogDescription>Категории помогают видеть структуру доходов и расходов.</DialogDescription>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => onOpenChange(false) }))}>
          {!category && <Controller control={form.control} name="kind" render={({ field }) => <KindToggle value={field.value} onChange={field.onChange} />} />}
          <div className="flex items-end gap-3">
            <IconTile name={icon} color={color} size="lg" />
            <Field label="Название" htmlFor="c-name" error={formState.errors.name?.message} className="flex-1">
              <Input id="c-name" maxLength={50} aria-invalid={!!formState.errors.name} {...register("name")} />
            </Field>
          </div>
          <Controller control={form.control} name="icon" render={({ field }) => <IconPicker value={field.value} onChange={field.onChange} color={color} />} />
          <Controller control={form.control} name="color" render={({ field }) => <ColorPicker value={field.value} onChange={field.onChange} />} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button type="submit" loading={save.isPending}>
              {category ? "Сохранить" : "Создать"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
