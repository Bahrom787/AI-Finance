/**
 * Browser-side API client. All calls go to the same origin (`/api/*`), which the Next.js
 * route handler forwards to FastAPI. The session lives in an httpOnly cookie, so no token
 * is ever readable by JavaScript.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Query;
  signal?: AbortSignal;
}

export function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return `/api/${path.replace(/^\//, "")}${qs ? `?${qs}` : ""}`;
}

async function parseError(response: Response): Promise<ApiError> {
  let message = `Ошибка сервера (${response.status})`;
  let code: string | undefined;
  try {
    const data = (await response.json()) as { detail?: unknown; code?: string };
    if (typeof data.detail === "string") message = data.detail;
    code = data.code;
  } catch {
    /* non-JSON error body */
  }
  if (response.status === 429 && !code) code = "rate_limited";
  return new ApiError(message, response.status, code);
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, signal } = options;
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      signal,
      credentials: "same-origin",
      headers: {
        // CSRF guard expected by the backend for every state-changing request.
        "X-Requested-With": "smart-finance",
        ...(body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError("Нет соединения с сервером. Проверьте интернет и попробуйте снова.", 0, "network");
  }
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Trigger a file download for an authenticated GET endpoint (e.g. CSV exports). */
export async function download(path: string, query: Query, fallbackName: string): Promise<void> {
  const response = await fetch(buildUrl(path, query), { credentials: "same-origin" });
  if (!response.ok) throw await parseError(response);
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Что-то пошло не так";
}
