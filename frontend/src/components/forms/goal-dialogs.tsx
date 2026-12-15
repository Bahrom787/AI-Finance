"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { KindToggle } from "@/components/forms/kind-toggle";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useFinanceMutation } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { goalSchema, parseAmount, type GoalForm } from "@/lib/schemas";
import type { Goal } from "@/lib/types";

import { ColorPicker, IconPicker } from "./pickers";

const EMPTY: GoalForm = { name: "", target_amount: "", saved_amount: "", currency: "UZS", deadline: "", icon: "target", color: "#0b968f" };

export function GoalDialog({ open, onOpenChange, goal }: { open: boolean; onOpenChange: (o: boolean) => void; goal?: Goal }) {
  const form = useForm<GoalForm>({ resolver: zodResolver(goalSchema), defaultValues: EMPTY });
  const { register, handleSubmit, reset, formState } = form;
  const color = useWatch({ control: form.control, name: "color" });
  useEffect(() => {
    if (open)
      reset(
        goal
          ? { name: goal.name, target_amount: String(goal.target_amount), saved_amount: String(goal.saved_amount), currency: goal.currency, deadline: goal.deadline ?? "", icon: goal.icon, color: goal.color }
          : EMPTY,
      );
  }, [open, goal, reset]);
  const save = useFinanceMutation(
    (v: GoalForm) => {
      if (goal)
        return api(`goals/${goal.id}`, {
          method: "PATCH",
          body: { name: v.name, target_amount: parseAmount(v.target_amount), icon: v.icon, color: v.color, ...(v.deadline ? { deadline: v.deadline } : { clear_deadline: true }) },
        });
      return api("goals", {
        method: "POST",
        body: { name: v.name, target_amount: parseAmount(v.target_amount), saved_amount: v.saved_amount ? parseAmount(v.saved_amount) : 0, currency: v.currency, deadline: v.deadline || null, icon: v.icon, color: v.color },
      });
    },
    { success: goal ? "Цель сохранена" : "Цель создана" },
  );
  const errors = formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{goal ? "Редактировать цель" : "Новая цель"}</DialogTitle>
          <DialogDescription>Укажите сумму и срок — приложение посчитает, сколько откладывать в месяц.</DialogDescription>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => onOpenChange(false) }))}>
          <Field label="Название" htmlFor="g-name" error={errors.name?.message}>
            <Input id="g-name" placeholder="Например, отпуск в Самарканде" maxLength={80} aria-invalid={!!errors.name} {...register("name")} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_120px]">
            <Field label="Сколько нужно" htmlFor="g-target" error={errors.target_amount?.message}>
              <Input id="g-target" inputMode="decimal" aria-invalid={!!errors.target_amount} {...register("target_amount")} />
            </Field>
            <Field label="Валюта" htmlFor="g-currency">
              <NativeSelect id="g-currency" disabled={!!goal} {...register("currency")}>
                {(["UZS", "USD", "EUR", "RUB"] as const).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {!goal && (
              <Field label="Уже накоплено" htmlFor="g-saved" error={errors.saved_amount?.message}>
                <Input id="g-saved" inputMode="decimal" placeholder="0" {...register("saved_amount")} />
              </Field>
            )}
            <Field label="Срок (необязательно)" htmlFor="g-deadline" error={errors.deadline?.message}>
              <Input id="g-deadline" type="date" {...register("deadline")} />
            </Field>
          </div>
          <Controller control={form.control} name="icon" render={({ field }) => <IconPicker value={field.value} onChange={field.onChange} color={color} />} />
          <Controller control={form.control} name="color" render={({ field }) => <ColorPicker value={field.value} onChange={field.onChange} />} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button type="submit" loading={save.isPending}>
              {goal ? "Сохранить" : "Создать цель"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ContributeDialog({ goal, onOpenChange }: { goal: Goal | null; onOpenChange: (o: boolean) => void }) {
  // State resets because the parent remounts this dialog with key={goal.id}.
  const [mode, setMode] = useState<"income" | "expense">("income");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useFinanceMutation(
    (value: number) => api(`goals/${goal!.id}/contribute`, { method: "POST", body: { amount: value } }),
    { success: mode === "income" ? "Цель пополнена" : "Сумма снята с цели" },
  );
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = parseAmount(amount);
    if (Number.isNaN(value) || value <= 0) return setError("Введите сумму больше нуля");
    if (mode === "expense" && goal && value > goal.saved_amount) return setError(`Накоплено только ${formatMoney(goal.saved_amount, goal.currency)}`);
    setError(null);
    save.mutate(mode === "income" ? value : -value, { onSuccess: () => onOpenChange(false) });
  };
  return (
    <Dialog open={!!goal} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{goal?.name}</DialogTitle>
          <DialogDescription>
            Накоплено {goal && formatMoney(goal.saved_amount, goal.currency)} из {goal && formatMoney(goal.target_amount, goal.currency)}
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="grid gap-4">
          <KindToggle value={mode} onChange={setMode} />
          <p className="-mt-2 text-xs text-muted-foreground">«Доход» — пополнить цель, «Расход» — снять сумму. Балансы кошельков не меняются.</p>
          <Field label={`Сумма, ${goal?.currency}`} htmlFor="contrib" error={error ?? undefined}>
            <Input id="contrib" inputMode="decimal" autoFocus className="figure text-lg" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!error} />
          </Field>
          <Button type="submit" loading={save.isPending}>
            {mode === "income" ? "Пополнить" : "Снять"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
