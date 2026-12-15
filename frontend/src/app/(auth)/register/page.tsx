"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api";
import { registerSchema } from "@/lib/schemas";

type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", password: "", confirm: "", base_currency: "UZS" },
  });

  const onSubmit = handleSubmit(async ({ name, email, password, base_currency }) => {
    const values = { name, email, password, base_currency };
    setError(null);
    try {
      await api("auth/register", { method: "POST", body: values });
      toast.success("Аккаунт создан", { description: "Добавьте первый кошелёк, чтобы начать." });
      qc.clear();
      router.replace("/wallets");
    } catch (e) {
      setError(errorMessage(e));
    }
  });

  const { errors, isSubmitting } = formState;
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">Регистрация</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Уже есть аккаунт?{" "}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Войдите
        </Link>
      </p>
      <form onSubmit={onSubmit} noValidate className="mt-8 grid gap-4">
        <Field label="Имя" htmlFor="name" error={errors.name?.message}>
          <Input id="name" autoComplete="name" aria-invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="E-mail" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
        </Field>
        <Field label="Пароль" htmlFor="password" error={errors.password?.message} hint="Минимум 8 символов, буквы и цифры">
          <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
        </Field>
        <Field label="Повторите пароль" htmlFor="confirm" error={errors.confirm?.message}>
          <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...register("confirm")} />
        </Field>
        <Field label="Основная валюта" htmlFor="base_currency" hint="В ней показываются итоги и графики. Можно сменить позже.">
          <NativeSelect id="base_currency" {...register("base_currency")}>
            <option value="UZS">UZS — узбекский сум</option>
            <option value="USD">USD — доллар США</option>
            <option value="EUR">EUR — евро</option>
            <option value="RUB">RUB — российский рубль</option>
          </NativeSelect>
        </Field>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" loading={isSubmitting}>
          Создать аккаунт
        </Button>
      </form>
    </div>
  );
}
