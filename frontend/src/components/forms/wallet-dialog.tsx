"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { WalletCard, WALLET_TYPES } from "@/components/dashboard/wallet-card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useFinanceMutation } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { parseAmount, walletSchema, type WalletForm } from "@/lib/schemas";
import type { Currency, Wallet } from "@/lib/types";

import { ColorPicker } from "./pickers";

const EMPTY: WalletForm = { name: "", type: "card", currency: "UZS", initial_balance: "", color: "#2346a8" };

export function WalletDialog({ open, onOpenChange, wallet, baseCurrency }: { open: boolean; onOpenChange: (o: boolean) => void; wallet?: Wallet; baseCurrency: Currency }) {
  const form = useForm<WalletForm>({ resolver: zodResolver(walletSchema), defaultValues: EMPTY });
  const { register, handleSubmit, reset, formState } = form;
  useEffect(() => {
    if (open)
      reset(wallet ? { name: wallet.name, type: wallet.type, currency: wallet.currency, initial_balance: String(wallet.initial_balance), color: wallet.color } : EMPTY);
  }, [open, wallet, reset]);

  const save = useFinanceMutation(
    (v: WalletForm) => {
      const body = { name: v.name, type: v.type, color: v.color, initial_balance: v.initial_balance ? parseAmount(v.initial_balance) : 0 };
      return wallet ? api<Wallet>(`wallets/${wallet.id}`, { method: "PATCH", body }) : api<Wallet>("wallets", { method: "POST", body: { ...body, currency: v.currency } });
    },
    { success: wallet ? "Кошелёк сохранён" : "Кошелёк создан" },
  );

  const v = useWatch({ control: form.control }) as WalletForm;
  const preview: Wallet = {
    id: "preview",
    name: v.name || "Новый кошелёк",
    type: v.type,
    currency: v.currency,
    color: v.color,
    archived: false,
    initial_balance: 0,
    balance: wallet ? wallet.balance - wallet.initial_balance + (parseAmount(v.initial_balance || "0") || 0) : parseAmount(v.initial_balance || "0") || 0,
    balance_base: 0,
    transactions_count: 0,
  };
  const errors = formState.errors;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{wallet ? "Редактировать кошелёк" : "Новый кошелёк"}</DialogTitle>
          <DialogDescription>Карта, наличные, банковский счёт или накопления.</DialogDescription>
        </DialogHeader>
        <WalletCard wallet={preview} baseCurrency={preview.currency} className="mx-auto w-full max-w-[300px]" />
        <form noValidate className="grid gap-4" onSubmit={handleSubmit((values) => save.mutate(values, { onSuccess: () => onOpenChange(false) }))}>
          <Field label="Название" htmlFor="w-name" error={errors.name?.message}>
            <Input id="w-name" maxLength={60} aria-invalid={!!errors.name} {...register("name")} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Тип" htmlFor="w-type">
              <NativeSelect id="w-type" {...register("type")}>
                {Object.entries(WALLET_TYPES).map(([key, t]) => (
                  <option key={key} value={key}>
                    {t.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Валюта" htmlFor="w-currency" hint={wallet ? "Валюту нельзя изменить после создания" : undefined}>
              <NativeSelect id="w-currency" disabled={!!wallet} {...register("currency")}>
                {(["UZS", "USD", "EUR", "RUB"] as const).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field label="Начальный остаток" htmlFor="w-initial" error={errors.initial_balance?.message} hint="Сколько было на счёте до первой операции в приложении">
            <Input id="w-initial" inputMode="decimal" placeholder="0" aria-invalid={!!errors.initial_balance} {...register("initial_balance")} />
          </Field>
          <Controller control={form.control} name="color" render={({ field }) => <ColorPicker value={field.value} onChange={field.onChange} />} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button type="submit" loading={save.isPending}>
              {wallet ? "Сохранить" : "Создать"}
            </Button>
          </DialogFooter>
          <span className="sr-only">Основная валюта: {baseCurrency}</span>
        </form>
      </DialogContent>
    </Dialog>
  );
}
