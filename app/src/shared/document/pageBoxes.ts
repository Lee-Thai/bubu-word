import type { PageSetup } from "../../ipc/types";
import { twipsToPx } from "./units";

/** Space between two sheets of paper on the screen, in CSS pixels. */
const GAP = 24;

/** Where a page is on the screen, in CSS pixels from the top of the first one. */
export interface PageBox {
  top: number;
  bottom: number;
  /** The area for text, between the margins. */
  textTop: number;
  textBottom: number;
}

/**
 * Places the pages below each other. `page` has its effective margins, and `extra` twips
 * less room on the first page.
 */
export function pageBoxes(page: PageSetup, extra: number, count: number): PageBox[] {
  const height = twipsToPx(page.height);
  return Array.from({ length: count }, (_, i) => {
    const top = i * (height + GAP);
    return {
      top,
      bottom: top + height,
      textTop: top + twipsToPx(page.marginTop + (i === 0 ? extra : 0)),
      textBottom: top + height - twipsToPx(page.marginBottom),
    };
  });
}

/** Index of the page at a height. The space below a page belongs to it. */
export function pageAt(boxes: PageBox[], y: number): number {
  const next = boxes.findIndex((box) => box.top > y);
  return Math.max(0, next < 0 ? boxes.length - 1 : next - 1);
}
