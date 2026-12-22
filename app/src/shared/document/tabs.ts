import type { ParagraphProps, TabStop } from "../../ipc/types";
import { paragraphStyle, useDocumentInfo } from "../state/documentInfo";

/** The distance Word uses when a file does not say. */
const DEFAULT_TAB = 720;

const byPosition = (a: TabStop, b: TabStop) => a.pos - b.pos;

const styleTabs = (style: string | null | undefined) =>
  paragraphStyle(useDocumentInfo.getState().styles, style)?.paragraph.tabs ?? [];

type Attrs = { [K in "style" | "tabs"]?: ParagraphProps[K] | null };

/** Stops of a paragraph, its own and those of its style, from left to right. */
export function effectiveTabs({ style, tabs }: Attrs): TabStop[] {
  const own = tabs ?? [];
  const inherited = styleTabs(style).filter((t) => !own.some((o) => o.pos === t.pos));
  return [...own, ...inherited].filter((t) => t.align !== "clear").sort(byPosition);
}

/** The own stops of a paragraph after taking some away and adding others. */
export function changedTabs({ style, tabs }: Attrs, remove: number[], add: TabStop[]) {
  const gone = [...remove, ...add.map((t) => t.pos)];
  const next = [...(tabs ?? []).filter((t) => !gone.includes(t.pos)), ...add];
  for (const { pos } of styleTabs(style)) {
    if (gone.includes(pos) && !next.some((t) => t.pos === pos)) next.push({ pos, align: "clear" });
  }
  return next.length > 0 ? next.sort(byPosition) : null;
}

/**
 * Where a tab that starts at `x` goes. Every paragraph has stops at equal distances after
 * the last one of its own. A hanging indent is a stop as well and comes instead of those.
 */
export function nextStop(x: number, tabs: TabStop[], hanging: number | null): TabStop {
  const stops = tabs.filter((t) => t.align !== "bar");
  const distance = useDocumentInfo.getState().defaultTab || DEFAULT_TAB;
  const last = Math.max(x, ...tabs.filter((t) => t.align !== "bar").map((t) => t.pos));
  const byDistance = (Math.floor(last / distance) + 1) * distance;
  stops.push({ pos: hanging !== null && hanging > x ? hanging : byDistance, align: "left" });
  return stops.filter((t) => t.pos > x).sort(byPosition)[0];
}
