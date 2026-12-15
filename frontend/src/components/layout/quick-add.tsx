"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

import { TransactionDialog } from "@/components/forms/transaction-dialog";
import type { Kind, Transaction } from "@/lib/types";

interface QuickAddState {
  openNew: (kind?: Kind) => void;
  openEdit: (transaction: Transaction) => void;
}

const QuickAddContext = createContext<QuickAddState | null>(null);

/** One transaction dialog for the whole app: header button, command menu, empty states, rows. */
export function QuickAddProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ open: boolean; kind: Kind; transaction?: Transaction }>({ open: false, kind: "expense" });
  const openNew = useCallback((kind: Kind = "expense") => setState({ open: true, kind }), []);
  const openEdit = useCallback((transaction: Transaction) => setState({ open: true, kind: transaction.kind, transaction }), []);
  const value = useMemo(() => ({ openNew, openEdit }), [openNew, openEdit]);
  return (
    <QuickAddContext.Provider value={value}>
      {children}
      <TransactionDialog
        open={state.open}
        onOpenChange={(open) => setState((s) => ({ ...s, open }))}
        defaultKind={state.kind}
        transaction={state.transaction}
      />
    </QuickAddContext.Provider>
  );
}

export function useQuickAdd(): QuickAddState {
  const ctx = useContext(QuickAddContext);
  if (!ctx) throw new Error("useQuickAdd must be used inside QuickAddProvider");
  return ctx;
}
