import type { Node, ResolvedPos } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { textWidth } from "../../../shared/document/page";
import { pageAround } from "../../../shared/document/sections";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { cellMargins } from "./cellCss";

/** Narrowest column, in twips: about half a centimeter. */
export const MIN_COLUMN = 300;

export const sum = (widths: number[]) => widths.reduce((total, w) => total + w, 0);

/** Splits a width into whole twips without losing any. */
export function evenWidths(total: number, columns: number): number[] {
  return Array.from(
    { length: columns },
    (_, i) => Math.round((total * (i + 1)) / columns) - Math.round((total * i) / columns),
  );
}

/** Changes the total width and keeps the proportions. */
export function scaleTo(widths: number[], total: number): number[] {
  const factor = total / sum(widths);
  return widths.map((w) => Math.max(MIN_COLUMN, Math.round(w * factor)));
}

/** Width a table can take at a position: the text area, or the inside of a cell. */
export function availableWidth($pos: ResolvedPos): number {
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type.name !== "tableCell") continue;
    const table = $pos.node(depth - 2);
    const row = $pos.node(depth - 1);
    let column = 0;
    for (let i = 0; i < $pos.index(depth - 1); i++) column += row.child(i).attrs.colspan;
    const { left, right } = cellMargins(table);
    const end = column + $pos.node(depth).attrs.colspan;
    return Math.max(MIN_COLUMN, sum(table.attrs.grid.slice(column, end)) - left - right);
  }
  const page = pageAround($pos) ?? useDocumentInfo.getState().page;
  return page ? textWidth(page) : 9026;
}

/** Stores new column widths. A total width given as a percentage would override them. */
export function setGrid(tr: Transaction, tablePos: number, grid: number[]) {
  const table = tr.doc.nodeAt(tablePos)!;
  const changed = sum(grid) !== sum(table.attrs.grid);
  const extra = (table.attrs.extra as string[] | null)?.filter(
    (xml) => !changed || !xml.startsWith("<w:tblW"),
  );
  tr.setNodeMarkup(tablePos, undefined, {
    ...table.attrs,
    grid,
    extra: extra?.length ? extra : null,
  });
}

/** Makes the grid match the columns again, for tables that were pasted or repaired. */
export function fittedGrid(table: Node, columns: number, available: number): number[] | null {
  const grid = (table.attrs.grid as number[]).map((w) => Math.max(1, Math.round(w) || 0));
  if (grid.length === columns) return null;
  if (grid.length > columns) return grid.slice(0, columns);
  if (grid.length === 0) return evenWidths(available, columns);
  const average = Math.round(sum(grid) / grid.length);
  const grown = [...grid, ...Array<number>(columns - grid.length).fill(average)];
  return sum(grown) > available ? scaleTo(grown, Math.max(available, sum(grid))) : grown;
}
