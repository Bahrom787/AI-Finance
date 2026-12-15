import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Inbox } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

import { foldCategories } from "@/components/charts/category-donut";
import { KindToggle } from "@/components/forms/kind-toggle";
import { EmptyState, ErrorState } from "@/components/shared/states";
import { ApiError } from "@/lib/api";
import type { CategoryTotal } from "@/lib/types";

describe("KindToggle", () => {
  it("exposes radio semantics and reports changes", async () => {
    const onChange = vi.fn();
    render(<KindToggle value="expense" onChange={onChange} />);
    expect(screen.getByRole("radio", { name: /Расход/ })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("radio", { name: /Доход/ }));
    expect(onChange).toHaveBeenCalledWith("income");
  });
});

describe("states", () => {
  it("EmptyState renders its call to action", () => {
    render(<EmptyState icon={Inbox} title="Пусто" description="Добавьте запись" action={<button>Добавить</button>} />);
    expect(screen.getByText("Пусто")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Добавить" })).toBeInTheDocument();
  });
  it("ErrorState shows the server message and retries", async () => {
    const retry = vi.fn();
    render(<ErrorState error={new ApiError("API-сервер недоступен", 502)} onRetry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("API-сервер недоступен");
    await userEvent.click(screen.getByRole("button", { name: /Повторить/ }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe("foldCategories", () => {
  const make = (n: number): CategoryTotal[] =>
    Array.from({ length: n }, (_, i) => ({ category_id: `c${i}`, name: `C${i}`, color: "#000000", icon: "circle", total: 100 - i, share: 10, count: 1 }));
  it("keeps short lists intact", () => expect(foldCategories(make(7))).toHaveLength(7));
  it("folds the tail into «Другое»", () => {
    const folded = foldCategories(make(10));
    expect(folded).toHaveLength(7);
    expect(folded[6].name).toBe("Другое (4)");
    expect(folded[6].total).toBe(94 + 93 + 92 + 91);
  });
});
