"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Monitor, Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { setEffectsPreference, useEffectsLevel, useEffectsPreference, type EffectsPreference } from "@/components/effects/effects-level";
import { PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/misc";
import { useFinanceMutation, useMe, useRates } from "@/hooks/use-api";
import { api, errorMessage } from "@/lib/api";
import { formatDate, formatNumber } from "@/lib/format";
import { todayIso } from "@/lib/month";
import { parseAmount, passwordRule } from "@/lib/schemas";
import type { Rate, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const RATE_LABEL: Record<Rate["currency"], string> = { USD: "Доллар США", EUR: "Евро", RUB: "Российский рубль" };

function RateRow({ rate }: { rate: Rate }) {
  const [value, setValue] = useState(String(rate.rate_to_uzs));
  const [from, setFrom] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const save = useFinanceMutation(
    (v: number) => api("rates", { method: "PUT", body: { currency: rate.currency, rate_to_uzs: v, valid_from: from } }),
    { success: `Курс ${rate.currency} сохранён` },
  );
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = parseAmount(value.replace(/(\.\d{6})\d+$/, "$1"));
    if (Number.isNaN(v) || v <= 0) return setError("Введите положительное число");
    setError(null);
    save.mutate(v);
  };
  const id = `rate-${rate.currency}`;
  return (
    <form onSubmit={submit} noValidate className="grid gap-1.5 sm:grid-cols-[1fr_180px_160px_auto] sm:items-end sm:gap-3">
      <div>
        <p className="text-sm font-medium">
          1 {rate.currency} <span className="font-normal text-muted-foreground">— {RATE_LABEL[rate.currency]}</span>
        </p>
        <p className="text-xs text-muted-foreground">{rate.updated_at ? `Обновлён ${formatDate(rate.updated_at.slice(0, 10), true)}` : "Значение по умолчанию"}</p>
      </div>
      <div className="relative">
        <label htmlFor={id} className="sr-only">
          Курс {rate.currency} в сумах
        </label>
        <Input id={id} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="pr-12" aria-invalid={!!error} />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">UZS</span>
      </div>
      <div>
        <label htmlFor={`${id}-from`} className="sr-only">
          Действует с
        </label>
        <Input id={`${id}-from`} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-describedby={`${id}-from-hint`} />
      </div>
      <Button type="submit" variant="outline" loading={save.isPending}>
        Сохранить
      </Button>
      <p id={`${id}-from-hint`} className="text-xs text-muted-foreground sm:col-span-4">
        Действует с выбранного дня. Операции до этой даты сохраняют прежний курс.
        {rate.approximate && " Сейчас используется начальный или перенесённый курс, он приблизительный: проверьте его и сохраните."}
      </p>
      {error && <p className="text-xs text-destructive sm:col-span-4">{error}</p>}
    </form>
  );
}

function NameForm({ initial, saving, onSave }: { initial: string; saving: boolean; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial);
  return (
    <form
      noValidate
      className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave(name.trim());
      }}
    >
      <Field label="Имя" htmlFor="s-name" error={!name.trim() ? "Имя не может быть пустым" : undefined}>
        <Input id="s-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Button type="submit" variant="outline" loading={saving} disabled={!name.trim()}>
        Сохранить имя
      </Button>
    </form>
  );
}

const passwordSchema = z
  .object({ current_password: z.string().min(1, "Введите текущий пароль"), new_password: passwordRule, confirm: z.string() })
  .refine((d) => d.new_password === d.confirm, { path: ["confirm"], message: "Пароли не совпадают" });

export default function SettingsPage() {
  const me = useMe();
  const rates = useRates();
  const qc = useQueryClient();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const effectsPref = useEffectsPreference();
  const effectsLevel = useEffectsLevel();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const profile = useFinanceMutation((body: Partial<Pick<User, "name" | "base_currency">>) => api<User>("auth/me", { method: "PATCH", body }), {
    success: "Профиль сохранён",
  });
  const pwd = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema), defaultValues: { current_password: "", new_password: "", confirm: "" } });

  const onPassword = pwd.handleSubmit(async ({ current_password, new_password }) => {
    try {
      await api("auth/password", { method: "POST", body: { current_password, new_password } });
      toast.success("Пароль изменён", { description: "Другие сеансы завершены." });
      pwd.reset();
    } catch (e) {
      toast.error("Пароль не изменён", { description: errorMessage(e) });
    }
  });

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await api("auth/me", { method: "DELETE" });
      qc.clear();
      router.replace("/register");
    } catch (e) {
      toast.error("Аккаунт не удалён", { description: errorMessage(e) });
      setDeleting(false);
    }
  };

  const effectOptions: { value: EffectsPreference; label: string; hint: string }[] = [
    { value: "auto", label: "Автоматически", hint: "По возможностям устройства" },
    { value: "full", label: "Полные", hint: "Живые шейдерные фоны и жидкое стекло" },
    { value: "lite", label: "Облегчённые", hint: "Без постоянной анимации" },
    { value: "static", label: "Статичные", hint: "Без WebGL, экономит батарею" },
  ];

  return (
    <>
      <PageHeader title="Настройки" />
      <div className="grid max-w-3xl gap-4">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Профиль</CardTitle>
              <CardDescription>{me.data?.is_demo ? "Демо-аккаунт" : me.data?.email}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4">
            {!me.data ? (
              <Skeleton className="h-24" />
            ) : (
              <>
                <NameForm key={me.data.name} initial={me.data.name} saving={profile.isPending && !!profile.variables?.name} onSave={(name) => profile.mutate({ name })} />
                <Field label="Основная валюта" htmlFor="s-currency" hint="В ней считаются итоги, бюджеты и графики">
                  <NativeSelect id="s-currency" value={me.data.base_currency} onChange={(e) => profile.mutate({ base_currency: e.target.value as User["base_currency"] })}>
                    <option value="UZS">UZS — узбекский сум</option>
                    <option value="USD">USD — доллар США</option>
                    <option value="EUR">EUR — евро</option>
                    <option value="RUB">RUB — российский рубль</option>
                  </NativeSelect>
                </Field>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Курсы валют</CardTitle>
              <CardDescription>Указываются вручную: сколько сумов стоит 1 единица валюты. Каждая операция пересчитывается по курсу на свою дату, остатки кошельков — по сегодняшнему.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-5">
            {rates.isPending ? <Skeleton className="h-32" /> : rates.data?.map((r) => <RateRow key={`${r.currency}-${r.rate_to_uzs}`} rate={r} />)}
            {rates.data && (
              <p className="text-xs text-muted-foreground">
                Например: 100 USD ≈ {formatNumber(100 * rates.data.find((r) => r.currency === "USD")!.rate_to_uzs)} UZS. Курсы не загружаются из интернета.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Оформление</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5">
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium">Тема</legend>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Тема">
                {[
                  { v: "light", l: "Светлая", i: Sun },
                  { v: "dark", l: "Тёмная", i: Moon },
                  { v: "system", l: "Системная", i: Monitor },
                ].map((o) => (
                  <button
                    key={o.v}
                    role="radio"
                    aria-checked={theme === o.v}
                    onClick={() => setTheme(o.v)}
                    className={cn("flex items-center justify-center gap-2 rounded-xl border p-3 text-sm hover:bg-muted/60", theme === o.v && "border-primary bg-accent/60 font-medium")}
                  >
                    <o.i className="size-4" aria-hidden /> {o.l}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-[13px] font-medium">Визуальные эффекты</legend>
              <p className="mb-2 text-xs text-muted-foreground">
                Сейчас: {effectsLevel === "full" ? "полные" : effectsLevel === "lite" ? "облегчённые" : "статичные"}. При включённом «Уменьшении движения» в системе анимации не запускаются.
              </p>
              <div className="grid gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Визуальные эффекты">
                {effectOptions.map((o) => (
                  <button
                    key={o.value}
                    role="radio"
                    aria-checked={effectsPref === o.value}
                    onClick={() => setEffectsPreference(o.value)}
                    className={cn("rounded-xl border p-3 text-left hover:bg-muted/60", effectsPref === o.value && "border-primary bg-accent/60")}
                  >
                    <span className="block text-sm font-medium">{o.label}</span>
                    <span className="block text-xs text-muted-foreground">{o.hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          </CardContent>
        </Card>

        {!me.data?.is_demo && (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Пароль</CardTitle>
                <CardDescription>После смены все другие сеансы будут завершены.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form noValidate onSubmit={onPassword} className="grid gap-3 sm:grid-cols-3">
                <Field label="Текущий" htmlFor="p-cur" error={pwd.formState.errors.current_password?.message}>
                  <Input id="p-cur" type="password" autoComplete="current-password" {...pwd.register("current_password")} />
                </Field>
                <Field label="Новый" htmlFor="p-new" error={pwd.formState.errors.new_password?.message}>
                  <Input id="p-new" type="password" autoComplete="new-password" {...pwd.register("new_password")} />
                </Field>
                <Field label="Повторите" htmlFor="p-conf" error={pwd.formState.errors.confirm?.message}>
                  <Input id="p-conf" type="password" autoComplete="new-password" {...pwd.register("confirm")} />
                </Field>
                <Button type="submit" variant="outline" className="sm:col-start-3" loading={pwd.formState.isSubmitting}>
                  Изменить пароль
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        <Card className="border-destructive/30">
          <CardHeader>
            <div>
              <CardTitle>Удаление аккаунта</CardTitle>
              <CardDescription>Удаляет кошельки, операции, бюджеты, цели и отчёты ИИ без возможности восстановления.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Button variant="destructive" onClick={() => setConfirmDelete(true)}>
              Удалить аккаунт
            </Button>
          </CardContent>
        </Card>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Удалить аккаунт навсегда?"
        description="Все ваши финансовые данные будут удалены. Отменить это действие нельзя."
        confirmLabel="Удалить аккаунт"
        loading={deleting}
        onConfirm={deleteAccount}
      />
    </>
  );
}
