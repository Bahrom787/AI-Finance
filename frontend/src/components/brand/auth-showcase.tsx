"use client";

import { ShaderBackdrop } from "@/components/effects/shader-backdrop";
import { LiquidGlass } from "@/components/effects/liquid-glass";
import { BrowserOnly } from "@/components/shared/browser-only";

import { LiquidLogo } from "./liquid-logo";
import { LogoMark } from "./logo-mark";

const CURRENCIES = [
  { code: "UZS", name: "сум" },
  { code: "USD", name: "доллар" },
  { code: "EUR", name: "евро" },
  { code: "RUB", name: "рубль" },
];

/** Static sample statement: the liquid-glass lens refracts these figures, so they never change. */
function SampleStatement() {
  return (
    <div className="relative rounded-[22px] border border-white/40 bg-card/92 p-6 shadow-[0_30px_60px_-30px_rgb(8_16_40/0.55)] dark:border-white/10">
      <p className="text-sm text-muted-foreground">Пример: всего на счетах</p>
      <p className="figure mt-2 text-[40px] leading-none">94 963 048 сум</p>
      <div className="mt-5 grid grid-cols-3 gap-3 text-sm">
        <div>
          <p className="text-muted-foreground">Доходы</p>
          <p className="font-semibold text-income tabular-nums">+23,6 млн</p>
        </div>
        <div>
          <p className="text-muted-foreground">Расходы</p>
          <p className="font-semibold tabular-nums">15,9 млн</p>
        </div>
        <div>
          <p className="text-muted-foreground">Сбережения</p>
          <p className="font-semibold tabular-nums">33%</p>
        </div>
      </div>
    </div>
  );
}

function CurrencyChips() {
  return (
    <ul className="flex items-center gap-1.5" aria-label="Поддерживаемые валюты">
      {CURRENCIES.map((c) => (
        <li key={c.code} className="rounded-full bg-white/55 px-3 py-1.5 text-[13px] font-semibold text-[#121a2e] dark:bg-white/15 dark:text-white">
          {c.code} <span className="font-normal opacity-70">{c.name}</span>
        </li>
      ))}
    </ul>
  );
}

export function AuthShowcase() {
  return (
    <aside className="relative hidden flex-col justify-between overflow-hidden border-r p-10 lg:flex">
      <BrowserOnly fallback={<div className="absolute inset-0 bg-sidebar" />} reason="WebGL backdrop depends on device capabilities.">
        <ShaderBackdrop />
      </BrowserOnly>
      {/* Readability veil: the gradient never sits directly under body text. */}
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-background/10 via-background/35 to-background/75" />

      <div className="relative flex items-center gap-3">
        <BrowserOnly fallback={<LogoMark className="size-11" />} reason="WebGL logo">
          <LiquidLogo size={44} />
        </BrowserOnly>
        <span className="text-lg font-semibold">Smart Finance</span>
      </div>

      <div className="relative max-w-lg">
        <p className="figure text-[40px] leading-[1.1] text-foreground xl:text-[46px]">Сумы, доллары, евро и рубли — в одном балансе.</p>
        <p className="mt-5 max-w-[46ch] text-[15px] leading-relaxed text-foreground/80">
          Кошельки в четырёх валютах по вашему курсу, месячные бюджеты, цели, календарь подписок и ИИ, который объясняет расходы простыми словами.
        </p>
        <div className="relative mt-10 pb-10">
          <SampleStatement />
          {/* The lens sits over the stats row so the refraction has real figures to bend. */}
          <div className="absolute bottom-[14px] left-10">
            <BrowserOnly fallback={null} reason="Liquid glass samples the rendered page.">
              <LiquidGlass type="pill" borderRadius={999} tintOpacity={0.08}>
                <CurrencyChips />
              </LiquidGlass>
            </BrowserOnly>
          </div>
        </div>
      </div>

      <p className="relative text-xs text-foreground/70">ИИ-аналитика носит информационный характер и не является финансовой консультацией.</p>
    </aside>
  );
}
