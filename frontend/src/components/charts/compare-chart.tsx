"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatMoney, monthLabel } from "@/lib/format";
import type { Comparison, Currency } from "@/lib/types";

import { AXIS_TICK, compactTick, LegendItem, SrTable, TooltipCard } from "./chart-utils";

/** Month A vs month B by category (horizontal grouped bars, top 8 by absolute change). */
export function CompareChart({ data, currency }: { data: Comparison; currency: Currency }) {
  const rows = data.rows.slice(0, 8);
  const a = monthLabel(data.month_a);
  const b = monthLabel(data.month_b);
  return (
    <figure>
      <div className="mb-3 flex gap-4">
        <LegendItem color="var(--chart-4)" label={a} />
        <LegendItem color="var(--chart-1)" label={b} />
      </div>
      <div style={{ height: Math.max(200, rows.length * 46) }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" barGap={2} barCategoryGap="22%" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid horizontal={false} stroke="var(--grid-line)" />
            <XAxis type="number" tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={compactTick} />
            <YAxis type="category" dataKey="name" tick={AXIS_TICK} axisLine={false} tickLine={false} width={118} />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.6 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TooltipCard
                    title={String(label)}
                    currency={currency}
                    rows={[
                      { label: a, value: Number(payload[0].payload.a), color: "var(--chart-4)" },
                      { label: b, value: Number(payload[0].payload.b), color: "var(--chart-1)" },
                    ]}
                  />
                ) : null
              }
            />
            <Bar dataKey="a" fill="var(--chart-4)" radius={[0, 4, 4, 0]} maxBarSize={14} />
            <Bar dataKey="b" fill="var(--chart-1)" radius={[0, 4, 4, 0]} maxBarSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <SrTable
        caption={`Сравнение расходов: ${a} и ${b}`}
        columns={["Категория", a, b, "Разница"]}
        rows={data.rows.map((r) => [r.name, formatMoney(r.a, currency), formatMoney(r.b, currency), formatMoney(r.diff, currency, { signed: true })])}
      />
    </figure>
  );
}
