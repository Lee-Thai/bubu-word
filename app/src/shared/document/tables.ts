import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { CellSelection, isInTable, type Rect, selectedRect, TableMap } from "@tiptap/pm/tables";
import type { Border, Borders, BorderSide, CellAlign, Side, TableStyle } from "../../ipc/types";
import { useDocumentInfo } from "../state/documentInfo";

export const BORDER_SIDES: BorderSide[] = [
  "top", "left", "bottom", "right", "insideH", "insideV",
];

export const NO_BORDER: Border = { style: "nil", size: 0 };

export const isVisible = (border: Border | undefined) =>
  border !== undefined && border.style !== "nil" && border.style !== "none";

/** Style of a table, falling back to the default one of the file. */
export function tableStyle(id: string | null | undefined): TableStyle | undefined {
  const { tableStyles } = useDocumentInfo.getState();
  return tableStyles.find((s) => s.id === id) ?? tableStyles.find((s) => s.isDefault);
}

/** Borders of a table, with those of its style. */
export const tableBorders = (table: Node): Borders => ({
  ...tableStyle(table.attrs.style)?.borders,
  ...table.attrs.borders,
});

/** Borders of the cell at a position in a table. The table gives those the cell lacks. */
export function cellBorders(table: Node, map: TableMap, at: number, shared: Borders) {
  const rect = map.findCell(at);
  const own: Borders = table.nodeAt(at)!.attrs.borders ?? {};
  return {
    top: own.top ?? (rect.top === 0 ? shared.top : shared.insideH),
    bottom: own.bottom ?? (rect.bottom === map.height ? shared.bottom : shared.insideH),
    left: own.left ?? (rect.left === 0 ? shared.left : shared.insideV),
    right: own.right ?? (rect.right === map.width ? shared.right : shared.insideV),
  } satisfies Record<Side, Border | undefined>;
}

export type BorderPreset = "all" | "outer" | "inner" | "none";

/** A null color means automatic. What is left out stays as it is. */
export interface LineChange {
  size?: number;
  color?: string | null;
}

export interface CurrentBorders {
  /** The button that matches the lines, or null when only some of them are there. */
  preset: BorderPreset | null;
  /** Width and color of the lines, or null when they differ or there are none. */
  line: { size: number; color: string | null } | null;
}

/** Lines in and around an area of a table, as they are drawn. */
export function currentBorders(table: Node, area: Rect): CurrentBorders {
  const map = TableMap.get(table);
  const shared = tableBorders(table);
  // Two cells share a line. It is drawn when either of them has it.
  const outer = new Map<string, Border | undefined>();
  const inner = new Map<string, Border | undefined>();
  for (const at of new Set(map.map)) {
    const rect = map.findCell(at);
    const borders = cellBorders(table, map, at, shared);
    for (const side of ["top", "bottom", "left", "right"] as const) {
      const vertical = side === "left" || side === "right";
      const line = rect[side];
      const [first, last] = vertical ? [area.left, area.right] : [area.top, area.bottom];
      if (line < first || line > last) continue;
      const from = vertical ? Math.max(rect.top, area.top) : Math.max(rect.left, area.left);
      const to = vertical ? Math.min(rect.bottom, area.bottom) : Math.min(rect.right, area.right);
      const lines = line === first || line === last ? outer : inner;
      for (let i = from; i < to; i++) {
        const key = `${vertical ? "v" : "h"}${line}:${i}`;
        if (!isVisible(lines.get(key))) lines.set(key, borders[side]);
      }
    }
  }

  const drawn = [...outer.values(), ...inner.values()].filter(isVisible) as Border[];
  const full = (lines: Map<string, Border | undefined>) => [...lines.values()].every(isVisible);
  const bare = (lines: Map<string, Border | undefined>) => ![...lines.values()].some(isVisible);
  let preset: BorderPreset | null = null;
  if (drawn.length === 0) preset = "none";
  else if (full(outer) && full(inner)) preset = "all";
  else if (full(outer) && bare(inner)) preset = "outer";
  else if (bare(outer) && full(inner)) preset = "inner";

  const [one] = drawn;
  const same = drawn.every((b) => b.size === one.size && b.color === one.color);
  const line = one && same ? { size: one.size, color: one.color ?? null } : null;
  return { preset, line };
}

/** The selected cells, or the whole table when only the cursor is in it. */
export function borderArea(state: EditorState): Rect {
  const { map, top, left, bottom, right } = selectedRect(state);
  return state.selection instanceof CellSelection
    ? { top, left, bottom, right }
    : { top: 0, left: 0, bottom: map.height, right: map.width };
}

export interface TableFormat {
  shading: string | null;
  vAlign: CellAlign;
  canMerge: boolean;
  canSplit: boolean;
  borders: CurrentBorders;
  /** The selected rows repeat at the top of every page. */
  header: boolean;
  /** Only rows from the first one on can do that. */
  canRepeat: boolean;
  /** The selected rows can be on two pages. */
  rowsSplit: boolean;
}

/** State of the table tools at the cursor, or null outside of tables. */
export function tableFormat(state: EditorState): TableFormat | null {
  if (!isInTable(state)) return null;
  const { selection } = state;
  const { map, table, left, top, bottom } = selectedRect(state);
  const rows = Array.from({ length: bottom - top }, (_, i) => table.child(top + i).attrs);
  const header = rows.every((row) => row.header);
  const attrs = table.nodeAt(map.map[top * map.width + left])?.attrs ?? {};
  const several =
    selection instanceof CellSelection && selection.$anchorCell.pos !== selection.$headCell.pos;
  return {
    shading: attrs.shading ?? null,
    vAlign: attrs.vAlign ?? "top",
    canMerge: several,
    canSplit: !several && (attrs.colspan > 1 || attrs.rowspan > 1),
    borders: currentBorders(table, borderArea(state)),
    header,
    canRepeat: header || top === 0,
    rowsSplit: rows.every((row) => !row.cantSplit),
  };
}
