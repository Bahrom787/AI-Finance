"use client";

import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import { IconTile } from "@/components/shared/icon";
import { formatMoney, formatPercent } from "@/lib/format";
import type { CategoryTotal, Currency } from "@/lib/types";
import { cn } from "@/lib/utils";

import { TooltipCard } from "./chart-utils";

const MAX_SLICES = 6;

/** Fold the long tail into "Другое" so the donut never needs more than 7 colours. */
export function foldCategories(items: CategoryTotal[]): CategoryTotal[] {
  if (items.length <= MAX_SLICES + 1) return items;
  const head = items.slice(0, MAX_SLICES);
  const tail = items.slice(MAX_SLICES);
  const total = tail.reduce((s, i) => s + i.total, 0);
  return [
    ...head,
    {
      category_id: "__other",
      name: `Другое (${tail.length})`,
      color: "#94a3b8",
      icon: "ellipsis",
      total,
      share: tail.reduce((s, i) => s + i.share, 0),
      count: tail.reduce((s, i) => s + i.count, 0),
    },
  ];
}

export function CategoryDonut({ items, currency, compact = false }: { items: CategoryTotal[]; currency: Currency; compact?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const data = foldCategories(items);
  const total = items.reduce((s, i) => s + i.total, 0);
  const focus = active !== null ? data[active] : null;

  return (
    <div className={cn("grid grid-cols-1 items-center gap-5 *:min-w-0", !compact && "sm:grid-cols-[200px_minmax(0,1fr)]")}>
      <div className="relative mx-auto size-[190px]" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="total"
              nameKey="name"
              innerRadius={62}
              outerRadius={92}
              paddingAngle={1.5}
              cornerRadius={4}
              stroke="var(--card)"
              strokeWidth={2}
              onMouseEnter={(_, i) => setActive(i)}
              onMouseLeave={() => setActive(null)}
              isAnimationActive={false}
            >
              {data.map((d, i) => (
                <Cell key={d.category_id ?? "none"} fill={d.color} opacity={active === null || active === i ? 1 : 0.35} />
              ))}
            </Pie>
            <Tooltip
              content={({ active: a, payload }) =>
                a && payload?.length ? (
                  <TooltipCard
                    title={String(payload[0].name)}
                    currency={currency}
                    rows={[{ label: `${formatPercent(Number(payload[0].payload.share), 1)} расходов`, value: Number(payload[0].value), color: String(payload[0].payload.color) }]}
                  />
                ) : null
              }
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span className="text-[11px] text-muted-foreground">{focus ? focus.name : "Всего"}</span>
          <span className="figure max-w-[112px] text-[13px] leading-tight">{formatMoney(focus ? focus.total : total, currency, { compact: true })}</span>
        </div>
      </div>
      <ul className="grid grid-cols-1 *:min-w-0 gap-1.5" aria-label="Расходы по категориям">
        {data.slice(0, compact ? 5 : undefined).map((d, i) => (
          <li
            key={d.category_id ?? "none"}
            className={cn("flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-sm transition-colors", active === i && "bg-muted")}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
          >
            <IconTile name={d.icon} color={d.color} size="sm" />
            <span className="min-w-0 flex-1 truncate">{d.name}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{formatPercent(d.share, 1)}</span>
            <span className="shrink-0 text-right font-medium whitespace-nowrap tabular-nums">{formatMoney(d.total, currency)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
