import type { Node, ResolvedPos } from "@tiptap/pm/model";
import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { selectedRect, TableMap } from "@tiptap/pm/tables";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { runProps } from "../runProps";
import { cellMargins } from "./cellCss";
import { availableWidth, evenWidths, scaleTo, setGrid, sum } from "./grid";

/** Formatting the paragraphs of new cells take over. Lists and raw XML stay behind. */
function paragraphLook(paragraph: Node | null | undefined) {
  if (paragraph?.type.name !== "paragraph") return null;
  const { style, align, spaceBefore, spaceAfter, line, mark } = paragraph.attrs;
  return { style, align, spaceBefore, spaceAfter, line, mark: mark ?? textLook(paragraph) };
}

function textLook(paragraph: Node) {
  const text = paragraph.firstChild;
  if (!text?.isText) return null;
  const { extra: _, ...props } = runProps(text.marks.map((m) => m.toJSON()));
  return Object.keys(props).length > 0 ? props : null;
}

/** An empty cell that looks like `cell`. */
function emptyLike(cell: Node, spans: { colspan: number; rowspan: number }): Node {
  const paragraph = cell.type.schema.nodes.paragraph.create(paragraphLook(cell.firstChild));
  return cell.type.create({ ...cell.attrs, ...spans }, paragraph);
}

/** Inserts a table at the cursor, splitting the paragraph if needed, as in Word. */
export function insertTable(tr: Transaction, rows: number, columns: number) {
  const { schema } = tr.doc.type;
  const { tableStyles, tablesOutdented } = useDocumentInfo.getState();
  const $at = tr.doc.resolve(tr.selection.to);
  if (!$at.parent.isTextblock) return false;

  const look = {
    ...paragraphLook($at.parent),
    // The look of the text at the cursor, also when the paragraph mark has another one.
    mark: textLook(schema.nodes.paragraph.create(null, schema.text(" ", $at.marks()))) ??
      $at.parent.attrs.mark,
    // Headings are for the text around, and spacing comes from the table style.
    style: null, spaceBefore: null, spaceAfter: null, line: null,
  };
  const { tableCell, tableRow, table, paragraph } = schema.nodes;
  const attrs = {
    style: tableStyles.find((s) => s.name.toLowerCase() === "table grid")?.id ?? null,
    extra: ['<w:tblLayout w:type="fixed"/>', '<w:tblLook w:val="04A0"/>'],
  };
  const { left, right } = cellMargins(table.create(attrs));
  const width = availableWidth($at) + (tablesOutdented ? left + right : 0);
  const cell = () => tableCell.create(null, paragraph.create(look));
  const row = () => tableRow.create(null, Array.from({ length: columns }, cell));
  const node = table.create(
    { ...attrs, grid: evenWidths(width, columns) },
    Array.from({ length: rows }, row),
  );

  let pos = $at.before();
  if ($at.parentOffset > 0) {
    tr.split($at.pos);
    pos = $at.pos + 1;
  }
  tr.insert(pos, node);
  // Table, row, cell and paragraph each start one position later.
  tr.setSelection(TextSelection.create(tr.doc, pos + 4)).setStoredMarks(null);
  return true;
}

/** Adds as many rows as are selected. New rows copy the shape and look of their neighbor. */
export function addRows(tr: Transaction, state: EditorState, side: "above" | "below") {
  const { map, table, tableStart, top, bottom } = selectedRect(state);
  const at = side === "above" ? top : bottom;
  const like = side === "above" ? top : bottom - 1;
  const cells: Node[] = [];
  const grown = new Set<number>();
  for (let column = 0; column < map.width; ) {
    const pos = map.map[like * map.width + column];
    const cell = table.nodeAt(pos)!;
    const rect = map.findCell(pos);
    // A merged cell that crosses the new rows gets taller instead.
    if (rect.top < at && rect.bottom > at) grown.add(pos);
    else cells.push(emptyLike(cell, { colspan: cell.attrs.colspan, rowspan: 1 }));
    column = rect.right;
  }
  const count = bottom - top;
  for (const pos of grown) {
    const cell = table.nodeAt(pos)!;
    tr.setNodeMarkup(tableStart + pos, undefined, {
      ...cell.attrs,
      rowspan: cell.attrs.rowspan + count,
    });
  }
  let rowPos = tableStart;
  for (let i = 0; i < at; i++) rowPos += table.child(i).nodeSize;
  // A repeated header row stays the only one.
  const row = table.child(like).type.create({ ...table.child(like).attrs, header: null }, cells);
  tr.insert(rowPos, Array.from({ length: count }, () => row));
  selectCell(tr, tableStart - 1, at, 0);
}

/** Changes a property of the rows from `from` to before `to`. */
export function setRows(tr: Transaction, state: EditorState, from: number, to: number, attrs: object) {
  const { table, tableStart } = selectedRect(state);
  table.forEach((row, offset, index) => {
    if (index < from || index >= to) return;
    tr.setNodeMarkup(tableStart + offset, undefined, { ...row.attrs, ...attrs });
  });
}

/** Adds as many columns as are selected, with the width and look of their neighbor. */
export function addColumns(tr: Transaction, state: EditorState, side: "left" | "right") {
  const { map, table, tableStart, top, left, right } = selectedRect(state);
  const tablePos = tableStart - 1;
  const at = side === "left" ? left : right;
  const count = right - left;
  const grid = table.attrs.grid as number[];
  const like = side === "left" ? left : right - 1;
  // From the bottom up, so positions further up stay valid.
  for (let row = map.height - 1; row >= 0; row--) {
    const index = row * map.width + at;
    const crossing = at > 0 && at < map.width && map.map[index - 1] === map.map[index];
    if (crossing) {
      // A merged cell that crosses the new columns gets wider instead.
      const pos = map.map[index];
      const cell = table.nodeAt(pos)!;
      if (map.findCell(pos).top !== row) continue;
      const colspan = cell.attrs.colspan + count;
      tr.setNodeMarkup(tableStart + pos, undefined, { ...cell.attrs, colspan });
    } else {
      const model = table.nodeAt(map.map[row * map.width + like])!;
      const cell = emptyLike(model, { colspan: 1, rowspan: 1 });
      tr.insert(
        tableStart + map.positionAt(row, at, table),
        Array.from({ length: count }, () => cell),
      );
    }
  }

  const widths = [...grid.slice(0, at), ...grid.slice(left, right), ...grid.slice(at)];
  const limit = Math.max(sum(grid), availableWidth(tr.doc.resolve(tablePos)));
  setGrid(tr, tablePos, sum(widths) > limit ? scaleTo(widths, limit) : widths);
  selectCell(tr, tablePos, Math.min(top, map.height - 1), at);
}

/** Puts the cursor into a cell. */
function selectCell(tr: Transaction, tablePos: number, row: number, column: number) {
  const table = tr.doc.nodeAt(tablePos)!;
  const map = TableMap.get(table);
  const $cell = tr.doc.resolve(tablePos + 2 + map.map[row * map.width + column]);
  tr.setSelection(TextSelection.near($cell)).setStoredMarks(null);
}

/** Position of the innermost table around a position. */
export function tableAround($pos: ResolvedPos): { node: Node; pos: number } | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (node.type.name === "table") return { node, pos: $pos.before(depth) };
  }
  return null;
}
