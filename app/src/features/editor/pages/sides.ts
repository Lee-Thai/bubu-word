import type { Node } from "@tiptap/pm/model";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { sectionLayouts, type SectionLayout, widestPaper } from "../../../shared/document/pageBoxes";
import { sectionSpots } from "../../../shared/document/sections";
import { twipsToPx } from "../../../shared/document/units";
import { cssText } from "../cssProps";
import { tablePlace } from "../tables/nodes";

/** Room on both sides, in CSS pixels. */
export interface Sides {
  left: number;
  right: number;
}

/** What all sections leave free beside their text, counted from the widest paper. */
export function commonSides(layouts: SectionLayout[]): Sides {
  const width = Math.max(...layouts.map((l) => l.right));
  return {
    left: Math.min(...layouts.map((l) => l.textLeft)),
    right: Math.min(...layouts.map((l) => width - l.textRight)),
  };
}

const round = (value: number) => Math.round(value * 1000) / 1000;

function tableCss(table: Node, { left, right }: Sides): Record<string, string> {
  const { align, indent, width } = tablePlace(table);
  if (align === "center") {
    return { "margin-left": `max(${left}px, calc((100% + ${round(left - right - width)}px) / 2))` };
  }
  if (align === "right") {
    return {
      "margin-left": `max(${left}px, calc(100% - ${round(right + width)}px))`,
      "margin-right": `${right}px`,
    };
  }
  return { "margin-left": `${round(indent + left)}px` };
}

/**
 * The text of all sections is in one column. Sections with less room than others get the
 * rest of it beside every block. Most documents have only one kind of page and need nothing.
 */
export function sideDecorations(doc: Node): DecorationSet {
  if (!doc.attrs.page) return DecorationSet.empty;
  const spots = sectionSpots(doc);
  if (spots.length === 1) return DecorationSet.empty;
  const layouts = sectionLayouts(spots);
  const common = commonSides(layouts);
  const width = twipsToPx(widestPaper(spots));
  const sides = layouts.map(({ textLeft, textRight }): Sides => ({
    left: round(textLeft - common.left),
    right: round(width - textRight - common.right),
  }));
  const found: Decoration[] = [];
  let section = 0;
  doc.forEach((node, pos) => {
    const side = sides[section];
    if (pos === spots[section].pos) section++;
    if (side.left === 0 && side.right === 0) return;
    const css =
      node.type.name === "table"
        ? tableCss(node, side)
        : { "--side-left": `${side.left}px`, "--side-right": `${side.right}px` };
    const attrs = { class: "page-side", style: cssText(css) };
    found.push(Decoration.node(pos, pos + node.nodeSize, attrs));
  });
  return DecorationSet.create(doc, found);
}
