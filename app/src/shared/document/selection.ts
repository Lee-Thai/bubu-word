import type { Node } from "@tiptap/pm/model";
import type { EditorState, Selection } from "@tiptap/pm/state";
import { isInTable } from "@tiptap/pm/tables";

export interface Range {
  from: number;
  to: number;
}

/**
 * Visits the selected nodes. Cells selected together are separate ranges, which
 * `selection.from` and `selection.to` do not show. Return false to skip the content.
 */
export function selectedNodes(
  doc: Node,
  selection: Selection,
  visit: (node: Node, pos: number, range: Range) => boolean,
) {
  for (const { $from, $to } of selection.ranges) {
    const range = { from: $from.pos, to: $to.pos };
    doc.nodesBetween(range.from, range.to, (node, pos) => visit(node, pos, range));
  }
}

/** Only the text of the document has pages, not a header or a table in it. */
export const canBreakPage = (state: EditorState) =>
  state.doc.attrs.page !== null && !isInTable(state);

/** A section ends between two paragraphs, so not in a table of contents either. */
export const canBreakSection = (state: EditorState) =>
  canBreakPage(state) && state.selection.$from.depth <= 1;
