"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatMoney, monthLabel } from "@/lib/format";
import type { Currency, MonthTotals } from "@/lib/types";

import { AXIS_TICK, compactTick, LegendItem, SrTable, TooltipCard } from "./chart-utils";

/** Income vs expense per month: grouped bars on one axis. */
export function CashflowChart({ data, currency, height = 240 }: { data: MonthTotals[]; currency: Currency; height?: number }) {
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.month, true) }));
  return (
    <figure>
      <div className="mb-3 flex gap-4">
        <LegendItem color="var(--income)" label="Доходы" />
        <LegendItem color="var(--expense)" label="Расходы" />
      </div>
      <div style={{ height }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid-line)" />
            <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} />
            <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={compactTick} width={52} />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.6 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TooltipCard
                    title={String(label)}
                    currency={currency}
                    rows={[
                      { label: "Доходы", value: Number(payload[0].payload.income), color: "var(--income)" },
                      { label: "Расходы", value: Number(payload[0].payload.expense), color: "var(--expense)" },
                      { label: "Баланс", value: Number(payload[0].payload.net), color: "transparent" },
                    ]}
                  />
                ) : null
              }
            />
            <Bar dataKey="income" fill="var(--income)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="expense" fill="var(--expense)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <SrTable
        caption="Доходы и расходы по месяцам"
        columns={["Месяц", "Доходы", "Расходы", "Баланс"]}
        rows={data.map((d) => [monthLabel(d.month), formatMoney(d.income, currency), formatMoney(d.expense, currency), formatMoney(d.net, currency)])}
      />
    </figure>
  );
}
