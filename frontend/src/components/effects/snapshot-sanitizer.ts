/**
 * html2canvas 1.4.1 (used by liquid-glass-js for its page snapshot) cannot parse modern colour
 * functions that Tailwind v4 emits (oklab/oklch/color-mix). This runs on html2canvas's cloned
 * document only — the live page is never touched — and rewrites such values to rgba().
 */
const UNSUPPORTED = /(oklab|oklch|color-mix|\blab\(|\blch\(|\bcolor\()/i;
const COLOR_PROPS = [
  "color",
  "background-color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "outline-color",
  "text-decoration-color",
  "column-rule-color",
  "caret-color",
  "fill",
  "stroke",
];
const DROP_PROPS = ["background-image", "box-shadow", "text-shadow", "filter", "backdrop-filter"];

function makeConverter(doc: Document): (value: string) => string {
  const canvas = doc.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const cache = new Map<string, string>();
  return (value) => {
    const hit = cache.get(value);
    if (hit) return hit;
    let out = "transparent";
    if (ctx) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0,0,0,0)";
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      out = `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
    }
    cache.set(value, out);
    return out;
  };
}

export function sanitizeForSnapshot(doc: Document): void {
  const view = doc.defaultView;
  if (!view) return;
  const toRgb = makeConverter(doc);
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("*"))) {
    const cs = view.getComputedStyle(el);
    for (const prop of COLOR_PROPS) {
      const value = cs.getPropertyValue(prop);
      if (value && UNSUPPORTED.test(value)) el.style.setProperty(prop, toRgb(value), "important");
    }
    for (const prop of DROP_PROPS) {
      const value = cs.getPropertyValue(prop);
      if (value && UNSUPPORTED.test(value)) el.style.setProperty(prop, "none", "important");
    }
  }
  // Pseudo-elements cannot be styled inline; neutralise their colours globally in the clone.
  const style = doc.createElement("style");
  style.textContent =
    "*::before,*::after{color:inherit!important;border-color:currentColor!important;outline-color:currentColor!important;background-image:none!important;box-shadow:none!important;text-decoration-color:currentColor!important}";
  doc.head.appendChild(style);
}
