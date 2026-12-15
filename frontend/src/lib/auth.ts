const FALLBACK = "/dashboard";
const BASE = "https://smart-finance.invalid";

/**
 * Only allow same-origin relative redirects after login (prevents open redirects). The value is parsed the way
 * a browser would (which strips tabs/newlines, so "/\t/evil.com" becomes "//evil.com") and must stay on our origin.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(raw)) return FALLBACK;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return FALLBACK;
  }
  // After normalisation "/../..//evil.com" becomes the path "//evil.com", which a router treats as another host.
  if (url.origin !== BASE || url.pathname.startsWith("//")) return FALLBACK;
  if (url.pathname.startsWith("/login") || url.pathname.startsWith("/register")) return FALLBACK;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function nextFromLocation(): string {
  if (typeof window === "undefined") return "/dashboard";
  return safeNextPath(new URLSearchParams(window.location.search).get("next"));
}
