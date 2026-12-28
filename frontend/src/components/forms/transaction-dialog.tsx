"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useCategories, useFinanceMutation, useWallets } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { todayIso } from "@/lib/month";
import { parseAmount, transactionSchema, type TransactionForm } from "@/lib/schemas";
import type { Kind, Transaction } from "@/lib/types";

import { KindToggle } from "./kind-toggle";

export function TransactionDialog({
  open,
  onOpenChange,
  defaultKind,
  transaction,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultKind: Kind;
  transaction?: Transaction;
}) {
  const wallets = useWallets();
  const categories = useCategories();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const editing = Boolean(transaction);
  // A transfer leg: only the texts can change; moving money changes both wallets, so a transfer is deleted and added again.
  const transferLeg = Boolean(transaction?.transfer_id);

  const form = useForm<TransactionForm>({
    resolver: zodResolver(transactionSchema),
    defaultValues: { kind: defaultKind, amount: "", wallet_id: "", category_id: "", date: todayIso(), description: "", note: "" },
  });
  const { register, handleSubmit, reset, setValue, formState } = form;
  const kind = useWatch({ control: form.control, name: "kind" });

  useEffect(() => {
    if (!open) return;
    reset(
      transaction
        ? {
            kind: transaction.kind,
            amount: String(transaction.amount),
            wallet_id: transaction.wallet_id,
            category_id: transaction.category_id ?? "",
            date: transaction.date,
            description: transaction.description,
            note: transaction.note,
          }
        : { kind: defaultKind, amount: "", wallet_id: wallets.data?.[0]?.id ?? "", category_id: "", date: todayIso(), description: "", note: "" },
    );
  }, [open, transaction, defaultKind, reset, wallets.data]);

  const save = useFinanceMutation(
    (values: TransactionForm) => {
      if (transferLeg)
        return api<Transaction>(`transactions/${transaction!.id}`, { method: "PATCH", body: { description: values.description, note: values.note } });
      const body = {
        kind: values.kind,
        amount: parseAmount(values.amount),
        wallet_id: values.wallet_id,
        date: values.date,
        description: values.description,
        note: values.note,
        ...(values.category_id ? { category_id: values.category_id } : editing ? { clear_category: true } : {}),
      };
      return transaction
        ? api<Transaction>(`transactions/${transaction.id}`, { method: "PATCH", body })
        : api<Transaction>("transactions", { method: "POST", body });
    },
    { success: editing ? "Операция сохранена" : "Операция добавлена", error: "Не удалось сохранить операцию" },
  );
  const remove = useFinanceMutation(() => api(`transactions/${transaction!.id}`, { method: "DELETE" }), {
    success: "Операция удалена",
  });

  const available = (categories.data ?? []).filter((c) => c.kind === kind);
  const noWallets = wallets.isSuccess && wallets.data.length === 0;
  const errors = formState.errors;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Редактировать операцию" : "Новая операция"}</DialogTitle>
            <DialogDescription>
              {transferLeg
                ? "Это часть перевода между вашими кошельками. Можно изменить описание и заметку; чтобы изменить сумму, дату или кошельки, удалите перевод и добавьте заново."
                : "Сумма указывается в валюте выбранного кошелька."}
            </DialogDescription>
          </DialogHeader>
          {noWallets ? (
            <div className="rounded-xl bg-muted p-4 text-sm">
              Сначала создайте кошелёк — операции всегда привязаны к счёту или карте.
              <Button asChild size="sm" className="mt-3 w-full" onClick={() => onOpenChange(false)}>
                <Link href="/wallets">Создать кошелёк</Link>
              </Button>
            </div>
          ) : (
            <form
              noValidate
              className="grid gap-4"
              onSubmit={handleSubmit((values) => save.mutate(values, { onSuccess: () => onOpenChange(false) }))}
            >
              <fieldset disabled={transferLeg} className="contents">
              <Controller
                control={form.control}
                name="kind"
                render={({ field }) => (
                  <KindToggle
                    value={field.value}
                    onChange={(k) => {
                      field.onChange(k);
                      setValue("category_id", "");
                    }}
                  />
                )}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Сумма" htmlFor="tx-amount" error={errors.amount?.message}>
                  <Input
                    id="tx-amount"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    className="figure h-11 text-lg"
                    aria-invalid={!!errors.amount}
                    aria-describedby={errors.amount ? "tx-amount-error" : undefined}
                    {...register("amount")}
                  />
                </Field>
                <Field label="Дата" htmlFor="tx-date" error={errors.date?.message}>
                  <Input id="tx-date" type="date" className="h-11" aria-invalid={!!errors.date} {...register("date")} />
                </Field>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Кошелёк" htmlFor="tx-wallet" error={errors.wallet_id?.message}>
                  <NativeSelect id="tx-wallet" aria-invalid={!!errors.wallet_id} {...register("wallet_id")}>
                    <option value="">Выберите…</option>
                    {wallets.data?.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} · {w.currency}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="Категория" htmlFor="tx-category" hint="Можно оставить пустой и распределить позже">
                  <NativeSelect id="tx-category" {...register("category_id")}>
                    <option value="">Без категории</option>
                    {available.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
              </fieldset>
              <Field label="Описание" htmlFor="tx-description" error={errors.description?.message}>
                <Input id="tx-description" placeholder="Например, Korzinka" maxLength={200} {...register("description")} />
              </Field>
              <Field label="Заметка" htmlFor="tx-note" error={errors.note?.message}>
                <Textarea id="tx-note" rows={2} maxLength={1000} {...register("note")} />
              </Field>
              <DialogFooter className="sm:justify-between">
                {editing ? (
                  <Button type="button" variant="ghost" className="text-destructive" onClick={() => setConfirmDelete(true)}>
                    <Trash2 /> Удалить
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                    Отмена
                  </Button>
                  <Button type="submit" loading={save.isPending}>
                    {editing ? "Сохранить" : "Добавить"}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={transferLeg ? "Удалить перевод?" : "Удалить операцию?"}
        description={
          transferLeg
            ? "Удалятся обе части перевода, остатки обоих кошельков пересчитаются. Это действие нельзя отменить."
            : "Операция исчезнет из истории, балансы и аналитика пересчитаются. Это действие нельзя отменить."
        }
        confirmLabel="Удалить"
        loading={remove.isPending}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              setConfirmDelete(false);
              onOpenChange(false);
            },
          })
        }
      />
    </>
  );
}
