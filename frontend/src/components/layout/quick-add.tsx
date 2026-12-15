"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useMemo, useState } from "react";

import type { Kind, Transaction } from "@/lib/types";

interface QuickAddState {
  openNew: (kind?: Kind) => void;
  openEdit: (transaction: Transaction) => void;
}

const QuickAddContext = createContext<QuickAddState | null>(null);

// The form stack (react-hook-form + zod + resolvers) is fetched on the first open, not with every page.
const TransactionDialog = dynamic(() => import("@/components/forms/transaction-dialog").then((m) => m.TransactionDialog), { ssr: false });

/** One transaction dialog for the whole app: header button, command menu, empty states, rows. */
export function QuickAddProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ open: boolean; kind: Kind; transaction?: Transaction }>({ open: false, kind: "expense" });
  const [used, setUsed] = useState(false);
  const openNew = useCallback((kind: Kind = "expense") => {
    setUsed(true);
    setState({ open: true, kind });
  }, []);
  const openEdit = useCallback((transaction: Transaction) => {
    setUsed(true);
    setState({ open: true, kind: transaction.kind, transaction });
  }, []);
  const value = useMemo(() => ({ openNew, openEdit }), [openNew, openEdit]);
  return (
    <QuickAddContext.Provider value={value}>
      {children}
      {used && (
        <TransactionDialog
          open={state.open}
          onOpenChange={(open) => setState((s) => ({ ...s, open }))}
          defaultKind={state.kind}
          transaction={state.transaction}
        />
      )}
    </QuickAddContext.Provider>
  );
}

export function useQuickAdd(): QuickAddState {
  const ctx = useContext(QuickAddContext);
  if (!ctx) throw new Error("useQuickAdd must be used inside QuickAddProvider");
  return ctx;
}
