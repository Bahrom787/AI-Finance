"use client";

import { formatCompact, formatMoney } from "@/lib/format";
import type { Currency } from "@/lib/types";

export const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 };

export function compactTick(value: number): string {
  return formatCompact(value);
}

interface TooltipRow {
  label: string;
  value: number;
  color: string;
}

/** Shared tooltip body: text uses text tokens; the colour swatch carries identity. */
export function TooltipCard({ title, rows, currency }: { title: string; rows: TooltipRow[]; currency: Currency }) {
  return (
    <div className="min-w-44 rounded-xl border bg-popover px-3 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-medium text-foreground">{title}</p>
      <ul className="grid grid-cols-1 *:min-w-0 gap-1">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2">
            <span className="size-2.5 rounded-[3px]" style={{ background: r.color }} aria-hidden />
            <span className="text-muted-foreground">{r.label}</span>
            <span className="ml-auto pl-3 font-medium tabular-nums text-foreground">{formatMoney(r.value, currency)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Screen-reader table mirroring a chart (charts are never the only way to read data). */
export function SrTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: (string | number)[][] }) {
  // Wrapped in a div: a <table> ignores width:1px and would widen the page.
  return (
    <div className="sr-only">
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((cell, j) => (
              <td key={j}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

export function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="size-2.5 rounded-[3px]" style={{ background: color }} aria-hidden />
      {label}
    </span>
  );
}
