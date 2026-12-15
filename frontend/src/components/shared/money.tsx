import { formatMoney } from "@/lib/format";
import type { Currency, Kind } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Amount with direction colouring: income turquoise "+", expense pomegranate "−". */
export function Amount({ value, currency, kind, className }: { value: number; currency: Currency; kind: Kind; className?: string }) {
  return (
    <span className={cn("font-medium tabular-nums whitespace-nowrap", kind === "income" ? "text-income" : "text-foreground", className)}>
      {formatMoney(kind === "income" ? value : -value, currency, { signed: true })}
    </span>
  );
}

export function Delta({ value, inverse = false, className }: { value: number | null; inverse?: boolean; className?: string }) {
  if (value === null || !Number.isFinite(value)) return <span className={cn("text-xs text-muted-foreground", className)}>нет данных</span>;
  const good = inverse ? value <= 0 : value >= 0;
  return (
    <span className={cn("text-xs font-medium tabular-nums", good ? "text-income" : "text-expense", className)}>
      {value > 0 ? "+" : value < 0 ? "−" : ""}
      {Math.abs(value).toFixed(Math.abs(value) < 10 ? 1 : 0)}% к прошлому месяцу
    </span>
  );
}
