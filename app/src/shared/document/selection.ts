import type { Node } from "@tiptap/pm/model";
import type { Selection } from "@tiptap/pm/state";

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
