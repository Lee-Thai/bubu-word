import { Extension } from "@tiptap/core";
import { Mark, type Node } from "@tiptap/pm/model";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import type { RunProps } from "../../../ipc/types";
import { selectedNodes } from "../../../shared/document/selection";
import { marksFor, present, runProps } from "../runProps";

/** Same formatting gives the same key, whatever the order of the properties. */
const keyOf = (props: RunProps | null) => JSON.stringify(Object.entries(props ?? {}).sort());

const orNull = (props: RunProps) => (Object.keys(props).length > 0 ? props : null);

type Change = { [K in keyof RunProps]: RunProps[K] | null };

/**
 * Changes the formatting of the paragraph marks in a selection. As in Word, the mark
 * decides how list numbers and empty lines look. Part of a paragraph leaves it alone.
 */
export function updateParagraphMarks(tr: Transaction, change: Change | ((paragraph: Node) => Change)) {
  if (tr.selection.empty) return;
  selectedNodes(tr.doc, tr.selection, (node, pos, { from, to }) => {
    if (node.type.name !== "paragraph") return true;
    const end = pos + 1 + node.content.size;
    if (end < to || (end === to && from <= pos + 1)) {
      const mark = orNull(present<RunProps>({
        ...node.attrs.mark,
        ...(typeof change === "function" ? change(node) : change),
      }));
      if (keyOf(mark) !== keyOf(node.attrs.mark)) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, mark });
      }
    }
    return false;
  });
}

/** An empty line remembers its formatting in the paragraph mark. */
export const ParagraphMark = Extension.create({
  name: "paragraphMark",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction: (transactions, _, state) => {
          const { empty, $from } = state.selection;
          const node = $from.parent;
          if (!empty || node.type.name !== "paragraph" || node.content.size > 0) return null;
          const { storedMarks } = state;
          if (!storedMarks) {
            const mark = node.attrs.mark as RunProps | null;
            if (!mark) return null;
            return state.tr.setStoredMarks(
              marksFor(mark).map((json) => Mark.fromJSON(state.schema, json)),
            );
          }
          // Undo already restores the paragraph mark. Another change would stop redo.
          if (transactions.some((tr) => tr.getMeta("history$"))) return null;
          const mark = orNull(runProps(storedMarks.map((m) => m.toJSON())));
          if (keyOf(mark) === keyOf(node.attrs.mark)) return null;
          return state.tr
            .setNodeMarkup($from.before(), undefined, { ...node.attrs, mark })
            .setStoredMarks(storedMarks);
        },
      }),
    ];
  },
});
