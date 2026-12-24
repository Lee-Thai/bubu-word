import type { Area } from "../../../ipc/layout";
import type { Layout } from "./layout";
import { cutLines } from "./repeats";

/** Letters may reach this far into the margins above and below the text, in CSS pixels. */
const BLEED = 6;
/** Room for the handles around a picture. */
const HANDLES = 8;

/**
 * Keeps the text, and lines drawn next to it, out of the space between two pages. A row
 * that is on both of them has lines there, too. Pictures in `floats` can be anywhere.
 */
export function textAreas(
  { pages, boxes }: Pick<Layout, "pages" | "boxes">,
  floats: Area[] = [],
): string {
  const isCut = (index: number) => (pages[index]?.cuts.length ?? 0) > 0;
  const areas = boxes.map(({ left, right, textTop, textBottom }, i) => {
    const top = isCut(i) ? cutLines({ pages, boxes }, i).start : textTop - BLEED;
    const bottom = isCut(i + 1) ? cutLines({ pages, boxes }, i + 1).end : textBottom + BLEED;
    return `M${left} ${top}H${right}V${bottom}H${left}Z`;
  });
  for (const { left, top, right, bottom } of floats) {
    if (bottom <= top) continue;
    const [x, y] = [left - HANDLES, top - HANDLES];
    areas.push(`M${x} ${y}H${right + HANDLES}V${bottom + HANDLES}H${x}Z`);
  }
  return `path("${areas.join("")}")`;
}
