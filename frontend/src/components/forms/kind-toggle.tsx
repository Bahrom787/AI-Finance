"use client";

import { ArrowDownLeft, ArrowUpRight } from "lucide-react";

import type { Kind } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Segmented income/expense switch (radio semantics). */
export function KindToggle({ value, onChange, disabled }: { value: Kind; onChange: (kind: Kind) => void; disabled?: boolean }) {
  const options: { value: Kind; label: string; icon: typeof ArrowUpRight }[] = [
    { value: "expense", label: "Расход", icon: ArrowUpRight },
    { value: "income", label: "Доход", icon: ArrowDownLeft },
  ];
  return (
    <div role="radiogroup" aria-label="Тип операции" className="grid grid-cols-2 gap-1 rounded-[12px] bg-muted p-1">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex h-9 items-center justify-center gap-1.5 rounded-[9px] text-sm font-medium transition-colors disabled:opacity-50",
              active ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
              active && (o.value === "income" ? "text-income" : "text-expense"),
            )}
          >
            <o.icon className="size-4" aria-hidden /> {o.label}
          </button>
        );
      })}
    </div>
  );
}
