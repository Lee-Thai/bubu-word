import type { Node } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import type { FlowBlock, FlowCell, FlowRow, FlowTable } from "../../../ipc/layout";
import { twipsToPx } from "../../../shared/document/units";
import { blocksIn, cellIn, type Spot } from "./blocks";
import { measureParagraph, px, type ReadProp } from "./paragraphs";

/** Rows of a table, without those that only make room for a page to end. */
export const rowsOf = (table: HTMLElement) =>
  [...table.querySelectorAll<HTMLTableRowElement>(":scope > tbody > tr:not(.page-gap)")];

export const tableIn = (dom: HTMLElement) =>
  dom.matches("table") ? dom : dom.querySelector<HTMLElement>("table")!;

const heightOf = (dom: HTMLElement, scale: number) => dom.getBoundingClientRect().height / scale;

/** Something that is never divided. */
export const wholeBlock = (height: number): FlowTable => ({
  type: "table",
  edge: 0,
  below: 0,
  rows: [
    { height, minHeight: 0, header: false, cantSplit: true, keepNext: false, cells: [] },
  ],
});

/** Cells that did not change keep what was measured, for the look in `key`. */
const known = new WeakMap<Node, { key: string; cell: FlowCell }>();

function measureCell(
  view: EditorView,
  spot: Spot,
  dom: HTMLElement,
  /** Height of the row, or null while the cell is on two pages. */
  height: number | null,
  scale: number,
  prop: ReadProp,
): FlowCell {
  const key = [dom.style.cssText, dom.getBoundingClientRect().width / scale, height].join();
  const old = known.get(spot.node);
  if (old?.key === key) return old.cell;

  const holes = [...dom.querySelectorAll(":scope > .page-holes > .page-hole")].map((hole) =>
    hole.getBoundingClientRect(),
  );
  const isDivided = (top: number, bottom: number) =>
    holes.some((hole) => hole.bottom > top && hole.top < bottom);
  const blocks: FlowBlock[] = blocksIn(spot.node, spot.pos + 1).map(({ node, pos }) => {
    const inner = view.nodeDOM(pos) as HTMLElement;
    return node.type.name === "paragraph"
      ? measureParagraph(node, inner, scale, prop, isDivided).block
      : wholeBlock(heightOf(inner, scale));
  });
  const css = getComputedStyle(dom);
  // Two cells share a line, so each has half of it.
  const cell: FlowCell = {
    span: spot.node.attrs.rowspan,
    top: px(css.paddingTop) + px(css.borderTopWidth) / 2,
    bottom: px(css.paddingBottom) + px(css.borderBottomWidth) / 2,
    blocks,
  };
  known.set(spot.node, { key, cell });
  return cell;
}

/** Rows that a cell on two pages reaches into. Their heights include the room between. */
function dividedRows(table: Node, rows: HTMLTableRowElement[]): Set<number> {
  const found = new Set<number>();
  rows.forEach((row, index) => {
    [...row.cells].forEach((dom, i) => {
      if (!dom.classList.contains("cell-cut")) return;
      const { rowspan } = table.child(index).child(i).attrs;
      for (let at = index; at < index + rowspan; at++) found.add(at);
    });
  });
  return found;
}

/** Measures the rows of a table and the lines in its cells. */
export function measureTable(
  view: EditorView,
  spot: Spot,
  dom: HTMLElement,
  scale: number,
  prop: ReadProp,
): FlowTable {
  const table = tableIn(dom);
  const doms = rowsOf(table);
  const divided = dividedRows(spot.node, doms);
  const rows = doms.map((row, index): FlowRow => {
    const { attrs, childCount, firstChild } = spot.node.child(index);
    const height = divided.has(index) ? null : heightOf(row, scale);
    const first = firstChild?.firstChild;
    return {
      height: height ?? 0,
      minHeight: attrs.height ? twipsToPx(attrs.height.value) : 0,
      header: attrs.header ?? false,
      // An exact height is for one page, too.
      cantSplit: attrs.cantSplit || attrs.height?.exact || false,
      keepNext: (first?.type.name === "paragraph" && prop(first, "keepNext")) || false,
      cells: Array.from({ length: childCount }, (_, i) =>
        measureCell(view, cellIn(spot, index, i), row.cells[i], height, scale, prop),
      ),
    };
  });
  if (doms.length === 0) return { type: "table", edge: 0, below: 0, rows };
  const { top, bottom } = table.getBoundingClientRect();
  const edge = (doms[0].getBoundingClientRect().top - top) / scale;
  const below = (bottom - doms[doms.length - 1].getBoundingClientRect().bottom) / scale;
  return { type: "table", edge, below, rows };
}
