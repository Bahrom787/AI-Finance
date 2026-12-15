import {
  ArrowLeftRight,
  CalendarDays,
  ChartLine,
  ChartPie,
  FileText,
  LayoutDashboard,
  Repeat,
  Settings,
  Sparkles,
  Tags,
  Target,
  Upload,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  keywords?: string;
}

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Деньги",
    items: [
      { href: "/dashboard", label: "Обзор", icon: LayoutDashboard, keywords: "dashboard главная" },
      { href: "/transactions", label: "Операции", icon: ArrowLeftRight, keywords: "транзакции расходы доходы" },
      { href: "/wallets", label: "Кошельки", icon: WalletCards, keywords: "счета карты" },
    ],
  },
  {
    label: "Планирование",
    items: [
      { href: "/budgets", label: "Бюджеты", icon: ChartPie, keywords: "лимиты" },
      { href: "/goals", label: "Цели", icon: Target, keywords: "накопления" },
      { href: "/calendar", label: "Календарь платежей", icon: CalendarDays, keywords: "платежи" },
      { href: "/subscriptions", label: "Подписки и регулярные", icon: Repeat, keywords: "повторяющиеся" },
    ],
  },
  {
    label: "Анализ",
    items: [
      { href: "/analytics", label: "Аналитика", icon: ChartLine, keywords: "графики сравнение" },
      { href: "/assistant", label: "ИИ-аналитик", icon: Sparkles, keywords: "ai помощник" },
      { href: "/reports", label: "Отчёты и экспорт", icon: FileText, keywords: "csv pdf" },
    ],
  },
  {
    label: "Данные",
    items: [
      { href: "/import", label: "Импорт выписки", icon: Upload, keywords: "csv банк" },
      { href: "/categories", label: "Категории", icon: Tags },
      { href: "/settings", label: "Настройки", icon: Settings, keywords: "курсы валют профиль" },
    ],
  },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);
