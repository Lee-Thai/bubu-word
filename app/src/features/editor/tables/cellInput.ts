import type { Mark } from "@tiptap/pm/model";
import { type EditorState, Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import { CellSelection, handlePaste, selectedRect } from "@tiptap/pm/tables";
import type { RunProps } from "../../../ipc/types";
import { marksFor } from "../runProps";

/** Leaves one empty paragraph with the format of the first one, as Word does. */
function emptyCell(tr: Transaction, pos: number) {
  const cell = tr.doc.nodeAt(pos)!;
  const { paragraph } = tr.doc.type.schema.nodes;
  const first = cell.firstChild;
  const attrs = first?.type === paragraph ? first.attrs : null;
  tr.replaceWith(pos + 1, pos + cell.nodeSize - 1, paragraph.create(attrs));
}

/** Empties the selected cells and keeps them selected. */
export function emptySelectedCells(tr: Transaction, selection: CellSelection) {
  const cells: number[] = [];
  selection.forEachCell((_, pos) => cells.push(pos));
  for (const pos of cells.sort((a, b) => b - a)) emptyCell(tr, pos);
  const map = (pos: number) => tr.doc.resolve(tr.mapping.map(pos, -1));
  tr.setSelection(new CellSelection(map(selection.$anchorCell.pos), map(selection.$headCell.pos)));
}

/** Typing over selected cells replaces the first one. The others stay, as in Word. */
export function typeInFirstCell(state: EditorState, tr: Transaction) {
  const { map, table, tableStart, top, left } = selectedRect(state);
  const pos = tableStart + map.positionAt(top, left, table);
  const first = table.nodeAt(pos - tableStart)?.firstChild;
  const props = first?.attrs.mark as RunProps | null | undefined;
  const marks: readonly Mark[] =
    first?.firstChild?.marks ?? marksFor(props ?? {}).map((m) => state.schema.markFromJSON(m));
  emptyCell(tr, pos);
  tr.setSelection(TextSelection.create(tr.doc, pos + 2)).setStoredMarks(marks);
}

/** Typing and pasting when whole cells are selected. Goes before `tableEditing`. */
export const cellInputPlugin = () =>
  new Plugin({
    props: {
      handleTextInput(view, _from, _to, text) {
        const { state } = view;
        if (!(state.selection instanceof CellSelection)) return false;
        const { tr } = state;
        typeInFirstCell(state, tr);
        view.dispatch(tr.insertText(text).scrollIntoView());
        return true;
      },
      handleDOMEvents: {
        // Input methods change the page themselves, so the cursor has to be ready.
        compositionstart(view) {
          const { state } = view;
          if (!(state.selection instanceof CellSelection)) return false;
          const { tr } = state;
          typeInFirstCell(state, tr);
          view.dispatch(tr);
          return false;
        },
      },
      handlePaste(view, event, slice) {
        if (!handlePaste(view, event, slice)) return false;
        // The pasted cells end up selected. Typing on would replace them.
        const { selection, tr } = view.state;
        if (selection instanceof CellSelection) {
          const last = selection.ranges.reduce((end, { $to }) => ($to.pos > end.pos ? $to : end), selection.$to);
          view.dispatch(tr.setSelection(TextSelection.near(last, -1)));
        }
        return true;
      },
    },
  });
