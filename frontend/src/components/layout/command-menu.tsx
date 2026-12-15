"use client";

import { Command } from "cmdk";
import { Dialog as DialogPrimitive } from "radix-ui";
import { LogOut, Minus, Moon, Plus, Search, Sun, Upload } from "lucide-react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { NAV_ITEMS } from "./nav";
import { useQuickAdd } from "./quick-add";

const itemClass =
  "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm outline-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg]:size-4 [&_svg]:text-muted-foreground";
const groupClass = "px-1 py-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground";

export function CommandMenu({ open, onOpenChange, onLogout }: { open: boolean; onOpenChange: (open: boolean) => void; onLogout: () => void }) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { openNew } = useQuickAdd();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#050a18]/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content className="glass fixed top-[12vh] left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border shadow-2xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98]">
          <DialogPrimitive.Title className="sr-only">Командное меню</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Поиск страниц и быстрых действий</DialogPrimitive.Description>
          <Command label="Командное меню" loop>
            <div className="flex items-center gap-2 border-b px-4">
              <Search className="size-4 text-muted-foreground" aria-hidden />
              <Command.Input
                autoFocus
                placeholder="Куда перейти или что сделать?"
                className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
            <Command.List className="max-h-[min(60vh,420px)] overflow-y-auto p-1.5">
              <Command.Empty className="py-8 text-center text-sm text-muted-foreground">Ничего не найдено</Command.Empty>
              <Command.Group heading="Действия" className={groupClass}>
                <Command.Item className={itemClass} onSelect={() => run(() => openNew("expense"))} keywords={["расход", "добавить"]}>
                  <Minus /> Добавить расход
                </Command.Item>
                <Command.Item className={itemClass} onSelect={() => run(() => openNew("income"))} keywords={["доход", "добавить"]}>
                  <Plus /> Добавить доход
                </Command.Item>
                <Command.Item className={itemClass} onSelect={() => run(() => router.push("/import"))} keywords={["csv"]}>
                  <Upload /> Импортировать выписку
                </Command.Item>
                <Command.Item
                  className={itemClass}
                  onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}
                  keywords={["тема", "theme"]}
                >
                  {resolvedTheme === "dark" ? <Sun /> : <Moon />} {resolvedTheme === "dark" ? "Светлая тема" : "Тёмная тема"}
                </Command.Item>
              </Command.Group>
              <Command.Group heading="Разделы" className={groupClass}>
                {NAV_ITEMS.map((item) => (
                  <Command.Item
                    key={item.href}
                    className={itemClass}
                    onSelect={() => run(() => router.push(item.href))}
                    keywords={item.keywords?.split(" ")}
                  >
                    <item.icon /> {item.label}
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Аккаунт" className={groupClass}>
                <Command.Item className={itemClass} onSelect={() => run(onLogout)}>
                  <LogOut /> Выйти
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
