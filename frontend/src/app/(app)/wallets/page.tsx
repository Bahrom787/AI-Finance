"use client";

import { Archive, ArchiveRestore, ArrowLeftRight, MoreHorizontal, Pencil, Plus, Trash2, WalletCards } from "lucide-react";
import { useState } from "react";

import { WalletCard } from "@/components/dashboard/wallet-card";
import { TransferDialog } from "@/components/forms/transfer-dialog";
import { WalletDialog } from "@/components/forms/wallet-dialog";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/misc";
import { Switch } from "@/components/ui/switch";
import { useFinanceMutation, useMe, useWallets } from "@/hooks/use-api";
import { api } from "@/lib/api";
import { formatMoney, pluralize } from "@/lib/format";
import type { Wallet } from "@/lib/types";

export default function WalletsPage() {
  const me = useMe();
  const currency = me.data?.base_currency ?? "UZS";
  const [showArchived, setShowArchived] = useState(false);
  const wallets = useWallets(showArchived);
  const [dialog, setDialog] = useState<{ open: boolean; wallet?: Wallet }>({ open: false });
  const [toDelete, setToDelete] = useState<Wallet | null>(null);
  const [transfer, setTransfer] = useState(false);

  const archive = useFinanceMutation((w: Wallet) => api(`wallets/${w.id}`, { method: "PATCH", body: { archived: !w.archived } }), {
    success: "Кошелёк обновлён",
  });
  const remove = useFinanceMutation((w: Wallet) => api(`wallets/${w.id}`, { method: "DELETE", query: { force: true } }), { success: "Кошелёк удалён" });

  const active = (wallets.data ?? []).filter((w) => !w.archived);
  const total = active.reduce((s, w) => s + w.balance_base, 0);

  return (
    <>
      <PageHeader
        title="Кошельки"
        description="Каждый кошелёк ведётся в своей валюте; общий итог пересчитывается по вашим курсам."
        actions={
          <>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Switch checked={showArchived} onCheckedChange={setShowArchived} /> Архивные
            </label>
            <Button variant="outline" onClick={() => setTransfer(true)}>
              <ArrowLeftRight /> Перевод
            </Button>
            <Button onClick={() => setDialog({ open: true })}>
              <Plus /> Новый кошелёк
            </Button>
          </>
        }
      />
      {wallets.isSuccess && active.length > 0 && (
        <p className="mb-5 text-sm text-muted-foreground">
          Итого в активных кошельках: <span className="figure text-base text-foreground">{formatMoney(total, currency)}</span>
        </p>
      )}
      {wallets.isPending ? (
        <div className="grid grid-cols-1 *:min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="aspect-[1.62] rounded-[20px]" />
          ))}
        </div>
      ) : wallets.isError ? (
        <Card>
          <ErrorState error={wallets.error} onRetry={() => wallets.refetch()} />
        </Card>
      ) : wallets.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={WalletCards}
            title="Кошельков пока нет"
            description="Создайте карту, наличные или накопительный счёт в UZS, USD, EUR или RUB."
            action={
              <Button onClick={() => setDialog({ open: true })}>
                <Plus /> Создать кошелёк
              </Button>
            }
          />
        </Card>
      ) : (
        <ul className="grid grid-cols-1 *:min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {wallets.data.map((w) => (
            <li key={w.id}>
              <WalletCard wallet={w} baseCurrency={currency} className="min-w-0">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="absolute right-3 bottom-3 rounded-lg p-1.5 text-white/80 hover:bg-white/15" aria-label={`Действия: ${w.name}`}>
                      <MoreHorizontal className="size-5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setDialog({ open: true, wallet: w })}>
                      <Pencil /> Редактировать
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => archive.mutate(w)}>
                      {w.archived ? <ArchiveRestore /> : <Archive />} {w.archived ? "Вернуть из архива" : "В архив"}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem destructive onSelect={() => setToDelete(w)}>
                      <Trash2 /> Удалить
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </WalletCard>
              <p className="mt-2 px-1 text-xs text-muted-foreground">
                {w.transactions_count} {pluralize(w.transactions_count, ["операция", "операции", "операций"])}
                {w.archived && ", в архиве"}
              </p>
            </li>
          ))}
        </ul>
      )}
      <WalletDialog open={dialog.open} onOpenChange={(open) => setDialog((d) => ({ ...d, open }))} wallet={dialog.wallet} baseCurrency={currency} />
      <TransferDialog open={transfer} onOpenChange={setTransfer} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Удалить «${toDelete?.name}»?`}
        description={
          toDelete?.transactions_count
            ? `Вместе с кошельком удалятся ${toDelete.transactions_count} ${pluralize(toDelete.transactions_count, ["операция", "операции", "операций"])} и его регулярные платежи. Если историю нужно сохранить, отправьте кошелёк в архив.`
            : "Кошелёк будет удалён без возможности восстановления."
        }
        confirmLabel="Удалить навсегда"
        loading={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete, { onSuccess: () => setToDelete(null) })}
      />
    </>
  );
}
