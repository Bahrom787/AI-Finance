export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="girih relative hidden flex-col justify-between overflow-hidden border-r bg-sidebar p-10 lg:flex">
        <div className="flex items-center gap-2.5">
          <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
            <rect width="32" height="32" rx="9" className="fill-primary" />
            <path
              d="M16 5l3.2 4.3 5.3-.8-.8 5.3L28 16l-4.3 3.2.8 5.3-5.3-.8L16 28l-3.2-4.3-5.3.8.8-5.3L4 16l4.3-3.2-.8-5.3 5.3.8z"
              className="fill-primary-foreground/90"
              transform="translate(16 16) scale(.62) translate(-16 -16)"
            />
          </svg>
          <span className="font-semibold">Smart Finance</span>
        </div>
        <div className="max-w-md">
          <p className="figure text-[40px] leading-[1.1] text-foreground">
            Сумы, доллары, евро и рубли — в одном балансе.
          </p>
          <p className="mt-5 text-[15px] leading-relaxed text-muted-foreground">
            Кошельки в четырёх валютах по вашему курсу, месячные бюджеты, цели, календарь подписок и ИИ, который объясняет
            расходы простыми словами.
          </p>
        </div>
        <p className="text-xs text-muted-foreground">ИИ-аналитика носит информационный характер и не является финансовой консультацией.</p>
      </aside>
      <main className="flex items-center justify-center px-5 py-10 sm:px-10">{children}</main>
    </div>
  );
}
