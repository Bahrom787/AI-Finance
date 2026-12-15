/**
 * Backend-for-frontend proxy: forwards /api/* to the FastAPI service.
 *
 * - The browser only ever talks to this origin, so the httpOnly session cookie is first-party.
 * - BACKEND_URL is read at request time (not baked into the build), so one image works in any environment.
 * - Hop-by-hop headers are stripped; the client IP is forwarded for per-IP rate limiting.
 */
import type { NextRequest } from "next/server";

const FORWARD_REQUEST_HEADERS = ["accept", "content-type", "cookie", "x-requested-with", "authorization", "user-agent"];
const DROP_RESPONSE_HEADERS = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length"]);

function backendUrl(): string {
  return (process.env.BACKEND_URL ?? "http://localhost:8000").replace(/\/$/, "");
}

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await context.params;
  const target = `${backendUrl()}/api/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;

  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Client IP for per-IP rate limits. Next.js only sets X-Forwarded-For when the client did not send one, so the
  // left-most entry is attacker-controlled. Use the right-most entry: the address seen by the closest proxy
  // (your load balancer, or Next itself). Deploy behind a reverse proxy that appends/overwrites this header.
  // The API additionally throttles per account and globally, so spoofed IPs cannot bypass those limits.
  const clientIp = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  if (clientIp) headers.set("x-forwarded-for", clientIp);

  const hasBody = !["GET", "HEAD"].includes(request.method);
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual",
      cache: "no-store",
    });
  } catch {
    return Response.json({ detail: "API-сервер недоступен. Попробуйте позже.", code: "backend_unavailable" }, { status: 502 });
  }

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    if (!DROP_RESPONSE_HEADERS.has(key.toLowerCase()) && key.toLowerCase() !== "set-cookie") responseHeaders.set(key, value);
  });
  // Preserve multiple Set-Cookie headers individually.
  for (const cookie of upstream.headers.getSetCookie()) responseHeaders.append("set-cookie", cookie);

  return new Response(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: responseHeaders });
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
