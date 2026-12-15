"use client";

import { Check } from "lucide-react";

import { DynamicIcon, ICON_NAMES } from "@/components/shared/icon";
import { cn } from "@/lib/utils";

export const SWATCHES = ["#2346a8", "#6366f1", "#8b5cf6", "#ec4899", "#e0435b", "#f97316", "#e9a23b", "#84cc16", "#22c55e", "#0b968f", "#06b6d4", "#0ea5e9", "#64748b"];

export function ColorPicker({ value, onChange, label = "Цвет" }: { value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            aria-label={c}
            onClick={() => onChange(c)}
            className="grid size-7 place-items-center rounded-full ring-offset-2 ring-offset-popover transition-transform hover:scale-110 aria-checked:ring-2 aria-checked:ring-foreground/60"
            style={{ background: c }}
          >
            {value === c && <Check className="size-3.5 text-white" aria-hidden />}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function IconPicker({ value, onChange, color }: { value: string; onChange: (v: string) => void; color: string }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-medium">Иконка</legend>
      <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-10" role="radiogroup" aria-label="Иконка">
        {ICON_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={value === name}
            aria-label={name}
            onClick={() => onChange(name)}
            className={cn("grid aspect-square place-items-center rounded-lg border border-transparent text-muted-foreground hover:bg-muted", value === name && "border-current")}
            style={value === name ? { color, background: `${color}1f` } : undefined}
          >
            <DynamicIcon name={name} className="size-4" />
          </button>
        ))}
      </div>
    </fieldset>
  );
}
