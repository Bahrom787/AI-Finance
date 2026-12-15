"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FlaskConical, LogOut, Menu, Monitor, Moon, Plus, Search, Settings, Sun } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { LiquidLogo } from "@/components/brand/liquid-logo";
import { LogoMark } from "@/components/brand/logo-mark";
import { BrowserOnly } from "@/components/shared/browser-only";
import { MonthProvider } from "@/components/shared/month-context";
import { MonthPicker } from "@/components/shared/month-picker";
import { Button } from "@/components/ui/button";
import { SheetContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Kbd, Skeleton } from "@/components/ui/misc";
import { useMe } from "@/hooks/use-api";
import { api, ApiError } from "@/lib/api";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

import { CommandMenu } from "./command-menu";
import { NAV_GROUPS } from "./nav";
import { QuickAddProvider, useQuickAdd } from "./quick-add";

function Logo() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 rounded-lg px-1 py-1">
      <LiquidLogo size={32} mode="hover" />
      <span className="text-[15px] font-semibold tracking-tight">Smart Finance</span>
    </Link>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Основная навигация" className="grid gap-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="px-3 pb-1.5 text-xs text-muted-foreground">{group.label}</p>
          <ul className="grid grid-cols-1 *:min-w-0 gap-0.5">
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm transition-colors",
                      active ? "bg-card font-medium text-foreground shadow-[0_1px_2px_rgb(10_20_50/0.06)] ring-1 ring-border" : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
                    )}
                  >
                    <item.icon className={cn("size-4", active && "text-primary")} aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function ThemeMenu() {
  const { theme, setTheme } = useTheme();
  const options = [
    { value: "light", label: "Светлая", icon: Sun },
    { value: "dark", label: "Тёмная", icon: Moon },
    { value: "system", label: "Как в системе", icon: Monitor },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Тема оформления">
          <Sun className="dark:hidden" />
          <Moon className="hidden dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {options.map((o) => (
          <DropdownMenuItem key={o.value} onSelect={() => setTheme(o.value)} className={cn(theme === o.value && "font-medium")}>
            <o.icon /> {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function useAutoPostRecurring(enabled: boolean) {
  const qc = useQueryClient();
  const done = useRef(false);
  useEffect(() => {
    if (!enabled || done.current) return;
    done.current = true;
    api<{ created: number }>("recurring/process", { method: "POST" })
      .then(({ created }) => {
        if (created > 0) {
          toast.info(`Проведено ${created} ${pluralize(created, ["регулярный платёж", "регулярных платежа", "регулярных платежей"])}`);
          void qc.invalidateQueries();
        }
      })
      .catch(() => undefined);
  }, [enabled, qc]);
}

function Topbar({ onMenu, onSearch, onLogout }: { onMenu: () => void; onSearch: () => void; onLogout: () => void }) {
  const { data: me } = useMe();
  const { openNew } = useQuickAdd();
  return (
    <header className="no-print sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-1 px-2 sm:gap-2 sm:px-6">
        <Button variant="ghost" size="icon" className="size-9 lg:hidden" onClick={onMenu} aria-label="Открыть меню">
          <Menu />
        </Button>
        <MonthPicker />
        <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
          <Button variant="outline" className="hidden h-9 w-52 justify-start text-muted-foreground md:flex" onClick={onSearch}>
            <Search /> Поиск и команды <Kbd className="ml-auto">⌘K</Kbd>
          </Button>
          <Button variant="ghost" size="icon" className="size-9 md:hidden" onClick={onSearch} aria-label="Поиск и команды">
            <Search />
          </Button>
          <div className="hidden sm:block">
            <ThemeMenu />
          </div>
          <Button onClick={() => openNew("expense")} className="size-9 px-0 sm:w-auto sm:px-4" aria-label="Добавить операцию">
            <Plus /> <span className="hidden sm:inline">Операция</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="grid size-9 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground sm:ml-1"
                aria-label="Меню профиля"
              >
                {me ? me.name.slice(0, 1).toUpperCase() : <Skeleton className="size-9 rounded-full" />}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {me && (
                <div className="px-2.5 py-2">
                  <p className="truncate text-sm font-medium">{me.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{me.is_demo ? "Демо-аккаунт" : me.email}</p>
                </div>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <Settings /> Настройки
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onLogout} destructive>
                <LogOut /> Выйти
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const me = useMe();

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401) {
      router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    }
  }, [me.error, router]);
  useAutoPostRecurring(me.isSuccess);

  if (me.isPending) return <BrandLoader />;

  const logout = async () => {
    try {
      await api("auth/logout", { method: "POST" });
    } finally {
      qc.clear();
      router.replace("/login");
    }
  };

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
        Перейти к содержимому
      </a>
      <aside className="no-print sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto border-r bg-sidebar px-3 py-4 lg:flex">
        <Logo />
        <NavLinks />
      </aside>
      <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent className="gap-6 overflow-y-auto px-3 py-4">
          <DialogPrimitive.Title className="sr-only">Навигация</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Разделы приложения</DialogPrimitive.Description>
          <Logo />
          <NavLinks onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </DialogPrimitive.Root>

      <div className="min-w-0">
        <Topbar onMenu={() => setMobileOpen(true)} onSearch={() => setCommandOpen(true)} onLogout={logout} />
        {me.data?.is_demo && (
          <div className="no-print border-b bg-saffron/12 px-4 py-2 text-center text-[13px] text-foreground sm:px-6" role="note">
            <FlaskConical className="mr-1.5 inline size-3.5 align-[-2px] text-warning" aria-hidden />
            Демо-режим: все операции, кошельки и цели — сгенерированные демонстрационные данные.
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:py-8">
          {children}
        </main>
      </div>
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} onLogout={logout} />
    </div>
  );
}

/**
 * Branded loading screen. The static mark shows instantly; the liquid (WebGL) version mounts only if
 * loading takes longer than 400 ms, so fast loads never pay for shader start-up.
 */
function BrandLoader() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 400);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-label="Загружаем ваши финансы">
      <div className="flex flex-col items-center gap-4">
        {slow ? <LiquidLogo size={72} /> : <LogoMark className="size-[72px]" />}
        <p className="text-sm text-muted-foreground">Загружаем ваши финансы…</p>
      </div>
    </div>
  );
}

function ShellSkeleton() {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]" aria-busy="true" aria-label="Загрузка приложения">
      <div className="hidden border-r bg-sidebar lg:block" />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6">
        <Skeleton className="h-10 w-64" />
        <div className="mt-8 grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-56 rounded-[14px] lg:col-span-8" />
          <Skeleton className="h-56 rounded-[14px] lg:col-span-4" />
          <Skeleton className="h-40 rounded-[14px] lg:col-span-12" />
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <BrowserOnly fallback={<ShellSkeleton />} reason="The app is personal, session-bound and depends on the local date.">
      <MonthProvider>
        <QuickAddProvider>
          <ShellInner>{children}</ShellInner>
        </QuickAddProvider>
      </MonthProvider>
    </BrowserOnly>
  );
}
