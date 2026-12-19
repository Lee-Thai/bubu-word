import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Border, CellMargins, Side } from "../../../ipc/types";
import {
  BORDER_SIDES,
  cellBorders,
  isVisible,
  tableBorders,
  tableStyle,
} from "../../../shared/document/tables";
import { twipsToPx } from "../../../shared/document/units";
import { cssText } from "../cssProps";

const SIDES: Side[] = ["top", "right", "bottom", "left"];
const CSS_STYLES: Record<string, string> = {
  dotted: "dotted", dashed: "dashed", dashSmallGap: "dashed", dotDash: "dashed",
  dotDotDash: "dashed", double: "double",
};

/** Margins of the cells in a table, in twips. */
export function cellMargins(table: Node): Required<CellMargins> {
  return {
    top: 0, left: 108, bottom: 0, right: 108,
    ...tableStyle(table.attrs.style)?.cellMargins,
    ...table.attrs.cellMargins,
  };
}

export const hasBorders = (table: Node) =>
  BORDER_SIDES.some((side) => isVisible(tableBorders(table)[side]));

function borderCss(border: Border | undefined): string {
  if (!border || !isVisible(border)) return "var(--table-gridline)";
  const style = CSS_STYLES[border.style] ?? "solid";
  // Word gives the width of one line. CSS wants both lines and the gap.
  const points = (Math.max(border.size, 2) / 8) * (style === "double" ? 3 : 1);
  return `${points}pt ${style} ${border.color ? `#${border.color}` : "currentColor"}`;
}

/** Borders and margins of every cell, at positions relative to the table content. */
function cellStyles(table: Node): { at: number; size: number; css: string }[] {
  const map = TableMap.get(table);
  const borders = tableBorders(table);
  const margins = cellMargins(table);
  return [...new Set(map.map)].map((at) => {
    const cell = table.nodeAt(at)!;
    const own = cellBorders(table, map, at, borders);
    const css: Record<string, string> = {};
    for (const side of SIDES) css[`border-${side}`] = borderCss(own[side]);
    const space: Required<CellMargins> = { ...margins, ...cell.attrs.margins };
    css.padding = SIDES.map((side) => `${twipsToPx(space[side])}px`).join(" ");
    return { at, size: cell.nodeSize, css: cssText(css) };
  });
}

/** Tables that did not change keep their styles. */
const cache = new WeakMap<Node, ReturnType<typeof cellStyles>>();

function decorate(doc: Node): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "table") {
      const styles = cache.get(node) ?? cellStyles(node);
      cache.set(node, styles);
      for (const { at, size, css } of styles) {
        const from = pos + 1 + at;
        decorations.push(Decoration.node(from, from + size, { style: css }));
      }
    }
    return !node.isTextblock;
  });
  return DecorationSet.create(doc, decorations);
}

/** Borders depend on the place of a cell in its table, so they are decorations. */
export function cellCssPlugin() {
  const key = new PluginKey<DecorationSet>("cellCss");
  return new Plugin<DecorationSet>({
    key,
    state: {
      init: (_, state) => decorate(state.doc),
      apply: (tr, old) => (tr.docChanged ? decorate(tr.doc) : old),
    },
    props: { decorations: (state) => key.getState(state) },
  });
}
