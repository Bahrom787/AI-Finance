import { Banknote, CreditCard, Landmark, PiggyBank } from "lucide-react";

import { formatMoney } from "@/lib/format";
import type { Currency, Wallet, WalletType } from "@/lib/types";
import { cn } from "@/lib/utils";

export const WALLET_TYPES: Record<WalletType, { label: string; icon: typeof CreditCard }> = {
  card: { label: "Карта", icon: CreditCard },
  cash: { label: "Наличные", icon: Banknote },
  bank: { label: "Банковский счёт", icon: Landmark },
  savings: { label: "Накопления", icon: PiggyBank },
};

/** A wallet drawn as a physical card: tinted with the wallet colour, glass highlight on top. */
export function WalletCard({ wallet, baseCurrency, className, children }: { wallet: Wallet; baseCurrency: Currency; className?: string; children?: React.ReactNode }) {
  const type = WALLET_TYPES[wallet.type];
  return (
    <article
      className={cn("relative isolate flex aspect-[1.62] min-w-[248px] flex-col justify-between overflow-hidden rounded-[20px] p-5 text-white shadow-[0_18px_40px_-24px_rgb(8_16_40/0.6)] transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-[0_26px_50px_-24px_rgb(8_16_40/0.7)]", wallet.archived && "opacity-60 grayscale", className)}
      style={{ background: `linear-gradient(140deg, ${wallet.color} 0%, color-mix(in oklab, ${wallet.color} 62%, #050a18) 100%)` }}
      aria-label={`${wallet.name}: ${formatMoney(wallet.balance, wallet.currency)}`}
    >
      {/* Light sheen + faint tile pattern: decoration only */}
      <div className="girih absolute inset-0 -z-10 opacity-40 mix-blend-overlay" aria-hidden />
      <div className="absolute -top-16 -right-10 -z-10 size-48 rounded-full bg-white/20 blur-2xl" aria-hidden />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium">{wallet.name}</p>
          <p className="flex items-center gap-1.5 text-xs text-white/75">
            <type.icon className="size-3.5" aria-hidden /> {type.label}
          </p>
        </div>
        <span className="rounded-md bg-white/18 px-2 py-0.5 text-xs font-semibold tracking-wide backdrop-blur-sm">{wallet.currency}</span>
      </div>
      <div>
        <p className={cn("figure leading-none", formatMoney(wallet.balance, wallet.currency).length > 13 ? "text-[21px]" : "text-[26px]")}>
          {formatMoney(wallet.balance, wallet.currency)}
        </p>
        {wallet.currency !== baseCurrency && (
          <p className="mt-1.5 text-xs text-white/75">≈ {formatMoney(wallet.balance_base, baseCurrency)}</p>
        )}
      </div>
      {children}
    </article>
  );
}
