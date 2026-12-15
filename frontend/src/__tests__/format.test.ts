import { describe, expect, it } from "vitest";

import { formatCompact, formatMoney, formatPercent, monthLabel, percentChange, pluralize } from "@/lib/format";
import { isValidMonth, monthRange, shiftMonth } from "@/lib/month";

const nbsp = (s: string) => s.replace(/ /g, " ");

describe("formatMoney", () => {
  it("formats UZS with the symbol after the amount and no decimals", () => {
    expect(nbsp(formatMoney(1250000, "UZS"))).toBe("1 250 000 сум");
  });
  it("formats USD/EUR with symbol first and cents when present", () => {
    expect(nbsp(formatMoney(1250.5, "USD"))).toBe("$1 250,50");
    expect(nbsp(formatMoney(2300, "EUR"))).toBe("€2 300");
  });
  it("uses a real minus sign and optional plus", () => {
    expect(nbsp(formatMoney(-350, "RUB"))).toBe("−350 ₽");
    expect(nbsp(formatMoney(10, "USD", { signed: true }))).toBe("+$10");
  });
  it("compacts large numbers", () => {
    expect(nbsp(formatCompact(15_900_000))).toBe("15,9 млн");
    expect(nbsp(formatCompact(2_400_000_000))).toBe("2,4 млрд");
    expect(nbsp(formatCompact(45_000))).toBe("45 тыс");
  });
});

describe("helpers", () => {
  it("percentChange handles empty baseline", () => {
    expect(percentChange(0, 10)).toBeNull();
    expect(percentChange(100, 150)).toBe(50);
  });
  it("formatPercent shows a dash for missing values", () => {
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(33.4)).toBe("33%");
  });
  it("pluralizes Russian nouns", () => {
    const forms: [string, string, string] = ["операция", "операции", "операций"];
    expect([1, 2, 5, 11, 21, 22, 25].map((n) => pluralize(n, forms))).toEqual([
      "операция",
      "операции",
      "операций",
      "операций",
      "операция",
      "операции",
      "операций",
    ]);
  });
  it("month helpers", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(isValidMonth("2026-13")).toBe(false);
    expect(monthLabel("2026-12")).toBe("Декабрь 2026");
  });
});
