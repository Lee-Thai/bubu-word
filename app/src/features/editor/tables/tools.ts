import { type Editor, Extension } from "@tiptap/core";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import {
  CellSelection,
  deleteColumn,
  deleteRow,
  deleteTable,
  goToNextCell,
  isInTable,
  mergeCells,
  selectedRect,
  setCellAttr,
  splitCell,
  tableEditing,
  TableMap,
} from "@tiptap/pm/tables";
import type { Border, CellAlign } from "../../../ipc/types";
import { type BorderPreset, type LineChange, tableFormat } from "../../../shared/document/tables";
import { bordersOfMerge, restyleBorders, setBorders } from "./borders";
import { cellCssPlugin } from "./cellCss";
import { cellDragPlugin } from "./cellDrag";
import { cellInputPlugin, emptySelectedCells, typeInFirstCell } from "./cellInput";
import { availableWidth, evenWidths, fittedGrid, setGrid, sum } from "./grid";
import { resizePlugin } from "./resize";
import { addColumns, addRows, insertTable, setRows, tableAround } from "./structure";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tables: {
      insertTable: (rows: number, columns: number) => ReturnType;
      addTableRow: (side: "above" | "below") => ReturnType;
      addTableColumn: (side: "left" | "right") => ReturnType;
      deleteTableRow: () => ReturnType;
      deleteTableColumn: () => ReturnType;
      deleteTable: () => ReturnType;
      mergeTableCells: () => ReturnType;
      splitTableCell: () => ReturnType;
      /** Gives the selected columns the same width. */
      evenTableColumns: () => ReturnType;
      /** Whether all rows down to the selected ones repeat on every page. */
      toggleHeaderRows: () => ReturnType;
      /** Whether the selected rows can be on two pages. */
      toggleRowSplit: () => ReturnType;
      setCellShading: (color: string | null) => ReturnType;
      setCellAlign: (align: CellAlign) => ReturnType;
      setTableBorders: (preset: BorderPreset, pen: Border) => ReturnType;
      /** Changes the width or color of the borders that are there. */
      restyleTableBorders: (change: LineChange) => ReturnType;
    };
  }
}

const ROLES: Record<string, string> = { table: "table", tableRow: "row", tableCell: "cell" };

const emptyCells = (editor: Editor) =>
  editor.commands.command(({ tr }) => {
    if (!(tr.selection instanceof CellSelection)) return false;
    emptySelectedCells(tr, tr.selection);
    return true;
  });

/** Commands, keys and plugins for tables. */
export const TableTools = Extension.create({
  name: "tableTools",
  // Tab goes to the next cell before lists can use it.
  priority: 1200,

  extendNodeSchema: ({ name }) => (ROLES[name] ? { tableRole: ROLES[name] } : {}),

  addCommands() {
    return {
      insertTable:
        (rows, columns) =>
        ({ tr }) =>
          insertTable(tr, rows, columns),
      addTableRow:
        (side) =>
        ({ tr, state, dispatch }) => {
          if (!isInTable(state)) return false;
          if (dispatch) addRows(tr, state, side);
          return true;
        },
      addTableColumn:
        (side) =>
        ({ tr, state, dispatch }) => {
          if (!isInTable(state)) return false;
          if (dispatch) addColumns(tr, state, side);
          return true;
        },
      deleteTableRow:
        () =>
        ({ state, dispatch }) => {
          if (!isInTable(state)) return false;
          const { top, bottom, map } = selectedRect(state);
          const all = top === 0 && bottom === map.height;
          return (all ? deleteTable : deleteRow)(state, dispatch);
        },
      deleteTableColumn:
        () =>
        ({ tr, state, dispatch }) => {
          if (!isInTable(state)) return false;
          const { left, right, map, table, tableStart } = selectedRect(state);
          if (left === 0 && right === map.width) return deleteTable(state, dispatch);
          if (!dispatch) return true;
          deleteColumn(state, dispatch);
          const grid = table.attrs.grid as number[];
          setGrid(tr, tableStart - 1, [...grid.slice(0, left), ...grid.slice(right)]);
          return true;
        },
      deleteTable:
        () =>
        ({ state, dispatch }) =>
          deleteTable(state, dispatch),
      mergeTableCells:
        () =>
        ({ tr, state, dispatch }) => {
          if (!isInTable(state)) return false;
          const borders = bordersOfMerge(state);
          if (!mergeCells(state, dispatch)) return false;
          if (dispatch && tr.selection instanceof CellSelection) {
            const $cell = tr.selection.$anchorCell;
            const attrs = { ...$cell.nodeAfter!.attrs, borders };
            tr.setNodeMarkup($cell.pos, undefined, attrs);
            tr.setSelection(TextSelection.near(tr.doc.resolve($cell.pos + 1)));
          }
          return true;
        },
      splitTableCell:
        () =>
        ({ state, dispatch }) =>
          splitCell(state, dispatch),
      evenTableColumns:
        () =>
        ({ tr, state, dispatch }) => {
          if (!isInTable(state)) return false;
          const { left, right, table, tableStart } = selectedRect(state);
          const grid = table.attrs.grid as number[];
          const several = state.selection instanceof CellSelection && right - left > 1;
          const [from, to] = several ? [left, right] : [0, grid.length];
          const even = evenWidths(sum(grid.slice(from, to)), to - from);
          if (dispatch) {
            setGrid(tr, tableStart - 1, [...grid.slice(0, from), ...even, ...grid.slice(to)]);
          }
          return true;
        },
      toggleHeaderRows:
        () =>
        ({ tr, state, dispatch }) => {
          const format = tableFormat(state);
          if (!format?.canRepeat) return false;
          const { bottom, map } = selectedRect(state);
          // Rows below others that do not repeat cannot do so either.
          const [to, header] = format.header ? [map.height, null] : [bottom, true];
          if (dispatch) setRows(tr, state, 0, to, { header });
          return true;
        },
      toggleRowSplit:
        () =>
        ({ tr, state, dispatch }) => {
          const format = tableFormat(state);
          if (!format) return false;
          const { top, bottom } = selectedRect(state);
          if (dispatch) setRows(tr, state, top, bottom, { cantSplit: format.rowsSplit || null });
          return true;
        },
      setCellShading:
        (color) =>
        ({ state, dispatch }) =>
          isInTable(state) && (setCellAttr("shading", color)(state, dispatch) || true),
      setCellAlign:
        (align) =>
        ({ state, dispatch }) =>
          isInTable(state) && (setCellAttr("vAlign", align)(state, dispatch) || true),
      setTableBorders:
        (preset, pen) =>
        ({ tr, state, dispatch }) => {
          if (!isInTable(state)) return false;
          if (dispatch) setBorders(tr, state, preset, pen);
          return true;
        },
      restyleTableBorders:
        (change) =>
        ({ tr, state, dispatch }) => {
          if (!isInTable(state)) return false;
          if (dispatch) restyleBorders(tr, state, change);
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    const { editor } = this;
    const inTable = () => isInTable(editor.state);
    const next = () =>
      editor.commands.command(({ state, dispatch }) => goToNextCell(1)(state, dispatch));
    return {
      Tab: () => {
        if (!inTable()) return false;
        // Tab in the last cell adds a row, as in Word.
        return next() || editor.commands.addTableRow("below");
      },
      "Shift-Tab": () => {
        if (!inTable()) return false;
        editor.commands.command(({ state, dispatch }) => goToNextCell(-1)(state, dispatch));
        return true;
      },
      // Tab is taken, so this types one.
      "Ctrl-Tab": () => inTable() && editor.commands.insertContent("\t"),
      Enter: () => {
        if (editor.state.selection instanceof CellSelection) {
          return editor
            .chain()
            .command(({ state, tr }) => {
              typeInFirstCell(state, tr);
              return true;
            })
            .splitBlock()
            .run();
        }
        // Enter at the very start of a document makes room above its table.
        const { $from, empty } = editor.state.selection;
        const table = tableAround($from);
        if (!empty || table?.pos !== 0 || $from.pos !== 4) return false;
        return editor.commands.command(({ tr }) => {
          tr.insert(0, tr.doc.type.schema.nodes.paragraph.create());
          tr.setSelection(TextSelection.create(tr.doc, 1));
          return true;
        });
      },
      // With cells selected, Delete empties them and Backspace removes whole rows,
      // columns or the table.
      Delete: () => emptyCells(editor),
      Backspace: () => {
        const { selection } = editor.state;
        if (!(selection instanceof CellSelection)) return false;
        if (selection.isRowSelection()) return editor.commands.deleteTableRow();
        if (selection.isColSelection()) return editor.commands.deleteTableColumn();
        return emptyCells(editor);
      },
    };
  },

  addProseMirrorPlugins() {
    return [
      resizePlugin(),
      cellCssPlugin(),
      cellInputPlugin(),
      cellDragPlugin(),
      tableEditing(),
      new Plugin({
        appendTransaction(transactions, _, state) {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const { tr } = state;
          state.doc.descendants((node, pos) => {
            if (node.type.name === "table") {
              const { width } = TableMap.get(node);
              const grid = fittedGrid(node, width, availableWidth(state.doc.resolve(pos)));
              if (grid) setGrid(tr, pos, grid);
            }
            return !node.isTextblock;
          });
          // There has to be a line to type in after the last table.
          const last = state.doc.lastChild;
          if (last?.type.name === "table") {
            tr.insert(tr.doc.content.size, state.schema.nodes.paragraph.create());
          }
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});
