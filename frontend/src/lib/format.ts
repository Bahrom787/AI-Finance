import type { Currency } from "./types";

const SYMBOLS: Record<Currency, string> = { UZS: "сум", USD: "$", EUR: "€", RUB: "₽" };
const FRACTION: Record<Currency, number> = { UZS: 0, USD: 2, EUR: 2, RUB: 0 };

const numberFormatters = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number): Intl.NumberFormat {
  const key = `${min}-${max}`;
  let f = numberFormatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: min, maximumFractionDigits: max });
    numberFormatters.set(key, f);
  }
  return f;
}

/** "1 250 000 сум", "$1 250,50", "−350 ₽". Uses a real minus sign for negatives. */
export function formatMoney(
  value: number,
  currency: Currency,
  opts: { signed?: boolean; compact?: boolean; decimals?: number } = {},
): string {
  const abs = Math.abs(value);
  const digits = opts.decimals ?? (abs % 1 !== 0 ? FRACTION[currency] : 0);
  const body = opts.compact ? formatCompact(abs) : nf(digits, digits).format(abs);
  const sign = value < 0 ? "−" : opts.signed && value > 0 ? "+" : "";
  const symbol = SYMBOLS[currency];
  // Russian convention: sum and rouble signs follow the number; $ and € precede it.
  // Non-breaking space: the currency never wraps away from its amount.
  const text = currency === "UZS" || currency === "RUB" ? `${body}\u00a0${symbol}` : `${symbol}${body}`;
  return `${sign}${text}`.replace(/ /g, " ");
}

export function formatCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${nf(0, 1).format(value / 1e9)} млрд`;
  if (abs >= 1e6) return `${nf(0, 1).format(value / 1e6)} млн`;
  if (abs >= 1e4) return `${nf(0, 0).format(value / 1e3)} тыс`;
  return nf(0, 0).format(value);
}

export function formatNumber(value: number, decimals = 0): string {
  return nf(decimals, decimals).format(value);
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${nf(0, digits).format(value)}%`;
}

/** Percentage change a → b; null when there is no baseline. */
export function percentChange(previous: number, current: number): number | null {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

const MONTHS_NOM = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

export function monthLabel(month: string, short = false): string {
  const [y, m] = month.split("-").map(Number);
  return short ? `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}` : `${MONTHS_NOM[m - 1]} ${y}`;
}

export function formatDate(iso: string, withYear = false): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS_GEN[m - 1]}${withYear ? ` ${y}` : ""}`;
}

export function pluralize(n: number, forms: [string, string, string]): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}
