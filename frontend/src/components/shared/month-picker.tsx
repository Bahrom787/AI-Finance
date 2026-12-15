"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { monthLabel } from "@/lib/format";
import { currentMonth, shiftMonth } from "@/lib/month";

import { useMonth } from "./month-context";

export function MonthPicker() {
  const { month, setMonth } = useMonth();
  const isCurrent = month === currentMonth();
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Выбор месяца">
      <Button variant="ghost" size="icon-sm" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Предыдущий месяц">
        <ChevronLeft />
      </Button>
      <span className="min-w-[4.75rem] text-center text-sm font-medium tabular-nums sm:min-w-[8.5rem]" aria-live="polite">
        <span className="sm:hidden" aria-hidden>
          {monthLabel(month, true)}
        </span>
        <span className="sr-only sm:not-sr-only">{monthLabel(month)}</span>
      </span>
      <Button variant="ghost" size="icon-sm" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Следующий месяц">
        <ChevronRight />
      </Button>
      {!isCurrent && (
        <Button variant="link" size="sm" className="hidden px-1 sm:inline-flex" onClick={() => setMonth(currentMonth())}>
          Сегодня
        </Button>
      )}
    </div>
  );
}
