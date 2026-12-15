import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError, buildUrl } from "@/lib/api";

afterEach(() => vi.unstubAllGlobals());

describe("buildUrl", () => {
  it("drops empty params and prefixes /api", () => {
    expect(buildUrl("transactions", { q: "kor zinka", page: 2, kind: undefined, x: "" })).toBe("/api/transactions?q=kor+zinka&page=2");
  });
});

describe("api()", () => {
  it("sends the CSRF header and JSON body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await api("wallets", { method: "POST", body: { name: "x" } });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers["X-Requested-With"]).toBe("smart-finance");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.body).toBe('{"name":"x"}');
  });
  it("turns error responses into ApiError with server detail and code", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "ИИ не подключён", code: "ai_not_configured" }), { status: 503 })));
    await expect(api("ai/monthly-report", { method: "POST", body: {} })).rejects.toMatchObject({
      status: 503,
      code: "ai_not_configured",
      message: "ИИ не подключён",
    });
  });
  it("reports network failures clearly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const error = (await api("wallets").catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe("network");
  });
});
