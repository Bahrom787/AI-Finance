/** The Smart Finance mark: an eight-point star (Central Asian girih motif) on a lapis tile. */
export const STAR_PATH =
  "M16 5l3.2 4.3 5.3-.8-.8 5.3L28 16l-4.3 3.2.8 5.3-5.3-.8L16 28l-3.2-4.3-5.3.8.8-5.3L4 16l4.3-3.2-.8-5.3 5.3.8z";
export const STAR_TRANSFORM = "translate(16 16) scale(.62) translate(-16 -16)";

export function LogoMark({ className, hideStar = false }: { className?: string; hideStar?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      {!hideStar && <path d={STAR_PATH} className="fill-primary-foreground/90" transform={STAR_TRANSFORM} />}
    </svg>
  );
}

/** White star on transparent background — used as the alpha mask texture for the liquid shader. */
export function starMaskSvg(size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32"><path d="${STAR_PATH}" fill="#fff" transform="${STAR_TRANSFORM}"/></svg>`;
}
