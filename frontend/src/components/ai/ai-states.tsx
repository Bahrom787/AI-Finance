import { KeyRound, Sparkles } from "lucide-react";

import { Skeleton } from "@/components/ui/misc";

export function AINotConfigured({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex gap-3 rounded-xl border border-dashed p-4 text-sm">
      <KeyRound className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <div>
        <p className="font-medium">ИИ-функции не подключены</p>
        {!compact && (
          <p className="mt-1 text-muted-foreground">
            Администратор сервера должен указать <code className="rounded bg-muted px-1 py-0.5 text-xs">OPENROUTER_API_KEY</code> в
            переменных окружения backend. Остальные функции приложения работают без ИИ.
          </p>
        )}
      </div>
    </div>
  );
}

export function AIThinking({ label = "ИИ анализирует ваши данные…" }: { label?: string }) {
  return (
    <div role="status" className="grid gap-2.5">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Sparkles className="size-4 animate-pulse text-primary" aria-hidden /> {label}
      </p>
      <Skeleton className="h-4 w-2/5" />
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-11/12" />
      <Skeleton className="h-3.5 w-4/5" />
    </div>
  );
}

export function AIDisclaimer() {
  return (
    <p className="text-xs text-muted-foreground">
      Ответ сгенерирован ИИ на основе ваших агрегированных данных. Это информационная аналитика, а не финансовая консультация;
      результаты не гарантируются.
    </p>
  );
}
