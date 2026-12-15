import { afterEach, describe, expect, it, vi } from "vitest";

import { sanitizeForSnapshot } from "@/components/effects/snapshot-sanitizer";

afterEach(() => vi.restoreAllMocks());

describe("sanitizeForSnapshot", () => {
  it("rewrites oklab colours and drops unsupported gradients in the cloned document", () => {
    document.body.innerHTML = `<div id="a" style="color: red"></div><div id="b"></div>`;
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el: Element) => {
      const cs = real(el);
      if ((el as HTMLElement).id !== "b") return cs;
      return {
        ...cs,
        getPropertyValue: (prop: string) =>
          prop === "background-color" ? "oklab(0.5 0.1 0.1 / 0.5)" : prop === "background-image" ? "linear-gradient(color-mix(in oklab, red 50%, blue), blue)" : "",
      } as CSSStyleDeclaration;
    });
    sanitizeForSnapshot(document);
    const b = document.getElementById("b")!;
    expect(b.style.getPropertyValue("background-color")).toMatch(/^rgba?\(|transparent/);
    expect(b.style.getPropertyValue("background-image")).toBe("none");
    expect(document.head.querySelector("style")?.textContent).toContain("::before");
  });
});
