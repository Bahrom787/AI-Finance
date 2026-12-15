"use client";

import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatDate, formatMoney } from "@/lib/format";
import type { Currency, DailyPoint } from "@/lib/types";

import { AXIS_TICK, compactTick, LegendItem, SrTable, TooltipCard } from "./chart-utils";

/** Cumulative spending through the month, with the overall budget as a reference line. */
export function DailyChart({ data, currency, budget, height = 240 }: { data: DailyPoint[]; currency: Currency; budget?: number; height?: number }) {
  const today = new Date().toISOString().slice(0, 10);
  const rows = data.map((d) => ({ ...d, day: Number(d.date.slice(8)), value: d.date <= today ? d.cumulative_expense : null }));
  return (
    <figure>
      <div className="mb-3 flex flex-wrap gap-4">
        <LegendItem color="var(--chart-1)" label="Расходы нарастающим итогом" />
        {budget ? <LegendItem color="var(--warning)" label="Общий бюджет" /> : null}
      </div>
      <div style={{ height }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
            <defs>
              <linearGradient id="spend-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.22} />
                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--grid-line)" />
            <XAxis dataKey="day" tick={AXIS_TICK} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={18} />
            <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={compactTick} width={52} domain={[0, (max: number) => Math.max(max, budget ?? 0) * 1.05]} />
            {budget ? <ReferenceLine y={budget} stroke="var(--warning)" strokeDasharray="5 4" strokeWidth={1.5} /> : null}
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
              content={({ active, payload }) =>
                active && payload?.length && payload[0].payload.value !== null ? (
                  <TooltipCard
                    title={formatDate(String(payload[0].payload.date))}
                    currency={currency}
                    rows={[
                      { label: "За день", value: Number(payload[0].payload.expense), color: "transparent" },
                      { label: "С начала месяца", value: Number(payload[0].payload.cumulative_expense), color: "var(--chart-1)" },
                    ]}
                  />
                ) : null
              }
            />
            <Area type="monotone" dataKey="value" stroke="var(--chart-1)" strokeWidth={2} fill="url(#spend-fill)" connectNulls={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <SrTable
        caption="Расходы по дням"
        columns={["Дата", "Расход за день", "С начала месяца"]}
        rows={data.filter((d) => d.expense > 0).map((d) => [formatDate(d.date), formatMoney(d.expense, currency), formatMoney(d.cumulative_expense, currency)])}
      />
    </figure>
  );
}
