"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useFinanceMutation, useWallets } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { todayIso } from "@/lib/month";
import { parseAmount } from "@/lib/schemas";
import type { Wallet } from "@/lib/types";

/**
 * Money moved between two of the user's own wallets. It changes both balances and is neither income
 * nor expense in analytics and budgets. Between currencies the amount that arrived can be entered
 * (the bank's rate); left empty, the rates valid on that date are used.
 */
export function TransferDialog({
  open,
  onOpenChange,
  fromWalletId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fromWalletId?: string;
}) {
  const wallets = useWallets();
  const list = (wallets.data ?? []).filter((w) => !w.archived);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Перевод между кошельками</DialogTitle>
          <DialogDescription>
            Меняет остатки обоих кошельков и не считается ни доходом, ни
            расходом.
          </DialogDescription>
        </DialogHeader>
        {list.length < 2 ? (
          <p className="rounded-xl bg-muted p-4 text-sm">
            Для перевода нужны хотя бы два активных кошелька.
          </p>
        ) : (
          // Mounted when the dialog opens, so every opening starts from an empty form.
          open && (
            <TransferForm
              wallets={list}
              fromWalletId={fromWalletId}
              onDone={() => onOpenChange(false)}
            />
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

function TransferForm({
  wallets: list,
  fromWalletId,
  onDone,
}: {
  wallets: Wallet[];
  fromWalletId?: string;
  onDone: () => void;
}) {
  const first = fromWalletId ?? list[0]?.id ?? "";
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(list.find((w) => w.id !== first)?.id ?? "");
  const [amount, setAmount] = useState("");
  const [arrived, setArrived] = useState("");
  const [day, setDay] = useState(todayIso());
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const source = list.find((w) => w.id === from);
  const target = list.find((w) => w.id === to);
  const crossCurrency = Boolean(
    source && target && source.currency !== target.currency,
  );

  const save = useFinanceMutation(
    (body: Record<string, unknown>) =>
      api("transfers", { method: "POST", body }),
    { success: "Перевод добавлен", error: "Не удалось добавить перевод" },
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = parseAmount(amount);
    const received = arrived.trim() ? parseAmount(arrived) : null;
    if (!from || !to || from === to)
      return setError("Выберите два разных кошелька");
    if (Number.isNaN(value) || value <= 0)
      return setError("Введите сумму больше нуля");
    if (received !== null && (Number.isNaN(received) || received <= 0))
      return setError("Сумма зачисления должна быть больше нуля");
    setError(null);
    save.mutate(
      {
        from_wallet_id: from,
        to_wallet_id: to,
        amount: value,
        date: day,
        description,
        ...(crossCurrency && received !== null ? { to_amount: received } : {}),
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form noValidate className="grid gap-4" onSubmit={submit}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Откуда" htmlFor="tr-from">
          <NativeSelect
            id="tr-from"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          >
            {list.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} · {w.currency}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Куда" htmlFor="tr-to">
          <NativeSelect
            id="tr-to"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          >
            {list.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} · {w.currency}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label={`Сумма${source ? `, ${source.currency}` : ""}`}
          htmlFor="tr-amount"
        >
          <Input
            id="tr-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            className="figure h-11 text-lg"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Дата" htmlFor="tr-date">
          <Input
            id="tr-date"
            type="date"
            className="h-11"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </Field>
      </div>
      {crossCurrency && (
        <Field
          label={`Зачислено, ${target!.currency}`}
          htmlFor="tr-arrived"
          hint="По курсу банка. Если оставить пустым, сумма посчитается по вашим курсам на эту дату."
        >
          <Input
            id="tr-arrived"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Необязательно"
            value={arrived}
            onChange={(e) => setArrived(e.target.value)}
          />
        </Field>
      )}
      <Field label="Описание" htmlFor="tr-description">
        <Input
          id="tr-description"
          maxLength={200}
          placeholder="Например, снял наличные"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Отмена
        </Button>
        <Button type="submit" loading={save.isPending}>
          Добавить перевод
        </Button>
      </DialogFooter>
    </form>
  );
}
