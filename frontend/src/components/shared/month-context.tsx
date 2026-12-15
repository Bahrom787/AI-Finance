"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";

import { currentMonth, isValidMonth } from "@/lib/month";

/** Selected reporting month, shared by dashboard/analytics/budgets and remembered per browser. */
const STORAGE_KEY = "sf.month";
const listeners = new Set<() => void>();

function read(): string {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && isValidMonth(stored)) return stored;
  } catch {
    /* storage may be unavailable (private mode, sandboxed iframe) */
  }
  return currentMonth();
}

let memory: string | null = null;

function snapshot(): string {
  memory ??= read();
  return memory;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

interface MonthState {
  month: string;
  setMonth: (month: string) => void;
}

const MonthContext = createContext<MonthState | null>(null);

export function MonthProvider({ children }: { children: React.ReactNode }) {
  const month = useSyncExternalStore(subscribe, snapshot, currentMonth);
  const setMonth = useCallback((value: string) => {
    if (!isValidMonth(value)) return;
    memory = value;
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* ignore */
    }
    listeners.forEach((l) => l());
  }, []);
  const value = useMemo(() => ({ month, setMonth }), [month, setMonth]);
  return <MonthContext.Provider value={value}>{children}</MonthContext.Provider>;
}

export function useMonth(): MonthState {
  const ctx = useContext(MonthContext);
  if (!ctx) throw new Error("useMonth must be used inside MonthProvider");
  return ctx;
}
