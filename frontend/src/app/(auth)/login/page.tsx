"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api";
import { nextFromLocation } from "@/lib/auth";
import { loginSchema } from "@/lib/schemas";

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const { register, handleSubmit, formState } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const enter = () => {
    qc.clear();
    router.replace(nextFromLocation());
  };

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await api("auth/login", { method: "POST", body: values });
      enter();
    } catch (e) {
      setError(errorMessage(e));
    }
  });

  const startDemo = async () => {
    setDemoLoading(true);
    try {
      await api("auth/demo", { method: "POST" });
      toast.success("Демо-аккаунт создан", { description: "Данные сгенерированы и помечены как демонстрационные." });
      qc.clear();
      router.replace("/dashboard");
    } catch (e) {
      toast.error("Не удалось открыть демо", { description: errorMessage(e) });
      setDemoLoading(false);
    }
  };

  const { errors, isSubmitting } = formState;
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">Вход</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Нет аккаунта?{" "}
        <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
          Зарегистрируйтесь
        </Link>
      </p>
      <form onSubmit={onSubmit} noValidate className="mt-8 grid gap-4">
        <Field label="E-mail" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
        </Field>
        <Field label="Пароль" htmlFor="password" error={errors.password?.message}>
          <Input id="password" type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register("password")} />
        </Field>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" loading={isSubmitting}>
          Войти
        </Button>
      </form>
      <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> или <span className="h-px flex-1 bg-border" />
      </div>
      <Button variant="outline" size="lg" className="h-auto min-h-11 w-full py-2.5 whitespace-normal" onClick={startDemo} loading={demoLoading}>
        <FlaskConical /> Открыть демо с примерами данных
      </Button>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        Создаётся отдельная песочница на полгода демонстрационных операций.
      </p>
    </div>
  );
}
