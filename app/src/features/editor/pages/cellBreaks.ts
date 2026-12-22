import { TableMap } from "@tiptap/pm/tables";
import type { FlowBlock, FlowPage, FlowTable } from "../../../ipc/layout";
import type { PageBox } from "../../../shared/document/pageBoxes";
import { blocksIn, cellIn } from "./blocks";
import { blankLines, type Breaks, TOLERANCE } from "./breaks";
import type { Hole, MeasuredFlow } from "./flow";

const heightOf = (block: FlowBlock) =>
  block.type === "table"
    ? block.edge + block.below + block.rows.reduce((sum, row) => sum + row.height, 0)
    : block.before + block.parts.flat().reduce((sum, line) => sum + line, 0) + block.after;

/** The cells that are in a row of a table, with their own first row and index there. */
export function cellsAcross(table: MeasuredFlow["sources"][0]["node"], row: number) {
  const map = TableMap.get(table);
  const across = new Set(map.map.slice(row * map.width, (row + 1) * map.width));
  return [...across].map((at) => {
    const rect = map.findCell(at);
    const inRow = map.map.slice(rect.top * map.width, rect.top * map.width + rect.left);
    const above = new Set(inRow.filter((other) => map.findCell(other).top === rect.top));
    return { ...rect, index: above.size };
  });
}

/**
 * Moves the text of cells that are on two pages. Such a row stays one row, and becomes
 * higher by the room between the pages.
 */
export function addCellBreaks(
  breaks: Breaks,
  { blocks, sources }: MeasuredFlow,
  pages: FlowPage[],
  boxes: PageBox[],
) {
  const holes = new Map<number, Breaks["cells"][0]>();
  const moved = new Map<number, Breaks["moved"][0]>();
  const move = (spot: { node: Breaks["moved"][0]["node"]; pos: number }, by: number) => {
    const old = moved.get(spot.pos)?.margin ?? 0;
    moved.set(spot.pos, { ...spot, margin: old + Math.max(0, by) });
  };

  for (let i = 1; i < pages.length; i++) {
    const { start, cuts, divided } = pages[i];
    if (cuts.length === 0) continue;
    const table = sources[start.block];
    const { rows, edge } = blocks[start.block] as FlowTable;
    const across = cellsAcross(table.node, start.line);
    for (const { top, index } of across) {
      const cell = cellIn(table, top, index);
      if (!holes.has(cell.pos)) holes.set(cell.pos, { ...cell, holes: [] });
    }

    for (const cut of cuts) {
      const cell = cellIn(table, cut.row, cut.cell);
      const block = blocksIn(cell.node, cell.pos + 1)[cut.at.block];
      const [end, top] = [boxes[i - 1].textTop + cut.end, boxes[i].textTop + cut.top];
      if (cut.at.line === 0) {
        move(block, top - end);
        continue;
      }
      if (block.node.type.name === "paragraph" && blankLines(block.node).length > 0) {
        breaks.blank.push(block);
      }
      const origin = boxes[cut.originPage].textTop + cut.origin;
      const hole: Hole = [Math.min(end + TOLERANCE, top) - origin, top - origin];
      holes.get(cell.pos)?.holes.push(hole);
    }

    // What is all on the first page is still in the middle of that part of the row.
    const own = cuts.find((cut) => cut.row === start.line && cut.originPage === i - 1);
    if (!own || !divided) continue;
    const { cells } = rows[start.line];
    const rowTop = own.origin - cells[own.cell].top;
    for (const { top, index } of across) {
      if (top !== start.line || cuts.some((cut) => cut.row === top && cut.cell === index)) continue;
      const cell = cellIn(table, top, index);
      const { vAlign } = cell.node.attrs;
      if (vAlign !== "center" && vAlign !== "bottom") continue;
      const { top: above, bottom, blocks: content } = cells[index];
      const height = content.reduce((sum, block) => sum + heightOf(block), 0);
      const free = pages[i - 1].used - edge - rowTop - above - bottom - height;
      move(blocksIn(cell.node, cell.pos + 1)[0], vAlign === "center" ? free / 2 : free);
    }
  }
  breaks.cells.push(...holes.values());
  breaks.moved.push(...moved.values());
}
