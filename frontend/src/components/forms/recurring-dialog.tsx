"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useCategories, useFinanceMutation, useWallets } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { pluralize } from "@/lib/format";
import { todayIso } from "@/lib/month";
import { parseAmount, recurringSchema, type RecurringForm } from "@/lib/schemas";
import type { RecurringRule } from "@/lib/types";

import { KindToggle } from "./kind-toggle";

const UNIT_FORMS = {
  daily: ["день", "дня", "дней"],
  weekly: ["неделю", "недели", "недель"],
  monthly: ["месяц", "месяца", "месяцев"],
  yearly: ["год", "года", "лет"],
} as const;

export function describeFrequency(rule: Pick<RecurringRule, "frequency" | "interval_count">): string {
  const forms = UNIT_FORMS[rule.frequency];
  if (rule.interval_count === 1) return `${rule.frequency === "weekly" ? "Каждую" : "Каждый"} ${forms[0]}`;
  return `Каждые ${rule.interval_count} ${pluralize(rule.interval_count, [...forms])}`;
}

export function RecurringDialog({ open, onOpenChange, rule, subscription }: { open: boolean; onOpenChange: (o: boolean) => void; rule?: RecurringRule; subscription: boolean }) {
  const wallets = useWallets();
  const categories = useCategories();
  const empty = (): RecurringForm => ({
    name: "",
    kind: "expense",
    amount: "",
    wallet_id: wallets.data?.[0]?.id ?? "",
    category_id: "",
    frequency: "monthly",
    interval_count: "1",
    start_date: todayIso(),
    end_date: "",
    auto_post: true,
    is_subscription: subscription,
  });
  const form = useForm<RecurringForm>({ resolver: zodResolver(recurringSchema), defaultValues: empty() });
  const { register, handleSubmit, reset, formState } = form;
  useEffect(() => {
    if (!open) return;
    reset(
      rule
        ? {
            name: rule.name,
            kind: rule.kind,
            amount: String(rule.amount),
            wallet_id: rule.wallet_id,
            category_id: rule.category_id ?? "",
            frequency: rule.frequency,
            interval_count: String(rule.interval_count),
            start_date: rule.start_date,
            end_date: rule.end_date ?? "",
            auto_post: rule.auto_post,
            is_subscription: rule.is_subscription,
          }
        : empty(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rule]);

  const save = useFinanceMutation(
    (v: RecurringForm) =>
      rule
        ? api(`recurring/${rule.id}`, {
            method: "PATCH",
            body: { name: v.name, amount: parseAmount(v.amount), auto_post: v.auto_post, ...(v.category_id ? { category_id: v.category_id } : {}), ...(v.end_date ? { end_date: v.end_date } : {}) },
          })
        : api("recurring", {
            method: "POST",
            body: { ...v, amount: parseAmount(v.amount), interval_count: Number(v.interval_count), category_id: v.category_id || null, end_date: v.end_date || null },
          }),
    { success: rule ? "Изменения сохранены" : subscription ? "Подписка добавлена" : "Регулярная операция добавлена" },
  );
  const kind = useWatch({ control: form.control, name: "kind" });
  const errors = formState.errors;
  const editing = Boolean(rule);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Редактировать" : subscription ? "Новая подписка" : "Новая регулярная операция"}</DialogTitle>
          <DialogDescription>Автоматически появляется в календаре платежей и, если включено, проводится в день списания.</DialogDescription>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => onOpenChange(false) }))}>
          {!editing && !subscription && <Controller control={form.control} name="kind" render={({ field }) => <KindToggle value={field.value} onChange={field.onChange} />} />}
          <Field label="Название" htmlFor="r-name" error={errors.name?.message}>
            <Input id="r-name" placeholder={subscription ? "Например, Netflix" : "Например, аренда квартиры"} maxLength={80} aria-invalid={!!errors.name} {...register("name")} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Сумма" htmlFor="r-amount" error={errors.amount?.message}>
              <Input id="r-amount" inputMode="decimal" aria-invalid={!!errors.amount} {...register("amount")} />
            </Field>
            <Field label="Кошелёк" htmlFor="r-wallet" error={errors.wallet_id?.message} hint={editing ? "Кошелёк нельзя сменить" : undefined}>
              <NativeSelect id="r-wallet" disabled={editing} {...register("wallet_id")}>
                <option value="">Выберите…</option>
                {wallets.data?.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} · {w.currency}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          {!editing && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1fr_88px]">
              <Field label="Первое списание" htmlFor="r-start" error={errors.start_date?.message}>
                <Input id="r-start" type="date" {...register("start_date")} />
              </Field>
              <Field label="Повторять каждый" htmlFor="r-freq">
                <NativeSelect id="r-freq" {...register("frequency")}>
                  <option value="daily">день</option>
                  <option value="weekly">неделю</option>
                  <option value="monthly">месяц</option>
                  <option value="yearly">год</option>
                </NativeSelect>
              </Field>
              <Field label="Интервал" htmlFor="r-interval" error={errors.interval_count?.message}>
                <Input id="r-interval" inputMode="numeric" {...register("interval_count")} />
              </Field>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Категория" htmlFor="r-cat">
              <NativeSelect id="r-cat" {...register("category_id")}>
                <option value="">Без категории</option>
                {categories.data
                  ?.filter((c) => c.kind === kind)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </NativeSelect>
            </Field>
            <Field label="Окончание (необязательно)" htmlFor="r-end" error={errors.end_date?.message}>
              <Input id="r-end" type="date" {...register("end_date")} />
            </Field>
          </div>
          <Controller
            control={form.control}
            name="auto_post"
            render={({ field }) => (
              <label className="flex items-start gap-3 rounded-xl border p-3 text-sm">
                <Switch checked={field.value} onCheckedChange={field.onChange} className="mt-0.5" />
                <span>
                  <span className="font-medium">Проводить автоматически</span>
                  <span className="block text-muted-foreground">Операция создаётся сама в день списания. Если выключить — отмечайте оплату в календаре.</span>
                </span>
              </label>
            )}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button type="submit" loading={save.isPending}>
              {editing ? "Сохранить" : "Добавить"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
