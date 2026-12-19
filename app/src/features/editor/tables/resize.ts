import { Plugin, type Transaction } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";
import { MIN_COLUMN, setGrid, sum } from "./grid";

/** How close to a border the pointer has to be, in pixels. */
const COLUMN_REACH = 4;
/** Less for rows, because their text starts right at the border. */
const ROW_REACH = 3;
/** The smallest row that dragging makes, in twips. The text can need more. */
const MIN_ROW = 120;

interface Border {
  kind: "column" | "row";
  tablePos: number;
  table: HTMLTableElement;
  /** Number of columns to the left of the border, or of rows above it. */
  index: number;
}

function borderAt(view: EditorView, event: MouseEvent): Border | null {
  const cell = (event.target as Element).closest?.("td");
  const table = cell?.closest("table");
  if (!cell || !table || !view.dom.contains(table) || cell.closest(".opaque-block")) return null;
  const box = cell.getBoundingClientRect();
  const atRight = box.right - event.clientX <= COLUMN_REACH;
  const atLeft = event.clientX - box.left <= COLUMN_REACH;
  const atBottom = box.bottom - event.clientY <= ROW_REACH;
  const atTop = event.clientY - box.top <= ROW_REACH;
  if (!atRight && !atLeft && !atBottom && !atTop) return null;

  const $cell = view.state.doc.resolve(view.posAtDOM(cell, 0));
  let depth = $cell.depth;
  while (depth > 0 && $cell.node(depth).type.name !== "tableCell") depth--;
  if (depth < 3) return null;
  const tableStart = $cell.start(depth - 2);
  const rect = TableMap.get($cell.node(depth - 2)).findCell($cell.before(depth) - tableStart);
  const place = { tablePos: tableStart - 1, table };
  // The left edge and the top of the table stay where they are.
  const column = atRight ? rect.right : atLeft ? rect.left : 0;
  if (column > 0) return { kind: "column", index: column, ...place };
  const row = atBottom ? rect.bottom : atTop ? rect.top : 0;
  return row > 0 ? { kind: "row", index: row, ...place } : null;
}

/** Widths after moving a border. Inside the table the next column gives way, as in Word. */
export function moveBorder(grid: number[], column: number, by: number): number[] {
  const next = [...grid];
  const least = Math.min(0, MIN_COLUMN - grid[column - 1]);
  const most = column < grid.length ? Math.max(0, grid[column] - MIN_COLUMN) : Infinity;
  const delta = Math.round(Math.min(most, Math.max(least, by)));
  next[column - 1] += delta;
  if (column < grid.length) next[column] -= delta;
  return next;
}

interface Drag {
  /** Where the guide is, in pixels from the left or top of the window. */
  guideAt: (event: MouseEvent) => number;
  /** Writes the result. Returns false when nothing changed. */
  apply: (tr: Transaction, event: MouseEvent) => boolean;
}

function columnDrag(view: EditorView, { tablePos, table, index }: Border, start: MouseEvent): Drag {
  const grid = view.state.doc.nodeAt(tablePos)!.attrs.grid as number[];
  const box = table.getBoundingClientRect();
  // Screen pixels per twip, with the zoom of the page included.
  const scale = box.width / sum(grid);
  const widths = (event: MouseEvent) =>
    moveBorder(grid, index, (event.clientX - start.clientX) / scale);
  return {
    guideAt: (event) => box.left + sum(widths(event).slice(0, index)) * scale,
    apply(tr, event) {
      const next = widths(event);
      if (next.every((w, i) => w === grid[i])) return false;
      setGrid(tr, tablePos, next);
      return true;
    },
  };
}

/** Changes the height of the row above the border. The rows below move along, as in Word. */
function rowDrag(view: EditorView, { tablePos, table, index }: Border, start: MouseEvent): Drag {
  const node = view.state.doc.nodeAt(tablePos)!;
  const scale = table.getBoundingClientRect().width / sum(node.attrs.grid as number[]);
  const box = table.rows[index - 1].getBoundingClientRect();
  const height = (event: MouseEvent) =>
    Math.max(MIN_ROW, Math.round((box.height + event.clientY - start.clientY) / scale));
  return {
    guideAt: (event) => box.top + height(event) * scale,
    apply(tr, event) {
      if (event.clientY === start.clientY) return false;
      let pos = tablePos + 1;
      for (let row = 0; row < index - 1; row++) pos += node.child(row).nodeSize;
      // At least this high. An exact height would cut off text in Word.
      const attrs = { ...node.child(index - 1).attrs, height: { value: height(event), exact: false } };
      tr.setNodeMarkup(pos, undefined, attrs);
      return true;
    },
  };
}

function startDrag(view: EditorView, border: Border, start: MouseEvent) {
  const column = border.kind === "column";
  const { guideAt, apply } = (column ? columnDrag : rowDrag)(view, border, start);
  const box = border.table.getBoundingClientRect();
  const guide = document.createElement("div");
  guide.className = `table-resize-guide ${border.kind}`;
  guide.style[column ? "top" : "left"] = `${column ? box.top : box.left}px`;
  guide.style[column ? "height" : "width"] = `${column ? box.height : box.width}px`;
  document.body.append(guide);

  const show = (event: MouseEvent) => {
    guide.style[column ? "left" : "top"] = `${guideAt(event)}px`;
  };
  const stop = () => {
    guide.remove();
    window.removeEventListener("mousemove", show);
    window.removeEventListener("mouseup", finish);
    window.removeEventListener("keydown", cancel, true);
  };
  const finish = (event: MouseEvent) => {
    stop();
    if (view.isDestroyed) return;
    const { tr } = view.state;
    if (apply(tr, event)) view.dispatch(tr);
  };
  const cancel = (event: KeyboardEvent) => {
    // Typing while dragging would move the table away from its position.
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") stop();
  };
  window.addEventListener("mousemove", show);
  window.addEventListener("mouseup", finish);
  window.addEventListener("keydown", cancel, true);
  show(start);
}

/** Dragging the borders of cells changes the widths of columns and the heights of rows. */
export function resizePlugin() {
  return new Plugin({
    props: {
      handleDOMEvents: {
        mousemove: (view, event) => {
          const near = event.buttons === 0 ? borderAt(view, event)?.kind : undefined;
          view.dom.classList.toggle("at-column-border", near === "column");
          view.dom.classList.toggle("at-row-border", near === "row");
          return false;
        },
        mousedown: (view, event) => {
          const border = event.button === 0 && !event.shiftKey && borderAt(view, event);
          if (!border) return false;
          event.preventDefault();
          startDrag(view, border, event);
          return true;
        },
      },
    },
  });
}
