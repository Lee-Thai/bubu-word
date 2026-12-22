import type { Layout } from "./layout";
import { cutLines } from "./repeats";

/** Letters may reach this far into the margins above and below the text, in CSS pixels. */
const BLEED = 6;

/**
 * Keeps the text, and lines drawn next to it, out of the space between two pages. A row
 * that is on both of them has lines there, too.
 */
export function textAreas({ pages, boxes }: Pick<Layout, "pages" | "boxes">, width: number): string {
  const isCut = (index: number) => (pages[index]?.cuts.length ?? 0) > 0;
  const areas = boxes.map(({ textTop, textBottom }, i) => {
    const top = isCut(i) ? cutLines({ pages, boxes }, i).start : textTop - BLEED;
    const bottom = isCut(i + 1) ? cutLines({ pages, boxes }, i + 1).end : textBottom + BLEED;
    return `M0 ${top}H${width}V${bottom}H0Z`;
  });
  return `path("${areas.join("")}")`;
}
