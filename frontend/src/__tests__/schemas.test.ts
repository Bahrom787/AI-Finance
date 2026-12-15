import { describe, expect, it } from "vitest";

import { safeNextPath } from "@/lib/auth";
import { parseAmount, recurringSchema, registerSchema, transactionSchema } from "@/lib/schemas";

describe("parseAmount", () => {
  it.each([
    ["1 250 000", 1250000],
    ["1250,50", 1250.5],
    ["1,250.50", 1250.5],
    ["1.250,50", 1250.5],
    ["0,5", 0.5],
  ])("parses %s", (raw, expected) => expect(parseAmount(raw)).toBe(expected));

  it.each(["abc", "1.234.5", "12,345", "1e5", ""])("rejects %s", (raw) => expect(parseAmount(raw)).toBeNaN());
});

describe("transactionSchema", () => {
  const base = { kind: "expense", amount: "150000", wallet_id: "w1", category_id: "", date: "2026-12-01", description: "Korzinka", note: "" };
  it("accepts a valid transaction", () => expect(transactionSchema.safeParse(base).success).toBe(true));
  it("rejects zero, negative and malformed amounts", () => {
    for (const amount of ["0", "-5", "12.345", "abc"]) {
      expect(transactionSchema.safeParse({ ...base, amount }).success).toBe(false);
    }
  });
  it("requires a wallet", () => expect(transactionSchema.safeParse({ ...base, wallet_id: "" }).success).toBe(false));
});

describe("registerSchema", () => {
  const ok = { name: "Азиз", email: "aziz@example.com", password: "Secret123", confirm: "Secret123", base_currency: "UZS" };
  it("accepts matching strong passwords", () => expect(registerSchema.safeParse(ok).success).toBe(true));
  it("rejects letters-only passwords and mismatches", () => {
    expect(registerSchema.safeParse({ ...ok, password: "onlyletters", confirm: "onlyletters" }).success).toBe(false);
    const r = registerSchema.safeParse({ ...ok, confirm: "Other1234" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["confirm"]);
  });
});

describe("recurringSchema", () => {
  it("rejects an end date before the start date", () => {
    const r = recurringSchema.safeParse({
      name: "Netflix",
      kind: "expense",
      amount: "9.99",
      wallet_id: "w",
      category_id: "",
      frequency: "monthly",
      interval_count: "1",
      start_date: "2026-12-10",
      end_date: "2026-12-01",
      auto_post: true,
      is_subscription: true,
    });
    expect(r.success).toBe(false);
  });
});

describe("safeNextPath", () => {
  it.each([
    ["/transactions?page=2", "/transactions?page=2"],
    ["https://evil.example", "/dashboard"],
    ["//evil.example", "/dashboard"],
    ["/\\evil", "/dashboard"],
    ["/login", "/dashboard"],
    ["/\t/evil.com", "/dashboard"],
    ["/%09/evil.com".replace("%09", "\t"), "/dashboard"],
    ["/../..//evil.com", "/dashboard"],
    ["/goals#top", "/goals#top"],
    [null, "/dashboard"],
  ])("%s → %s", (input, expected) => expect(safeNextPath(input)).toBe(expected));
});
