import type { Node } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { CellSelection, type Rect, selectedRect, type TableMap } from "@tiptap/pm/tables";
import type { Border, Borders, Side } from "../../../ipc/types";
import {
  BORDER_SIDES,
  borderArea,
  type BorderPreset,
  cellBorders,
  isVisible,
  type LineChange,
  NO_BORDER,
  tableBorders,
} from "../../../shared/document/tables";

const SIDES: Side[] = ["top", "left", "bottom", "right"];

const orNull = (borders: Borders) => (Object.keys(borders).length > 0 ? borders : null);

/** The sides of cells that lie in or around an area, and whether they are its edge. */
function* sidesIn(map: TableMap, area: Rect) {
  for (const pos of new Set(map.map)) {
    const rect = map.findCell(pos);
    // Only the outer border is shared with cells around the area.
    const inside =
      rect.top >= area.top && rect.bottom <= area.bottom &&
      rect.left >= area.left && rect.right <= area.right;
    for (const side of SIDES) {
      const vertical = side === "left" || side === "right";
      const at = rect[side];
      const edges = vertical ? [area.left, area.right] : [area.top, area.bottom];
      const along = vertical
        ? rect.top < area.bottom && rect.bottom > area.top
        : rect.left < area.right && rect.right > area.left;
      if (!along || at < edges[0] || at > edges[1]) continue;
      const outer = edges.includes(at);
      if (inside || outer) yield { pos, side, outer };
    }
  }
}

/** Collects changes to the own borders of cells, then writes them all. */
function editCells(tr: Transaction, table: Node, tableStart: number) {
  const changed = new Map<number, Borders>();
  return {
    of(pos: number): Borders {
      const borders = changed.get(pos) ?? { ...table.nodeAt(pos)!.attrs.borders };
      changed.set(pos, borders);
      return borders;
    },
    write() {
      for (const [pos, borders] of changed) {
        const attrs = { ...table.nodeAt(pos)!.attrs, borders: orNull(borders) };
        tr.setNodeMarkup(tableStart + pos, undefined, attrs);
      }
    },
  };
}

/**
 * Changes the borders of the selected cells, or of the whole table when only the cursor
 * is in it. Both sides of a shared border change, so Word cannot show the old one.
 */
export function setBorders(
  tr: Transaction,
  state: EditorState,
  preset: BorderPreset,
  pen: Border,
) {
  const { map, table, tableStart } = selectedRect(state);
  const whole = !(state.selection instanceof CellSelection);
  const line = preset === "none" ? NO_BORDER : pen;
  const cells = editCells(tr, table, tableStart);
  for (const { pos, side, outer } of sidesIn(map, borderArea(state))) {
    if (preset === "outer" ? !outer : preset === "inner" && outer) continue;
    if (whole) delete cells.of(pos)[side];
    else cells.of(pos)[side] = line;
  }
  cells.write();
  if (!whole) return;

  const borders: Borders = { ...table.attrs.borders };
  for (const side of BORDER_SIDES) {
    const inner = side === "insideH" || side === "insideV";
    if (preset === "outer" ? inner : preset === "inner" && !inner) continue;
    borders[side] = line;
  }
  tr.setNodeMarkup(tableStart - 1, undefined, { ...table.attrs, borders });
}

/** Changes the width or color of the lines that are there. Adds and removes none. */
export function restyleBorders(tr: Transaction, state: EditorState, change: LineChange) {
  const { map, table, tableStart } = selectedRect(state);
  const whole = !(state.selection instanceof CellSelection);
  const shared = tableBorders(table);
  const restyle = (border: Border): Border => {
    const next = { ...border, size: change.size ?? border.size };
    if (change.color) next.color = change.color;
    else if (change.color === null) delete next.color;
    return next;
  };

  const cells = editCells(tr, table, tableStart);
  for (const { pos, side } of sidesIn(map, borderArea(state))) {
    const own = (table.nodeAt(pos)!.attrs.borders as Borders | null)?.[side];
    const border = whole ? own : cellBorders(table, map, pos, shared)[side];
    if (border && isVisible(border)) cells.of(pos)[side] = restyle(border);
  }
  cells.write();
  if (!whole) return;

  const borders: Borders = { ...table.attrs.borders };
  for (const side of BORDER_SIDES) {
    const border = shared[side];
    if (border && isVisible(border)) borders[side] = restyle(border);
  }
  tr.setNodeMarkup(tableStart - 1, undefined, { ...table.attrs, borders: orNull(borders) });
}

/** A merged cell keeps the outer borders of all the cells it was made of. */
export function bordersOfMerge(state: EditorState): Borders | null {
  const { map, table, top, left, bottom, right } = selectedRect(state);
  const at = (row: number, column: number) =>
    table.nodeAt(map.map[row * map.width + column])!.attrs.borders as Borders | null;
  const first = at(top, left);
  const last = at(bottom - 1, right - 1);
  const borders: Borders = { ...first };
  for (const side of ["bottom", "right"] as const) {
    delete borders[side];
    if (last?.[side]) borders[side] = last[side];
  }
  return orNull(borders);
}

